<?php
declare(strict_types=1);

namespace OCA\Rhwp\Service;

use OCP\Files\File;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\Files\Events\Node\BeforeNodeWrittenEvent;
use OCP\Files\Events\Node\NodeWrittenEvent;
use OCP\EventDispatcher\IEventDispatcher;
use OCP\IConfig;
use OCP\IUserSession;
use OCP\Lock\ILockingProvider;
use Psr\Log\LoggerInterface;

final class DocumentService {
    public function __construct(
        private IUserSession $session,
        private IRootFolder $root,
        private IConfig $config,
        private ILockingProvider $locks,
        private IAppData $appData,
        private DocumentFormat $validator,
        private LoggerInterface $logger,
        private IEventDispatcher $events,
        private FolderService $folders,
    ) {}

    private function file(int $id, bool $write = false): File {
        $user = $this->session->getUser();
        if ($user === null) { throw new ApiException(401, 'unauthenticated', '다시 로그인해 주세요.'); }
        $folder = $this->root->getUserFolder($user->getUID());
        $candidates = [];
        foreach ($id > 0 ? $folder->getById($id) : [] as $node) {
            if ($node instanceof File && $node->isReadable() && str_starts_with($node->getPath(), $folder->getPath() . '/')) {
                $candidates[$node->getPath()] = $node;
            }
        }
        // 같은 ID의 여러 공유 경로는 권한을 임의 합산하지 않고 모호한 요청으로 거절한다.
        if (count($candidates) !== 1) { throw new ApiException(404, 'file_not_found', '접근 가능한 파일을 찾을 수 없습니다.'); }
        $file = array_values($candidates)[0];
        $this->format($file);
        if ($write && !$file->isUpdateable()) { throw new ApiException(403, 'read_only', '읽기 전용 파일입니다.'); }
        if ($file->getSize() > $this->limit()) { throw new ApiException(413, 'document_too_large', '서버 문서 크기 제한을 초과했습니다.'); }
        return $file;
    }

    public function limit(): int {
        $value = $this->config->getAppValue('nc-rhwp-editor', 'max_document_bytes', '16777216');
        if (!ctype_digit($value) || (int)$value < 512 || (int)$value > 104857600) {
            throw new ApiException(503, 'invalid_size_configuration', 'max_document_bytes는 512~104857600 범위의 바이트 정수여야 합니다. 기본값은 16777216(16 MiB)입니다.');
        }
        return (int)$value;
    }

    private function format(File $file): string {
        $format = strtolower(pathinfo($file->getName(), PATHINFO_EXTENSION));
        $mime = strtolower($file->getMimeType());
        $allowed = ['application/octet-stream', 'application/x-ole-storage', 'application/zip', 'application/x-hwp', 'application/haansofthwp', 'application/vnd.hancom.hwp', 'application/vnd.hancom.hwpx', 'application/hwp+zip'];
        if (!in_array($format, ['hwp', 'hwpx'], true) || !in_array($mime, $allowed, true)) {
            throw new ApiException(415, 'unsupported_format', 'HWP/HWPX 문서만 지원합니다.');
        }
        return $format;
    }

    private function etag(File $file, string $contentHash): string {
        $etag = $file->getEtag();
        if ($etag === '' || preg_match('/["\x00-\x20\x7f]/', $etag)) { throw new ApiException(503, 'revision_unavailable', '파일 수정 토큰을 확인할 수 없습니다.'); }
        // Local storage의 NC ETag는 초 단위 mtime/inode/size에서 계산된다.
        // 같은 초·같은 크기의 변경도 구분하도록 잠금 안의 바이트 해시를 포함한다.
        return '"' . hash('sha256', "rhwp-v1\0" . $etag . "\0" . $contentHash) . '"';
    }

