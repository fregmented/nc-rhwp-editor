<?php
declare(strict_types=1);

// Nextcloud 시험 컨테이너에서 php /p0-tests/size-limit.php 로 실행한다.
use OCA\Rhwp\AppInfo\Application;
use OCA\Rhwp\Service\ApiException;
use OCA\Rhwp\Service\DocumentService;
use OCP\IConfig;
use OCP\Server;

define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
$app = new Application();
$service = $app->getContainer()->get(DocumentService::class);
$config = Server::get(IConfig::class);
$appId = Application::APP_ID;
$key = 'max_document_bytes';
$hadValue = in_array($key, $config->getAppKeys($appId), true);
$previous = $config->getAppValue($appId, $key);
$memory = ini_get('memory_limit');
$input = tmpfile();
if ($input === false) { throw new RuntimeException('시험용 임시 파일 생성 실패'); }
function checkSize(bool $condition, string $label): void {
    if (!$condition) { throw new RuntimeException($label); }
    echo "PASS: $label\n";
}
try {
    $config->deleteAppValue($appId, $key);
    checkSize($service->limit() === 16777216, '기본 16 MiB 유지');
    foreach (['512', '67108864', '100000000', '104857600'] as $value) {
        $config->setAppValue($appId, $key, $value);
        checkSize($service->limit() === (int)$value, "허용 바이트 설정 $value");
    }
    foreach (['511', '104857601', '200000000', '', '100M', '-1'] as $value) {
        $config->setAppValue($appId, $key, $value);
        try { $service->limit(); throw new RuntimeException("잘못된 설정 허용: $value"); }
        catch (ApiException $e) { checkSize($e->status === 503 && $e->errorCode === 'invalid_size_configuration', "잘못된 설정 거절: $value"); }
    }
    $config->setAppValue($appId, $key, '104857600');
    ini_set('memory_limit', '256M');
    try { $service->stage($input); throw new RuntimeException('메모리 방어선 미적용'); }
    catch (ApiException $e) { checkSize($e->status === 413 && $e->errorCode === 'server_memory_limit', '100 MiB 설정에 부족한 메모리 거절'); }
    // 제한 경계의 실제 스트림 복사를 검사한다. 대형 문서를 PHP 문자열로 생성하지 않는다.
    ini_set('memory_limit', '-1');
    foreach ([104857600, 104857601] as $size) {
        checkSize(ftruncate($input, $size), "시험 스트림 크기 준비 $size");
        rewind($input);
        try {
            $staged = $service->stage($input);
            try { checkSize($size === 104857600 && fstat($staged)['size'] === $size, '정확히 100 MiB인 스트림 허용'); }
            finally { fclose($staged); }
        } catch (ApiException $e) {
            checkSize($size === 104857601 && $e->status === 413 && $e->errorCode === 'document_too_large', '100 MiB + 1바이트 거절');
        }
    }
} finally {
    fclose($input);
    ini_set('memory_limit', $memory);
    if ($hadValue) { $config->setAppValue($appId, $key, $previous); }
    else { $config->deleteAppValue($appId, $key); }
}
