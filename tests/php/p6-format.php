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
// 원본 샘플을 수정하지 않고 보호 플래그별 새 임시 사본으로 검증한다.
$bytes = file_get_contents('/test_samples/public/p0-basic.hwp');
$header = strpos($bytes, 'HWP Document File');
if ($header === false) { throw new RuntimeException('FileHeader 누락'); }
foreach ([2, 4, 16, 128, 256, 512, 1024] as $flag) {
    $copy = substr_replace($bytes, pack('V', $flag | 1), $header + 36, 4);
    $temp = tmpfile();
    try {
        fwrite($temp, $copy);
        if ($validator->validate(stream_get_meta_data($temp)['uri'], 'hwp')) { throw new RuntimeException("보호 비트 허용: $flag"); }
    } finally { fclose($temp); }
}
echo "PASS: HWP 보호 비트 7개 저장 차단\n";