    /** 제한 + 1바이트까지만 디스크 임시 파일에 복사한다. 호출자가 소유한다. */
    public function stage($input) {
        if (!is_resource($input)) { throw new ApiException(422, 'empty_document', '문서 바이트가 필요합니다.'); }
        $memory = ini_parse_quantity(ini_get('memory_limit'));
        if ($memory > 0 && $memory - memory_get_usage(true) < $this->limit() * 4 + 16777216) {
            throw new ApiException(413, 'server_memory_limit', '서버 메모리 설정에 비해 문서 크기 제한이 큽니다.');
        }
        $temp = tmpfile();
        if ($temp === false) { throw new ApiException(507, 'staging_failed', '임시 문서 공간이 부족합니다.'); }
        try {
            $count = stream_copy_to_stream($input, $temp, $this->limit() + 1);
            if ($count === false) { throw new ApiException(500, 'read_failed', '문서를 읽을 수 없습니다.'); }
            if ($count > $this->limit()) { throw new ApiException(413, 'document_too_large', '서버 문서 크기 제한을 초과했습니다.'); }
            if ($count === 0) { throw new ApiException(422, 'empty_document', '빈 문서는 저장할 수 없습니다.'); }
            rewind($temp);
            return $temp;
        } catch (\Throwable $e) { fclose($temp); throw $e; }
    }

    private function snapshot(File $file) {
        $input = $file->fopen('rb');
        if (!is_resource($input)) { throw new ApiException(500, 'read_failed', '문서를 읽을 수 없습니다.'); }
        try { return $this->stage($input); } finally { fclose($input); }
    }

    private function valid($stream, File $file): bool {
        return $this->validator->validate(stream_get_meta_data($stream)['uri'], $this->format($file));
    }

    private function metadata(File $file, bool $safe, string $contentHash): array {
        return ['fileId' => $file->getId(), 'name' => $file->getName(), 'format' => $this->format($file),
            'size' => $file->getSize(), 'etag' => $this->etag($file, $contentHash), 'canRead' => true,
            'canSaveAs' => !$file->isEncrypted() && $safe,
            'canUpdate' => $file->isUpdateable() && !$file->isEncrypted() && $safe, 'maxDocumentBytes' => $this->limit()];
    }

    /** 동일 스냅샷의 ETag와 바이트를 반환해 읽는 동안 발생하는 수정도 차단한다. */
    public function read(int $id, bool $content): array {
        $file = $this->file($id);
        $file->lock(ILockingProvider::LOCK_SHARED);
        $temp = null;
        try {
            $file = $this->file($id);
            $temp = $this->snapshot($file);
            $meta = $this->metadata($file, $this->valid($temp, $file), hash_file('sha256', stream_get_meta_data($temp)['uri']));
            if ($content) { return [$meta, $temp]; }
            fclose($temp); $temp = null;
            return $meta;
        } catch (\Throwable $e) {
            if (is_resource($temp)) { fclose($temp); }
            throw $e;
        } finally { $file->unlock(ILockingProvider::LOCK_SHARED); }
    }

