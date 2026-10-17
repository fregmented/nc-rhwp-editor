<?php
declare(strict_types=1);
use OCP\Server;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\IUserSession;
use OCA\Rhwp\AppInfo\Application;
use OCA\Rhwp\Service\DocumentService;
define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
function check(bool $ok, string $label): void { if (!$ok) { throw new RuntimeException($label); } echo "PASS: $label\n"; }
$user = Server::get(IUserManager::class)->get('p0-a');
Server::get(IUserSession::class)->setUser($user);
$root = Server::get(IRootFolder::class)->getUserFolder('p0-a');
$folder = $root->nodeExists('rhwp-p6') ? $root->get('rhwp-p6') : $root->newFolder('rhwp-p6');
$mode = $argv[1] ?? 'snapshot';
$service = (new Application())->getContainer()->get(DocumentService::class);
if ($mode === 'snapshot') {
    $state = [];
    foreach (['hwp', 'hwpx'] as $format) {
        $file = $folder->nodeExists("lifecycle.$format") ? $folder->get("lifecycle.$format") : $folder->newFile("lifecycle.$format", file_get_contents("/test_samples/public/p0-basic.$format"));
        $state[$format] = ['id' => $file->getId(), 'sha256' => hash('sha256', $file->getContent())];
    }
    file_put_contents('/tmp/rhwp-p6-snapshot.json', json_encode($state, JSON_THROW_ON_ERROR));
    echo json_encode($state, JSON_THROW_ON_ERROR) . "\n";
} elseif ($mode === 'preserved') {
    $state = json_decode(file_get_contents('/tmp/rhwp-p6-snapshot.json'), true, flags: JSON_THROW_ON_ERROR);
    foreach ($state as $format => $before) {
        $file = $folder->get("lifecycle.$format");
        check($file->getId() === $before['id'] && hash('sha256', $file->getContent()) === $before['sha256'], "$format 앱 수명주기 후 ID·원본 보존");
        check($service->read($file->getId(), false)['canUpdate'], "$format 재설치 후 서비스 접근");
    }
} elseif ($mode === 'package') {
    $appPath = '/var/www/html/custom_apps/nc-rhwp-editor';
    $manifest = [];
    foreach (file($appPath . '/MANIFEST.sha256', FILE_IGNORE_NEW_LINES) as $line) {
        if (!preg_match('/^[a-f0-9]{64}  (.+)$/', $line, $match)) { throw new RuntimeException('잘못된 manifest'); }
        $manifest[$match[1]] = true;
    }
    $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($appPath, FilesystemIterator::SKIP_DOTS));
    foreach ($files as $file) {
        $name = substr($file->getPathname(), strlen($appPath) + 1);
        check(!$file->isLink() && ($name === 'MANIFEST.sha256' || isset($manifest[$name])), 'manifest에 없는 파일·링크 없음: ' . $name);
        if (str_ends_with(strtolower($name), '.php')) { check((bool)preg_match('~^(appinfo|lib|templates)/~', $name), '실행 PHP 범위: ' . $name); }
        if (preg_match('~(^|/)(source|node_modules|\.env|\.git)(/|$)~', $name)) { throw new RuntimeException('비배포 경로 노출'); }
    }
    check(is_file($appPath . '/SOURCE.tar.gz'), '대응 소스 압축 제공');
} elseif ($mode === 'version') {
    // NC 부트스트랩은 libxml 외부 파일 loader를 제한하므로 PHP로 읽은 문자열을 파싱한다.
    $info = simplexml_load_string(file_get_contents('/var/www/html/custom_apps/nc-rhwp-editor/appinfo/info.xml'));
    $expectedVersion = (string)$info->version;
    $storedVersion = Server::get(\OCP\IConfig::class)->getAppValue('nc-rhwp-editor', 'installed_version');
    check($expectedVersion !== '' && $storedVersion === $expectedVersion, '업그레이드 후 installed_version 일치 (' . $storedVersion . ' / ' . $expectedVersion . ')');
} elseif ($mode === 'storage') {
    check(str_starts_with($folder->getStorage()->getId(), 'object::user:'), '실제 Nextcloud Primary ObjectStore storage ID');
    $state = json_decode(file_get_contents('/tmp/rhwp-p2-state.json'), true, flags: JSON_THROW_ON_ERROR);
    $versions = Server::get(\OCA\Files_Versions\Versions\IVersionManager::class);
    foreach (['owner.hwp', 'update.hwpx'] as $name) {
        $file = $root->getById($state[$name])[0];
        $history = $versions->getVersionsForFile($user, $file);
        check(count($history) > 0, "$name Primary S3 versions 조회");
        $stream = $versions->read($history[0]);
        check(is_resource($stream) && strlen(stream_get_contents($stream)) > 0, "$name versions bytes 읽기");
        fclose($stream);
    }
}
