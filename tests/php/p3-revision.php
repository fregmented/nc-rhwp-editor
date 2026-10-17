<?php
declare(strict_types=1);

use OCA\Rhwp\Service\ApiException;
use OCA\Rhwp\Service\DocumentService;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;

define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
Server::get(IUserSession::class)->setUser(Server::get(IUserManager::class)->get('p0-a'));
$owner = Server::get(IRootFolder::class)->getUserFolder('p0-a');
$folder = $owner->nodeExists('rhwp-p3-revision') ? $owner->get('rhwp-p3-revision') : $owner->newFolder('rhwp-p3-revision');
$file = $folder->nodeExists('same-size.hwp') ? $folder->get('same-size.hwp') : $folder->newFile('same-size.hwp');
$bytes = file_get_contents('/test_samples/public/p0-basic.hwp');
// CFB transaction signature 필드: 문서 스트림·길이를 바꾸지 않는 유효한 헤더 변경.
$changed = $bytes;
$changed[52] = chr(ord($changed[52]) ^ 1);
$stamp = time() - 20;
$file->putContent($bytes);
$file->touch($stamp);
$file = $folder->get('same-size.hwp');
$nativeBefore = $file->getEtag();
$service = Server::get(DocumentService::class);
$before = $service->read($file->getId(), false);
$file->putContent($changed);
$file->touch($stamp);
$file = $folder->get('same-size.hwp');
$nativeAfter = $file->getEtag();
if ($nativeBefore !== $nativeAfter) { throw new RuntimeException('시험 전제 실패: NC Local ETag 재사용 미재현'); }
$after = $service->read($file->getId(), false);
if ($before['etag'] === $after['etag']) { throw new RuntimeException('다른 바이트가 같은 앱 revision을 반환'); }
$input = tmpfile();
fwrite($input, $bytes); rewind($input);
try {
    try { $service->write($file->getId(), $before['etag'], $input); throw new RuntimeException('stale 쓰기가 허용됨'); }
    catch (ApiException $e) { if ($e->status !== 412 || $e->errorCode !== 'revision_conflict') { throw $e; } }
} finally { fclose($input); }
if (hash('sha256', $file->getContent()) !== hash('sha256', $changed)) { throw new RuntimeException('stale 쓰기가 원본 변경'); }
echo "PASS: NC Local 동일 mtime·크기 ETag 재사용 재현 / 앱 revision 구분 / stale 412 / 원본 보존\n";