    public function write(int $id, string $match, $input, ?string $expectedPath = null): array {
        $file = $this->file($id, true);
        if ($expectedPath !== null && $file->getPath() !== $expectedPath) { throw new ApiException(412, 'revision_conflict', '저장 대상이 이동되었습니다. 다시 확인하세요.'); }
        if ($match === '') { throw new ApiException(428, 'if_match_required', 'If-Match 헤더가 필요합니다.'); }
        if (!preg_match('/^"[^"\x00-\x20\x7f]+"$/D', $match)) { throw new ApiException(412, 'revision_conflict', '문서가 변경되었습니다. 원본을 다시 열어 주세요.'); }
        if (!$this->config->getSystemValueBool('filelocking.enabled', true)) { throw new ApiException(503, 'locking_required', 'Nextcloud 파일 잠금이 필요합니다.'); }
        $staged = $this->stage($input);
        $expectedHash = hash_file('sha256', stream_get_meta_data($staged)['uri']);
        // 공유 경로·사용자와 무관한 전역 file ID 키. NC 설정의 DB/Redis provider 사용.
        $key = 'rhwp:save:' . $id;
        try {
            $this->locks->acquireLock($key, ILockingProvider::LOCK_EXCLUSIVE);
            try {
                $backup = null; $recoveryId = ''; $guarded = false; $originalHash = null;
                $writing = true; $postHeld = null; $result = null;
                $listener = function (BeforeNodeWrittenEvent $event) use ($id, $match, $file, $staged, $expectedPath, &$backup, &$recoveryId, &$guarded, &$originalHash, &$writing, &$postHeld): void {
                    if ($event->getNode()->getId() !== $id) { return; }
                    if ($guarded) {
                        // 복원 쓰기의 core shared 잠금을 확보한 뒤 보유 중인 fence를 인계한다.
                        if (!$writing && $postHeld !== null) { $postHeld->unlock(ILockingProvider::LOCK_SHARED); $postHeld = null; }
                        return;
                    }
                    try {
                        // NC 35 View의 shared 잠금 획득 후, exclusive 승격 전에 실행된다.
                        $fresh = $this->file($id, true);
                        $original = $this->snapshot($fresh);
                        try {
                            $originalHash = hash_file('sha256', stream_get_meta_data($original)['uri']);
                            if ($fresh->getPath() !== $file->getPath() || ($expectedPath !== null && $fresh->getPath() !== $expectedPath) || $this->etag($fresh, $originalHash) !== $match) {
                                throw new ApiException(412, 'revision_conflict', '문서가 변경되었습니다. 원본을 다시 열어 주세요.');
                            }
                            if ($fresh->isEncrypted() || !$this->valid($original, $fresh) || !$this->valid($staged, $fresh)) {
                                throw new ApiException(422, 'protected_document', '보호 문서 또는 보존 미검증 문서 속성은 원본 저장을 지원하지 않습니다.');
                            }
                            try { $recovery = $this->appData->getFolder('recovery'); }
                            catch (NotFoundException) {
                                try { $recovery = $this->appData->newFolder('recovery'); }
                                catch (\OCP\Files\AlreadyExistsException) { $recovery = $this->appData->getFolder('recovery'); }
                            }
                            $this->locks->acquireLock('rhwp:recovery-budget', ILockingProvider::LOCK_EXCLUSIVE);
                            try {
                                // 같은 원본은 하나만 보존한다. 미해결 실패본은 자동 삭제하지 않고
                                // 파일별 상한에서 다음 저장을 거절해 관리자 복구를 우선한다.
                                $recoveryId = $id . '-' . $originalHash;
                                $allRetained = $recovery->getDirectoryListing();
                                $retained = array_filter($allRetained, static fn($item) => str_starts_with($item->getName(), $id . '-'));
                                if ($recovery->fileExists($recoveryId)) {
                                    $backup = $recovery->getFile($recoveryId);
                                } else {
                                    if (count($retained) >= 3) { throw new ApiException(507, 'recovery_limit', '미해결 복구본이 있어 관리자의 확인이 필요합니다.'); }
                                    $totalBytes = array_sum(array_map(static fn($item) => $item->getSize(), $allRetained));
                                    if (count($allRetained) >= 128 || $totalBytes + $fresh->getSize() > 268435456) {
                                        throw new ApiException(507, 'recovery_limit', '복구 공간 한도에 도달했습니다. 관리자의 확인이 필요합니다.');
                                    }
                                    $backup = $recovery->newFile($recoveryId);
                                }
                                $backup->putContent($original);
                                $backupStream = $backup->read();
                                if (!is_resource($backupStream)) { throw new ApiException(507, 'recovery_verification_failed', '원본 복구본을 확인할 수 없습니다.'); }
                                try {
                                    $digest = hash_init('sha256');
                                    hash_update_stream($digest, $backupStream);
                                    if (hash_final($digest) !== $originalHash) { throw new ApiException(507, 'recovery_verification_failed', '원본 복구본을 확인할 수 없습니다.'); }
                                } finally { fclose($backupStream); }
                            } finally { $this->locks->releaseLock('rhwp:recovery-budget', ILockingProvider::LOCK_EXCLUSIVE); }
                            $guarded = true;
                        } finally { if (is_resource($original)) { fclose($original); } }
                    } catch (ApiException $e) { throw $e; }
                    catch (\Throwable $e) {
                        // 일반 예외는 legacy hook이 삼키므로 반드시 공개 HintException으로 중단한다.
                        $status = $e instanceof \OCP\Lock\LockedException ? 423 : ($e instanceof \OCP\Files\NotEnoughSpaceException ? 507 : 500);
                        throw new ApiException($status, 'save_preparation_failed', '저장 전 검증 또는 복구본 준비에 실패했습니다.');
                    }
                };
                $postListener = function (NodeWrittenEvent $event) use ($id, $expectedHash, &$writing, &$guarded, &$postHeld, &$result): void {
                    if (!$writing || !$guarded || $event->getNode()->getId() !== $id) { return; }
                    $node = $this->file($id, true);
                    $node->lock(ILockingProvider::LOCK_SHARED);
                    $postHeld = $node;
                    $check = $this->snapshot($node);
                    try {
                        if (hash_file('sha256', stream_get_meta_data($check)['uri']) !== $expectedHash) {
                            throw new ApiException(500, 'write_verification_failed', '저장 바이트 검증에 실패했습니다.');
                        }
                        $result = $this->metadata($node, true, $expectedHash);
                    } finally { fclose($check); }
                };
                $fresh = $this->file($id, true);
                $this->events->addListener(BeforeNodeWrittenEvent::class, $listener);
                $this->events->addListener(NodeWrittenEvent::class, $postListener);
                $userPath = $this->root->getUserFolder($this->session->getUser()->getUID())->getPath();
                $removeGuard = WriteGuard::install([$fresh->getPath(), substr($fresh->getPath(), strlen($userPath))],
                    static function () use (&$guarded): void {
                        if (!$guarded) { throw new ApiException(503, 'write_guard_unavailable', '저장 검증 이벤트를 확인할 수 없어 쓰기를 중단했습니다.'); }
                    });
                try {
                    try {
                        rewind($staged);
                        // 검증한 공개 이벤트가 발생하는 NC 35 Node API 경로를 그대로 사용한다.
                        $fresh->putContent($staged);
                        if (!$guarded || $result === null) { throw new ApiException(503, 'write_guard_unavailable', '저장 검증 이벤트를 확인할 수 없습니다.'); }
                    } catch (\Throwable $e) {
                        if (!$guarded) {
                            if ($backup !== null) { $this->deleteRecovery($backup, $recoveryId); }
                            throw $e;
                        }
                        // exclusive 승격 거절은 실제 쓰기 전 실패다. 경쟁 독자를 덮어쓰며 복원하지 않는다.
                        if ($e instanceof \OCP\Lock\LockedException) {
                            $this->deleteRecovery($backup, $recoveryId);
                            throw $e;
                        }
                        $writing = false;
                        // storage 오류의 부분 쓰기를 복원한다. 재검사 callback은 복원 때 재실행하지 않는다.
                        $restored = false;
                        try {
                            if ($postHeld === null) {
                                try { $fresh->changeLock(ILockingProvider::LOCK_SHARED); $postHeld = $fresh; }
                                catch (\OCP\Lock\LockedException) {
                                    // core가 이미 잠금을 해제했다면 중간에 다른 writer가 쓴 문서를 복원으로 덮지 않는다.
                                    $fresh->lock(ILockingProvider::LOCK_SHARED);
                                    $postHeld = $fresh;
                                    $current = $this->snapshot($fresh);
                                    try { $currentHash = hash_file('sha256', stream_get_meta_data($current)['uri']); }
                                    finally { fclose($current); }
                                    if ($currentHash === $originalHash) { $restored = true; }
                                    elseif ($currentHash !== $expectedHash) {
                                        throw new ApiException(500, 'recovery_requires_review', '다른 수정 또는 부분 쓰기가 있어 관리자 복구가 필요합니다.');
                                    }
                                }
                            }
                            if (!$restored) {
                                $restore = $backup->read();
                                try {
                                    $fresh->putContent($restore);
                                    $restoredBytes = $this->snapshot($fresh);
                                    try { $restored = hash_file('sha256', stream_get_meta_data($restoredBytes)['uri']) === $originalHash; }
                                    finally { fclose($restoredBytes); }
                                } finally { if (is_resource($restore)) { fclose($restore); } }
                            }
                        } catch (\Throwable $restoreError) {
                            $this->logger->error('RHWP 복원 실패 {type}', ['app' => 'nc-rhwp-editor', 'type' => get_class($restoreError)]);
                        }
                        if ($restored) { $this->deleteRecovery($backup, $recoveryId); }
                        $this->logger->error('RHWP 저장 실패 {type}: 복구 식별자 {recoveryId}', ['app' => 'nc-rhwp-editor', 'type' => get_class($e), 'recoveryId' => $recoveryId]);
                        throw new ApiException($e instanceof \OCP\Files\NotEnoughSpaceException ? 507 : 500,
                            $restored ? 'save_failed_original_restored' : 'save_failed_recovery_retained',
                            $restored ? '저장에 실패하여 원본 바이트를 복원했습니다. 다시 열어 주세요.' : '저장과 원본 복원에 실패했습니다. 관리자가 복구본을 확인해야 합니다.');
                    }
                    try { $backup->delete(); }
                    catch (\Throwable) { $this->logger->warning('RHWP 복구본 정리 필요 {recoveryId}', ['app' => 'nc-rhwp-editor', 'recoveryId' => $recoveryId]); }
                    return $result;
                } finally {
                    $removeGuard();
                    $this->events->removeListener(BeforeNodeWrittenEvent::class, $listener);
                    $this->events->removeListener(NodeWrittenEvent::class, $postListener);
                    if ($postHeld !== null) { $postHeld->unlock(ILockingProvider::LOCK_SHARED); }
                }
            } finally { $this->locks->releaseLock($key, ILockingProvider::LOCK_EXCLUSIVE); }
        } finally { if (is_resource($staged)) { fclose($staged); } }
    }

