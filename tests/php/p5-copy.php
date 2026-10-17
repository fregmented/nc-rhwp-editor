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
$folder = Server::get(\OCP\Files\IRootFolder::class)->getUserFolder('p0-a')->get('rhwp-p5');
$service = (new Application())->getContainer()->get(DocumentService::class);
function check(bool $ok, string $message): void { if (!$ok) { throw new RuntimeException($message); } echo "PASS: $message\n"; }
$source = $folder->get('equation.hwpx');
$originalHash = hash('sha256', $source->getContent());
$name = 'copy-' . bin2hex(random_bytes(6)) . '.hwpx';
$input = fopen('/test_samples/public/p5/equation.hwpx', 'rb');
try { $created = $service->saveAs($source->getId(), $name, '*', $input); } finally { if (is_resource($input)) { fclose($input); } }
check($created['fileId'] !== $source->getId() && $created['name'] === $name, '새 ID와 새 이름');
check(hash('sha256', $folder->get($name)->getContent()) === hash_file('sha256', '/test_samples/public/p5/equation.hwpx'), '사본 실제 바이트 검증');
check(hash('sha256', $source->getContent()) === $originalHash, '사본 저장 뒤 원본 보존');
foreach ([[$name, '*', 409], ['../escape.hwpx', '*', 422], ['changed.hwp', '*', 422], ['missing.hwpx', '', 428]] as [$target, $condition, $expected]) {
    $input = fopen('/test_samples/public/p5/equation.hwpx', 'rb');
    try {
        try { $service->saveAs($source->getId(), $target, $condition, $input); throw new RuntimeException('잘못된 생성 허용'); }
        catch (ApiException $e) { check($e->status === $expected, "사본 잘못된 이름/충돌/조건 $expected"); }
    } finally { if (is_resource($input)) { fclose($input); } Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll(); }
}
check(hash('sha256', $folder->get($name)->getContent()) === hash_file('sha256', '/test_samples/public/p5/equation.hwpx'), '이름 충돌 후 기존 사본 보존');
$raceName = 'race-' . bin2hex(random_bytes(6)) . '.hwpx';
$raced = false;
$boundary = static function (\OCP\Files\Events\Node\BeforeNodeWrittenEvent $event) use ($folder, $raceName, &$raced): void {
    if ($event->getNode()->getPath() !== $folder->getPath() . '/' . $raceName || $raced) { return; }
    $raced = true;
    $process = proc_open([PHP_BINARY, '/p0-tests/p5-create-compete.php', (string)$folder->getId(), $raceName], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    $output = stream_get_contents($pipes[1]); $error = stream_get_contents($pipes[2]);
    fclose($pipes[1]); fclose($pipes[2]);
    check(proc_close($process) === 0 && trim($output) === 'LOCKED', '새 대상 core 잠금에서 외부 Node 생성 차단 ' . trim($error));
};
$events = Server::get(\OCP\EventDispatcher\IEventDispatcher::class);
$events->addListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $boundary, 100);
$input = fopen('/test_samples/public/p5/equation.hwpx', 'rb');
try { $service->saveAs($source->getId(), $raceName, '*', $input); }
finally { if (is_resource($input)) { fclose($input); } $events->removeListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $boundary); }
check($raced, '사본 생성 잠금 경계 경합 실행');
$blockedName = 'guard-' . bin2hex(random_bytes(6)) . '.hwpx';
$skip = static function (\OCP\Files\Events\Node\BeforeNodeWrittenEvent $event) use ($folder, $blockedName): void {
    if ($event->getNode()->getPath() === $folder->getPath() . '/' . $blockedName) { throw new RuntimeException('P5 skipped create guard'); }
};
$events->addListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $skip, 100);
$input = fopen('/test_samples/public/p5/equation.hwpx', 'rb');
try {
    try { $service->saveAs($source->getId(), $blockedName, '*', $input); throw new RuntimeException('생성 검증 누락 허용'); }
    catch (ApiException $e) { check($e->status === 503 && !$folder->nodeExists($blockedName), '사본 검증 누락도 물리 생성 전 차단'); }
} finally {
    if (is_resource($input)) { fclose($input); }
    $events->removeListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $skip);
    Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll();
}
foreach (['metadata.hwpx', 'password.hwp'] as $protected) {
    $input = fopen('/test_samples/public/p0-basic.' . pathinfo($protected, PATHINFO_EXTENSION), 'rb');
    try {
        try { $service->saveAs($folder->get($protected)->getId(), 'blocked-' . bin2hex(random_bytes(3)) . '.' . pathinfo($protected, PATHINFO_EXTENSION), '*', $input); throw new RuntimeException('보호 사본 허용'); }
        catch (ApiException $e) { check($e->status === 422, '보호 문서 사본 생성 차단'); }
    } finally { if (is_resource($input)) { fclose($input); } Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll(); }
}
