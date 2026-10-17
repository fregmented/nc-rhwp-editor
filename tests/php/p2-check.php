<?php
declare(strict_types=1);

use OCA\Rhwp\AppInfo\Application;
use OCA\Rhwp\Service\ApiException;
use OCA\Rhwp\Service\DocumentFormat;
use OCA\Rhwp\Service\DocumentService;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;

define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
$app = new Application();
$service = $app->getContainer()->get(DocumentService::class);
$format = new DocumentFormat();
$state = json_decode(file_get_contents('/tmp/rhwp-p2-state.json'), true, flags: JSON_THROW_ON_ERROR);
function check(bool $condition, string $message): void {
    if (!$condition) { throw new RuntimeException($message); }
    echo "PASS: $message\n";
}
foreach (['hwp', 'hwpx'] as $ext) {
    check($format->validate('/test_samples/public/p0-basic.' . $ext, $ext), "$ext 합성 문서 컨테이너");
}
foreach (['traversal', 'doctype', 'wrong-mimetype', 'signed'] as $case) {
    $archive = tmpfile();
    fwrite($archive, file_get_contents('/test_samples/public/p0-basic.hwpx'));
    $archivePath = stream_get_meta_data($archive)['uri'];
    $zip = new ZipArchive(); $zip->open($archivePath);
    if ($case === 'traversal') { $zip->addFromString('../outside.xml', '<x/>'); }
    if ($case === 'doctype') { $zip->addFromString('version.xml', '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>'); }
    if ($case === 'wrong-mimetype') { $zip->addFromString('mimetype', 'application/zip'); }
    if ($case === 'signed') { $zip->addFromString('META-INF/signatures.xml', '<signature/>'); }
    $zip->close();
    try {
        if ($case === 'signed') { check(!$format->validate($archivePath, 'hwpx'), '서명 문서 원본 저장 금지'); }
        else {
            try { $format->validate($archivePath, 'hwpx'); throw new RuntimeException('악성 ZIP 미검사'); }
            catch (ApiException $e) { check($e->status === 422, "HWPX $case 거절"); }
        }
    } finally { fclose($archive); }
}
Server::get(IUserSession::class)->setUser(null);
try { $service->read($state['owner.hwp'], false); throw new RuntimeException('세션 미검사'); }
catch (ApiException $e) { check($e->status === 401, '서비스 자체도 미로그인 거절'); }
Server::get(IUserSession::class)->setUser(Server::get(IUserManager::class)->get('p0-a'));
foreach (['owner.hwp', 'update.hwpx'] as $name) {
    $meta = $service->read($state[$name], false);
    check($meta['canUpdate'] && $meta['etag'][0] === '"', "$name 메타·ETag");
}
$temp = tmpfile();
fwrite($temp, 'not hwp');
foreach (['hwp', 'hwpx'] as $ext) {
    try { $format->validate(stream_get_meta_data($temp)['uri'], $ext); throw new RuntimeException('형식 미검사'); }
    catch (ApiException $e) { check($e->status === 422, "$ext 잘못된 형식 거절"); }
}
fclose($temp);
check(!$service->read($state['protected.hwp'], false)['canUpdate'], '암호화 플래그 문서 원본 저장 금지');
$meta = $service->read($state['owner.hwp'], false);
$events = Server::get(\OCP\EventDispatcher\IEventDispatcher::class);
$competed = false;
$boundary = static function (\OCP\Files\Events\Node\BeforeNodeWrittenEvent $event) use ($state, &$competed): void {
    if ($event->getNode()->getId() !== $state['owner.hwp'] || $competed) { return; }
    $competed = true;
    $process = proc_open([PHP_BINARY, '/p0-tests/p2-compete.php', (string)$state['owner.hwp']], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    $output = stream_get_contents($pipes[1]); $error = stream_get_contents($pipes[2]);
    fclose($pipes[1]); fclose($pipes[2]);
    check(proc_close($process) === 0 && trim($output) === 'LOCKED', 'ETag 검증 이벤트 실행 중 별도 프로세스 Node 쓰기 차단: ' . trim($error));
};
$events->addListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $boundary, 100);
$input = fopen('/test_samples/public/p0-basic.hwp', 'rb');
try {
    $result = $service->write($state['owner.hwp'], $meta['etag'], $input);
    check($competed && $result['etag'] !== $meta['etag'], 'NC pre-write shared 잠금 내 검증 후 putContent 승격 및 새 ETag');
} finally { fclose($input); $events->removeListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $boundary); }

// view post hook 뒤 Node API가 반환되기 직전 오류를 주입한다. 원본과 다른 ZIP을 써 복원을 확인한다.
$before = $service->read($state['update.hwpx'], true);
$original = stream_get_contents($before[1]); fclose($before[1]);
$temp = tmpfile(); fwrite($temp, $original);
$zip = new ZipArchive(); $zip->open(stream_get_meta_data($temp)['uri']);
$zip->setArchiveComment('P2 fault injection payload'); $zip->close(); rewind($temp);
$written = 0;
$fault = static function (\OCP\EventDispatcher\GenericEvent $event) use ($state, &$written): void {
    if ($event->getSubject()->getId() === $state['update.hwpx'] && ++$written === 2) { throw new RuntimeException('P2 injected post-write failure'); }
};
$events->addListener('\\OCP\\Files::postWrite', $fault, 100);
try {
    try { $service->write($state['update.hwpx'], $before[0]['etag'], $temp); throw new RuntimeException('오류 주입 미실행'); }
    catch (ApiException $e) { check($e->errorCode === 'save_failed_original_restored', '실제 쓰기 후 실패 시 원본 복원·성공 응답 금지'); }
} finally {
    if (is_resource($temp)) { fclose($temp); }
    $events->removeListener('\\OCP\\Files::postWrite', $fault);
}
$after = $service->read($state['update.hwpx'], true);
check(hash('sha256', stream_get_contents($after[1])) === hash('sha256', $original), '실패 후 원본 bytes SHA-256 보존');
fclose($after[1]);
$recovery = $app->getContainer()->get(\OCP\Files\IAppData::class)->getFolder('recovery');
$recoveries = array_filter($recovery->getDirectoryListing(), static fn($file) => str_starts_with($file->getName(), $state['update.hwpx'] . '-'));
check(count($recoveries) >= 1, '저장 실패의 영속 관리자 복구본 유지');