    private function deleteRecovery(\OCP\Files\SimpleFS\ISimpleFile $backup, string $recoveryId): void {
        try { $backup->delete(); }
        catch (\Throwable) { $this->logger->warning('RHWP 복구본 정리 필요 {recoveryId}', ['app' => 'nc-rhwp-editor', 'recoveryId' => $recoveryId]); }
    }

    public function browse(int $id, ?int $folderId = null, string $search = '', int $offset = 0): array {
        $source = $this->file($id);
        return $this->folders->listing($folderId ?? $source->getParent()->getId(), $search, $offset);
    }

    private function copyName(File $source, string $name): void {
        $this->format($source);
        if (trim($name) !== $name || $name === '' || strlen($name) > 240
            || preg_match('~[\\\\/:*?"<>|\x00-\x1f\x7f]~u', $name) !== 0
            || in_array($name, ['.', '..'], true) || str_ends_with($name, '.')
            || !in_array(strtolower(pathinfo($name, PATHINFO_EXTENSION)), ['hwp', 'hwpx'], true)) {
            throw new ApiException(422, 'invalid_copy_name', 'HWP 또는 HWPX 확장자의 유효한 새 파일 이름을 입력하세요.');
        }
    }

    public function target(int $id, string $name, ?int $folderId = null): array {
        $source = $this->file($id);
        $this->copyName($source, $name);
        $parent = $this->folders->folder($folderId ?? $source->getParent()->getId());
        if (!$parent->nodeExists($name)) { return ['exists' => false]; }
        $target = $parent->get($name);
        if (!$target instanceof File || !$target->isReadable()) { throw new ApiException(409, 'copy_exists', '같은 이름의 대상에 저장할 수 없습니다.'); }
        return ['exists' => true, 'meta' => $this->read($target->getId(), false)];
    }

