<?php
declare(strict_types=1);
require '/var/www/html/lib/composer/autoload.php';
require '/var/www/html/3rdparty/autoload.php';
require '/p0-app/lib/Service/ApiException.php';
require '/p0-app/lib/Service/DocumentFormat.php';
$validator = new \OCA\Rhwp\Service\DocumentFormat();
$checks = 0;
foreach (['hwp', 'hwpx'] as $format) {
    if (!$validator->validate("/test_samples/public/p0-basic.$format", $format)) { throw new RuntimeException('기본 컨테이너 거절'); }
    $checks++;
    $temp = tmpfile(); fwrite($temp, 'broken');
    try {
        try { $validator->validate(stream_get_meta_data($temp)['uri'], $format); throw new RuntimeException('손상 문서 허용'); }
        catch (\OCA\Rhwp\Service\ApiException $e) { if ($e->status !== 422) { throw $e; } $checks++; }
    } finally { fclose($temp); }
}
foreach (['password.hwp', 'password.hwpx'] as $name) {
    $path = '/test_samples/public/p5/' . $name;
    if (!file_exists($path)) { throw new RuntimeException('암호화 fixture 누락'); }
    try {
        if ($validator->validate($path, pathinfo($path, PATHINFO_EXTENSION))) { throw new RuntimeException('보호 문서 수정 허용'); }
        $checks++;
    } catch (\OCA\Rhwp\Service\ApiException $e) { if ($e->status !== 422) { throw $e; } $checks++; }
}
echo "PASS: DocumentFormat 독립 단위 검사 $checks\n";
