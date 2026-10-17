<?php
declare(strict_types=1);
use OCA\Rhwp\AppInfo\Application;
use OCA\Rhwp\Service\ApiException;
use OCA\Rhwp\Service\DocumentService;
use OCP\Server;
define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
Server::get(\OCP\IUserSession::class)->setUser(Server::get(\OCP\IUserManager::class)->get('p0-a'));
$root = Server::get(\OCP\Files\IRootFolder::class)->getUserFolder('p0-a');
$folder = $root->nodeExists('rhwp-p5') ? $root->get('rhwp-p5') : $root->newFolder('rhwp-p5');
$service = (new Application())->getContainer()->get(DocumentService::class);
function check(bool $ok, string $message): void {
    if (!$ok) { throw new RuntimeException($message); }
    echo "PASS: $message\n";
}
if (in_array($argv[1] ?? '', ['setup', 'setup-read'], true)) {
    $ids = [];
    $read = $folder->nodeExists('read.hwp') ? $folder->get('read.hwp') : $folder->newFile('read.hwp');
    $read->putContent(file_get_contents('/test_samples/public/p0-basic.hwp'));
    $shares = Server::get(\OCP\Share\IManager::class);
    foreach ($shares->getSharesBy('p0-a', \OCP\Share\IShare::TYPE_USER, $read) as $old) { $shares->deleteShare($old); }
    $share = $shares->newShare()->setNode($read)->setShareType(\OCP\Share\IShare::TYPE_USER)->setSharedBy('p0-a')->setSharedWith('p0-b')->setPermissions(\OCP\Constants::PERMISSION_READ);
    $share = $shares->createShare($share);
    Server::get(\OCP\IUserSession::class)->setUser(Server::get(\OCP\IUserManager::class)->get('p0-b'));
    $shares->acceptShare($share, 'p0-b');
    Server::get(\OCP\IUserSession::class)->setUser(Server::get(\OCP\IUserManager::class)->get('p0-a'));
    $ids['read.hwp'] = $read->getId();
    if ($argv[1] === 'setup-read') { echo json_encode($ids, JSON_THROW_ON_ERROR) . "\n"; exit; }
    foreach (glob('/test_samples/public/p5/*') as $path) {
        if (!preg_match('/\.(hwp|hwpx)$/', $path)) { continue; }
        $name = basename($path);
        $file = $folder->nodeExists($name) ? $folder->get($name) : $folder->newFile($name);
        $file->putContent(file_get_contents($path));
        if ($name === 'equation.hwpx') {
            $shares = Server::get(\OCP\Share\IManager::class);
            foreach ($shares->getSharesBy('p0-a', \OCP\Share\IShare::TYPE_USER, $file) as $old) { $shares->deleteShare($old); }
            $share = $shares->newShare()->setNode($file)->setShareType(\OCP\Share\IShare::TYPE_USER)->setSharedBy('p0-a')->setSharedWith('p0-b')->setPermissions(\OCP\Constants::PERMISSION_READ | \OCP\Constants::PERMISSION_UPDATE);
            $share = $shares->createShare($share);
            Server::get(\OCP\IUserSession::class)->setUser(Server::get(\OCP\IUserManager::class)->get('p0-b'));
            $shares->acceptShare($share, 'p0-b');
            Server::get(\OCP\IUserSession::class)->setUser(Server::get(\OCP\IUserManager::class)->get('p0-a'));
        }
        $ids[$name] = $file->getId();
    }
    echo json_encode($ids, JSON_THROW_ON_ERROR) . "\n";
    exit;
}
foreach (['password.hwp', 'password.hwpx', 'metadata.hwpx'] as $name) {
    $file = $folder->get($name);
    $before = hash('sha256', $file->getContent());
    try {
        $meta = $service->read($file->getId(), false);
        check(!$meta['canUpdate'], "$name 원본 수정 권한 차단");
        $input = fopen('/test_samples/public/p0-basic.' . pathinfo($name, PATHINFO_EXTENSION), 'rb');
        try {
            try { $service->write($file->getId(), $meta['etag'], $input); throw new RuntimeException('보호 파일 쓰기 허용'); }
            catch (ApiException $e) { check(in_array($e->status, [403, 422], true), "$name 서버 쓰기 차단"); }
        } finally { fclose($input); }
    } catch (ApiException $e) { check($e->status === 422, "$name 지원하지 않는 보호 컨테이너 거절"); }
    check(hash('sha256', $file->getContent()) === $before, "$name 원본 보존");
}
// NC Node 이벤트 경계에 실제 예외를 주입한다. HTTP 응답 모의와 구분한다.
$file = $folder->get('equation.hwp');
$events = Server::get(\OCP\EventDispatcher\IEventDispatcher::class);
foreach ([new \OCP\Files\NotEnoughSpaceException('P5 quota injection'), new \RuntimeException('P5 storage disconnected'), new ApiException(507, 'insufficient_storage', 'P5 quota')] as $failure) {
    $originalBytes = $file->getContent();
    $before = hash('sha256', $originalBytes);
    $meta = $service->read($file->getId(), false);
    $listener = static function (\OCP\Files\Events\Node\BeforeNodeWrittenEvent $event) use ($file, $failure): void {
        if ($event->getNode()->getId() === $file->getId()) { throw $failure; }
    };
    $events->addListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $listener, 100);
    $input = fopen('/test_samples/public/p0-basic.hwp', 'rb');
    try {
        try { $service->write($file->getId(), $meta['etag'], $input); throw new \LogicException('오류 주입 미실행'); }
        catch (ApiException $e) {
            check($e->status === ($failure instanceof ApiException ? 507 : 503), 'quota/storage 오류 상태 ' . $e->status . ' ' . $e->errorCode);
            check(hash('sha256', $file->getContent()) === $before, '쓰기 전 실패 원본 보존');
        }
    } finally {
        if (is_resource($input)) { fclose($input); }
        $events->removeListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $listener);
        // 실 HTTP 요청 종료 시 NC가 수행하는 요청별 잠금 정리를 재현한다.
        Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll();
    }
    check(hash('sha256', $file->getContent()) === $before, 'quota/storage 오류 후 원본 보존');
    $input = tmpfile(); fwrite($input, $originalBytes); rewind($input);
    try { $service->write($file->getId(), $meta['etag'], $input); } finally { fclose($input); }
    check(hash('sha256', $file->getContent()) === $before, '스토리지 복귀 후 재시도');
}