    /** 신규 생성은 If-None-Match, 확인된 기존 파일 교체는 대상의 If-Match로 구분한다. */
    public function saveAs(int $id, string $name, string $condition, $input, ?int $folderId = null, ?string $overwriteEtag = null, ?int $overwriteId = null): array {
        if (($overwriteEtag === null && $condition !== '*') || ($overwriteEtag !== null && $condition !== '')) {
            throw new ApiException(428, 'save_condition_required', '새 파일 생성 또는 확인한 덮어쓰기 조건이 필요합니다.');
        }
        $source = $this->file($id);
        $this->copyName($source, $name);
        if (!$this->config->getSystemValueBool('filelocking.enabled', true)) { throw new ApiException(503, 'locking_required', 'Nextcloud 파일 잠금이 필요합니다.'); }
        $parent = $this->folders->folder($folderId ?? $source->getParent()->getId());
        if ($overwriteEtag !== null) {
            if ($overwriteId === null || $overwriteId <= 0) { throw new ApiException(428, 'overwrite_confirmation_required', '확인한 저장 대상 ID가 필요합니다.'); }
            if (!$parent->nodeExists($name)) { throw new ApiException(412, 'revision_conflict', '확인한 저장 대상이 없어졌습니다. 다시 확인하세요.'); }
            $target = $parent->get($name);
            if (!$target instanceof File) { throw new ApiException(409, 'copy_exists', '같은 이름의 대상에 저장할 수 없습니다.'); }
            if ($target->getId() !== $overwriteId) { throw new ApiException(412, 'revision_conflict', '확인한 저장 대상이 교체되었습니다. 다시 확인하세요.'); }
            if (!$this->read($id, false)['canSaveAs']) { throw new ApiException(422, 'protected_document', '보호 문서는 다른 이름으로 저장할 수 없습니다.'); }
            return $this->write($target->getId(), $overwriteEtag, $input, $parent->getPath() . '/' . $name);
        }
        if (!$parent->isCreatable()) { throw new ApiException(403, 'copy_not_allowed', '이 폴더에 새 파일을 만들 권한이 없습니다.'); }
        $staged = $this->stage($input);
        $path = $parent->getPath() . '/' . $name;
        $userPath = $this->root->getUserFolder($this->session->getUser()->getUID())->getPath();
        $guarded = false;
        $targetFolderId = $parent->getId();
        $listener = function (BeforeNodeWrittenEvent $event) use ($id, $targetFolderId, $path, $name, $staged, &$guarded): void {
            if ($event->getNode()->getPath() !== $path) { return; }
            $source = $this->file($id);
            $parent = $this->folders->folder($targetFolderId);
            if ($parent->getPath() . '/' . $name !== $path || !$parent->isCreatable()) {
                throw new ApiException(403, 'copy_not_allowed', '이 폴더에 새 파일을 만들 권한이 없습니다.');
            }
            if ($parent->nodeExists($name)) { throw new ApiException(409, 'copy_exists', '같은 이름의 파일이 있습니다. 다른 이름을 입력하세요.'); }
            $original = $this->snapshot($source);
            try {
                if ($source->isEncrypted() || !$this->valid($original, $source)
                    || !$this->validator->validate(stream_get_meta_data($staged)['uri'], strtolower(pathinfo($name, PATHINFO_EXTENSION)))) {
                    throw new ApiException(422, 'protected_document', '보호 또는 보존 미검증 문서는 사본 저장을 지원하지 않습니다.');
                }
            } finally { fclose($original); }
            $guarded = true;
        };
        $key = 'rhwp:create:' . $parent->getId() . ':' . hash('sha256', mb_strtolower($name));
        try { $this->locks->acquireLock($key, ILockingProvider::LOCK_EXCLUSIVE); }
        catch (\Throwable $e) { fclose($staged); throw $e; }
        $this->events->addListener(BeforeNodeWrittenEvent::class, $listener);
        $removeGuard = WriteGuard::install([$path, substr($path, strlen($userPath))], static function () use (&$guarded): void {
            if (!$guarded) { throw new ApiException(503, 'write_guard_unavailable', '사본 생성 검증을 확인할 수 없어 쓰기를 중단했습니다.'); }
        });
        try {
            // 이 사전검사는 UX용이다. 실제 원자적 충돌 검사는 core target 잠금 안의 listener가 수행한다.
            if ($parent->nodeExists($name)) { throw new ApiException(409, 'copy_exists', '같은 이름의 파일이 있습니다.'); }
            $expected = hash_file('sha256', stream_get_meta_data($staged)['uri']);
            rewind($staged);
            $created = $parent->newFile($name, $staged);
            if (!$guarded) { throw new ApiException(503, 'write_guard_unavailable', '사본 생성 검증을 확인할 수 없습니다.'); }
            [$meta, $content] = $this->read($created->getId(), true);
            try {
                if (hash_file('sha256', stream_get_meta_data($content)['uri']) !== $expected) {
                    throw new ApiException(500, 'copy_verification_failed', '사본 바이트를 확인하지 못했습니다. 원본은 유지되며 생성한 이름의 파일을 확인하세요.');
                }
            } finally { fclose($content); }
            return $meta;
        } finally {
            $removeGuard();
            $this->events->removeListener(BeforeNodeWrittenEvent::class, $listener);
            $this->locks->releaseLock($key, ILockingProvider::LOCK_EXCLUSIVE);
            if (is_resource($staged)) { fclose($staged); }
        }
    }
}
