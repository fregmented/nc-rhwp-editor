<?php
declare(strict_types=1);
use OCA\Rhwp\AppInfo\Application;
use OCA\Rhwp\Service\ApiException;
use OCA\Rhwp\Service\DocumentService;
use OCP\Server;
define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
$session = Server::get(\OCP\IUserSession::class);
$session->setUser(Server::get(\OCP\IUserManager::class)->get('p0-a'));
$folder = Server::get(\OCP\Files\IRootFolder::class)->getUserFolder('p0-a')->newFolder('p7-' . bin2hex(random_bytes(5)));
$service = (new Application())->getContainer()->get(DocumentService::class);
function check(bool $ok, string $message): void { if (!$ok) throw new RuntimeException($message); echo "PASS: $message\n"; }
function saveAs(DocumentService $service, int $id, string $name, string $bytesFormat, int $folderId): array {
    $stream = fopen('/test_samples/public/p0-basic.' . $bytesFormat, 'rb');
    try { return $service->saveAs($id, $name, '*', $stream, $folderId); }
    finally { if (is_resource($stream)) fclose($stream); Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll(); }
}
try {
    foreach (['hwp' => 'hwpx', 'hwpx' => 'hwp'] as $from => $to) {
        $source = $folder->newFile('source.' . $from, file_get_contents('/test_samples/public/p0-basic.' . $from));
        $before = hash('sha256', $source->getContent());
        $saved = saveAs($service, $source->getId(), 'converted.' . $to, $to, $folder->getId());
        check($saved['format'] === $to && $saved['fileId'] !== $source->getId(), "$from → $to 새 형식·새 ID");
        check(hash('sha256', $source->getContent()) === $before, "$from 변환 후 원본 보존");
        check(hash('sha256', $folder->get('converted.' . $to)->getContent()) === hash_file('sha256', '/test_samples/public/p0-basic.' . $to), "$to 대상 바이트 검증");
        try { saveAs($service, $source->getId(), 'wrong-' . $from . '.' . $to, $from, $folder->getId()); throw new RuntimeException('형식 불일치 허용'); }
        catch (ApiException $e) { check($e->status === 422, '이름과 실제 바이트 형식 불일치 거절'); }
        check(!$folder->nodeExists('wrong-' . $from . '.' . $to), '거절한 대상의 빈 파일도 생성하지 않음');
        $target = $folder->get('converted.' . $to);
        $meta = $service->read($target->getId(), false);
        $stream = fopen('/test_samples/public/p0-basic.' . $from, 'rb');
        try {
            try { $service->saveAs($source->getId(), $target->getName(), '', $stream, $folder->getId(), $meta['etag'], $target->getId()); throw new RuntimeException('덮어쓰기 형식 불일치 허용'); }
            catch (ApiException $e) { check($e->status === 422, '덮어쓰기에서도 대상 형식 유지'); }
        } finally { if (is_resource($stream)) fclose($stream); Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll(); }
        check(hash('sha256', $target->getContent()) === hash_file('sha256', '/test_samples/public/p0-basic.' . $to), '잘못된 덮어쓰기 후 대상 보존');
    }
} finally { $folder->delete(); }
