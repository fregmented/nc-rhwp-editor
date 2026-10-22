<?php
declare(strict_types=1);

namespace OCA\Rhwp\Service;

/** 컨테이너 식별·암호화 차단용 검사이며 문서 무손실/완전성 판정이 아니다. */
final class DocumentFormat {
    public function validate(string $path, string $format): bool {
        if ($format === 'hwpx') {
            return $this->hwpx($path);
        }
        return $this->hwp($path);
    }

    private function invalid(): never {
        throw new ApiException(422, 'invalid_document', '문서 컨테이너를 확인할 수 없습니다.');
    }

    private function hwpx(string $path): bool {
        $zip = new \ZipArchive();
        if ($zip->open($path, \ZipArchive::RDONLY) !== true) {
            $this->invalid();
        }
        try {
            if ($zip->numFiles > 10000) { $this->invalid(); }
            $total = 0;
            $seen = []; $protected = false;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $entry = $zip->statIndex($i);
                if ($entry === false || isset($seen[$entry['name']]) || preg_match('~(^/|\\\\|(^|/)\.\.(/|$))~', $entry['name'])) {
                    $this->invalid();
                }
                $seen[$entry['name']] = true;
                if (preg_match('~(encrypt|signature)~i', $entry['name'])) { $protected = true; }
                $total += $entry['size'];
                if ($total > 128 * 1024 * 1024 || $entry['encryption_method'] !== 0) { $this->invalid(); }
            }
            if ($zip->getFromName('mimetype', 128) !== 'application/hwp+zip') { $this->invalid(); }
            foreach (['version.xml', 'Contents/header.xml', 'Contents/section0.xml', 'Contents/content.hpf'] as $name) {
                $stat = $zip->statName($name);
                if ($stat === false || $stat['size'] > 8 * 1024 * 1024) { $this->invalid(); }
                $xml = $zip->getFromName($name);
                if ($xml === false || stripos($xml, '<!DOCTYPE') !== false || stripos($xml, '<!ENTITY') !== false) { $this->invalid(); }
                $doc = new \DOMDocument();
                if (!@$doc->loadXML($xml, LIBXML_NONET)) { $this->invalid(); }
                if ($name === 'Contents/content.hpf') {
                    // 현재 엔진이 보존을 입증하지 못한 사용자 문서 속성은 원본 저장 금지.
                    $xpath = new \DOMXPath($doc);
                    foreach ($xpath->query('//*[local-name()="metadata"]/*') as $property) {
                        if (!$property instanceof \DOMElement) { $this->invalid(); }
                        $value = trim($property->textContent);
                        if ($value === '') { continue; }
                        $key = $property->getAttribute('name');
                        if ($property->localName === 'language' || ($key === 'creator' && $value === 'rhwp')) { continue; }
                        $protected = true;
                    }
                }
            }
            return !$protected;
        } finally { $zip->close(); }
    }

    private function hwp(string $path): bool {
        $handle = fopen($path, 'rb');
        if ($handle === false) { $this->invalid(); }
        try {
            $size = filesize($path);
            $header = fread($handle, 512);
            if (strlen($header) !== 512 || substr($header, 0, 8) !== hex2bin('d0cf11e0a1b11ae1') || substr($header, 28, 2) !== "\xfe\xff") { $this->invalid(); }
            $u32 = static fn(string $bytes, int $at): int => unpack('V', substr($bytes, $at, 4))[1];
            $shift = unpack('v', substr($header, 30, 2))[1];
            if (!in_array($shift, [9, 12], true)) { $this->invalid(); }
            $sectorSize = 1 << $shift;
            $sector = function (int $id) use ($handle, $sectorSize, $size): string {
                if ($id < 0 || ($id + 2) * $sectorSize > $size) { $this->invalid(); }
                fseek($handle, ($id + 1) * $sectorSize);
                $data = fread($handle, $sectorSize);
                if (strlen($data) !== $sectorSize) { $this->invalid(); }
                return $data;
            };
            // 큰 DIFAT 확장 컨테이너는 검증 범위를 벗어나므로 보수적으로 거절한다.
            $fatCount = $u32($header, 44);
            if ($fatCount < 1 || $fatCount > 109 || $u32($header, 72) !== 0) { $this->invalid(); }
            $fat = [];
            for ($i = 0; $i < $fatCount; $i++) { $fat = array_merge($fat, array_values(unpack('V*', $sector($u32($header, 76 + $i * 4))))); }
            $chain = function (int $id, array $table, callable $read, int $limit): string {
                $out = ''; $visited = [];
                while ($id !== 0xfffffffe) {
                    if (isset($visited[$id]) || !isset($table[$id]) || count($visited) >= $limit) { $this->invalid(); }
                    $visited[$id] = true;
                    $out .= $read($id);
                    $id = $table[$id];
                }
                return $out;
            };
            $directory = $chain($u32($header, 48), $fat, $sector, 256);
            $root = null; $fileHeader = null; $body = false; $docInfo = false;
            for ($at = 0; $at + 128 <= strlen($directory); $at += 128) {
                $entry = substr($directory, $at, 128);
                $length = unpack('v', substr($entry, 64, 2))[1];
                if ($length < 2 || $length > 64) { continue; }
                $name = iconv('UTF-16LE', 'UTF-8', substr($entry, 0, $length - 2));
                if (ord($entry[66]) === 5) { $root = $entry; }
                if ($name === 'FileHeader' && ord($entry[66]) === 2) { $fileHeader = $entry; }
                if ($name === 'BodyText') { $body = true; }
                if ($name === 'DocInfo') { $docInfo = true; }
            }
            if ($root === null || $fileHeader === null || !$body || !$docInfo || $u32($fileHeader, 120) !== 256) { $this->invalid(); }
            $miniFatBytes = $chain($u32($header, 60), $fat, $sector, 256);
            $miniFat = array_values(unpack('V*', $miniFatBytes));
            $miniStream = $chain($u32($root, 116), $fat, $sector, (int)ceil($size / $sectorSize));
            $data = $chain($u32($fileHeader, 116), $miniFat, static fn(int $id): string => substr($miniStream, $id * 64, 64), 4);
            if (strlen($data) < 256 || substr($data, 0, 17) !== 'HWP Document File') { $this->invalid(); }
            // password, distribution, DRM, certificate encryption/signature 보존은 미지원.
            return ($u32($data, 36) & (2 | 4 | 16 | 128 | 256 | 512 | 1024)) === 0;
        } finally { fclose($handle); }
    }
}
