<?php
declare(strict_types=1);
use OCA\Rhwp\AppInfo\Application;
use OCA\Rhwp\Service\ApiException;
use OCA\Rhwp\Service\DocumentService;
use OCP\Server;
use OCP\Constants;
use OCP\Share\IShare;
define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
$session = Server::get(\OCP\IUserSession::class);
$users = Server::get(\OCP\IUserManager::class);
$root = Server::get(\OCP\Files\IRootFolder::class);
$shares = Server::get(\OCP\Share\IManager::class);
$session->setUser($users->get('p0-a'));
$owner = $root->getUserFolder('p0-a');
$other = $root->getUserFolder('p0-b');
$service = (new Application())->getContainer()->get(DocumentService::class);
$sandbox = $owner->newFolder('rhwp-browser-' . bin2hex(random_bytes(5)));
$private = $other->newFolder('rhwp-private-' . bin2hex(random_bytes(5)));
$share = null;
function check(bool $ok, string $message): void { if (!$ok) { throw new RuntimeException($message); } echo "PASS: $message\n"; }
function denied(callable $action, int $status): void {
    try { $action(); throw new RuntimeException('잘못된 작업 허용'); }
    catch (ApiException $e) { check($e->status === $status, "접근/충돌 차단 $status"); }
    finally { Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll(); }
}
function copyInto(DocumentService $service, int $source, string $name, int $target): array {
    $stream = fopen('/test_samples/public/p0-basic.hwp', 'rb');
    try { return $service->saveAs($source, $name, '*', $stream, $target); }
    finally { if (is_resource($stream)) fclose($stream); }
}
function overwriteInto(DocumentService $service, int $source, string $name, int $folder, array $confirmed): array {
    $stream = fopen('/test_samples/public/p0-basic.hwp', 'rb');
    try { return $service->saveAs($source, $name, '', $stream, $folder, $confirmed['etag'], $confirmed['fileId']); }
    finally { if (is_resource($stream)) fclose($stream); }
}
try {
    $source = $sandbox->newFile('source.hwp', file_get_contents('/test_samples/public/p0-basic.hwp'));
    $target = $sandbox->newFolder('목적지');
    $target->newFolder('하위 폴더');
    $before = hash('sha256', $source->getContent());
    $listing = $service->browse($source->getId());
    check($listing['id'] === $sandbox->getId() && $listing['canCreate'], '원본 폴더에서 선택기 시작');
    check($listing['entries'][0]['type'] === 'folder', '폴더 먼저 표시');
    $nested = $service->browse($source->getId(), $target->getId());
    check($nested['parentId'] === $sandbox->getId() && str_ends_with($nested['path'], '/목적지'), '하위·상위 폴더 메타');
    check(count($service->browse($source->getId(), null, 'source')['entries']) === 1, '현재 폴더 검색');
    for ($i = 0; $i < 105; $i++) $target->newFile("row-$i.txt", 'test');
    $first = $service->browse($source->getId(), $target->getId());
    $second = $service->browse($source->getId(), $target->getId(), '', 100);
    check(count($first['entries']) === 100 && count($second['entries']) === 6 && $first['total'] === 106, '100개 단위 목록 페이지');
    $saved = copyInto($service, $source->getId(), '다른 폴더.hwp', $target->getId());
    check($target->get('다른 폴더.hwp')->getId() === $saved['fileId'], '선택한 폴더에 저장');
    check(hash('sha256', $source->getContent()) === $before, '원본 바이트 보존');
    denied(fn() => copyInto($service, $source->getId(), '다른 폴더.hwp', $target->getId()), 409);
    $confirmed = $service->target($source->getId(), '다른 폴더.hwp', $target->getId())['meta'];
    $overwritten = overwriteInto($service, $source->getId(), '다른 폴더.hwp', $target->getId(), $confirmed);
    check($overwritten['fileId'] === $saved['fileId'], '확인한 ETag와 ID로 기존 파일 덮어쓰기');
    check(hash('sha256', $source->getContent()) === $before, '다른 파일 덮어쓰기 후 원본 보존');
    $confirmed = $service->target($source->getId(), '다른 폴더.hwp', $target->getId())['meta'];
    $targetFile = $target->get('다른 폴더.hwp');
    $targetFile->putContent($targetFile->getContent() . 'changed');
    $changedHash = hash('sha256', $targetFile->getContent());
    denied(fn() => overwriteInto($service, $source->getId(), '다른 폴더.hwp', $target->getId(), $confirmed), 412);
    check(hash('sha256', $targetFile->getContent()) === $changedHash, '확인 뒤 변경된 대상 보존');
    $targetFile->delete();
    $target->newFile('다른 폴더.hwp', file_get_contents('/test_samples/public/p0-basic.hwp'));
    denied(fn() => overwriteInto($service, $source->getId(), '다른 폴더.hwp', $target->getId(), $confirmed), 412);
    denied(fn() => copyInto($service, $source->getId(), '../escape.hwp', $target->getId()), 422);
    denied(fn() => $service->browse($source->getId(), $private->getId()), 404);
    denied(fn() => copyInto($service, $source->getId(), 'private.hwp', $private->getId()), 404);
    denied(fn() => $service->browse($source->getId(), $source->getId()), 404);
    $share = $shares->createShare($shares->newShare()->setNode($sandbox)->setShareType(IShare::TYPE_USER)->setSharedBy('p0-a')->setSharedWith('p0-b')->setPermissions(Constants::PERMISSION_READ));
    $session->setUser($users->get('p0-b'));
    \OC_Util::tearDownFS();
    \OC_Util::setupFS('p0-b');
    $shares->acceptShare($share, 'p0-b');
    $readonly = $service->browse($source->getId(), $sandbox->getId());
    check(!$readonly['canCreate'], '읽기 전용 공유 폴더 저장 불가 표시');
    denied(fn() => copyInto($service, $source->getId(), 'denied.hwp', $sandbox->getId()), 403);
    $copyName = 'read-copy-' . bin2hex(random_bytes(5)) . '.hwp';
    $copy = copyInto($service, $source->getId(), $copyName, $other->getId());
    check($other->get($copyName)->getId() === $copy['fileId'], '읽기 전용 원본을 쓰기 가능한 내 폴더에 사본 저장');
    $other->get($copyName)->delete();
    $session->setUser(null);
    denied(fn() => $service->browse($source->getId(), 0), 401);
} finally {
    Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll();
    $session->setUser($users->get('p0-a'));
    if ($share !== null) $shares->deleteShare($share);
    $sandbox->delete();
    $session->setUser($users->get('p0-b'));
    $private->delete();
}
