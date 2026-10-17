<?php

declare(strict_types=1);

use OCP\Constants;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;
use OCP\Share\IManager;
use OCP\Share\IShare;

define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';

function check(bool $condition, string $message): void {
    if (!$condition) {
        throw new RuntimeException($message);
    }
    echo "PASS: $message\n";
}

$users = Server::get(IUserManager::class);
$session = Server::get(IUserSession::class);
$root = Server::get(IRootFolder::class);
$shares = Server::get(IManager::class);
$mode = $argv[1] ?? 'check';
$statePath = '/tmp/rhwp-p0-state.json';

if ($mode === 'setup') {
    $password = getenv('P0_USER_PASSWORD');
    if (!$password) {
        throw new RuntimeException('P0_USER_PASSWORD 필요');
    }
    foreach (['p0-a', 'p0-b'] as $uid) {
        if ($users->get($uid) === null) {
            $users->createUser($uid, $password);
        }
    }
    $session->setUser($users->get('p0-a'));
    $owner = $root->getUserFolder('p0-a');
    $folder = $owner->nodeExists('rhwp-p0') ? $owner->get('rhwp-p0') : $owner->newFolder('rhwp-p0');
    $state = [];
    foreach (['read' => 'hwp', 'update' => 'hwpx'] as $scenario => $format) {
        $name = "$scenario.$format";
        $samples = glob("/test_samples/*.$format");
        if (!$samples) {
            $samples = glob("/test_samples/public/*.$format");
        }
        if (!$samples) {
            throw new RuntimeException("test_samples에 $format 입력 필요");
        }
        $content = file_get_contents($samples[0]);
        $file = $folder->nodeExists($name) ? $folder->get($name) : $folder->newFile($name, $content);
        check($file instanceof File, "$scenario: File 타입");
        $file->putContent($content);
        foreach ($shares->getSharesBy('p0-a', IShare::TYPE_USER, $file) as $oldShare) {
            $shares->deleteShare($oldShare);
        }
        $share = $shares->newShare();
        $share->setNode($file);
        $share->setShareType(IShare::TYPE_USER);
        $share->setSharedBy('p0-a');
        $share->setSharedWith('p0-b');
        $share->setPermissions(Constants::PERMISSION_READ | ($scenario === 'update' ? Constants::PERMISSION_UPDATE : 0));
        $share = $shares->createShare($share);
        $session->setUser($users->get('p0-b'));
        $shares->acceptShare($share, 'p0-b');
        $session->setUser($users->get('p0-a'));
        $state[$scenario] = ['fileId' => $file->getId(), 'shareId' => $share->getFullId(), 'hash' => hash('sha256', $file->getContent())];
    }
    $hwpSamples = glob('/test_samples/*.hwp') ?: glob('/test_samples/public/*.hwp');
    $private = $folder->nodeExists('unshared.hwp') ? $folder->get('unshared.hwp') : $folder->newFile('unshared.hwp', file_get_contents($hwpSamples[0]));
    $state['privateId'] = $private->getId();
    file_put_contents($statePath, json_encode($state, JSON_THROW_ON_ERROR));
    check(true, '계정 A/B 및 원본 복사본/읽기·수정 공유 생성');
    exit(0);
}

$state = json_decode(file_get_contents($statePath), true, flags: JSON_THROW_ON_ERROR);
$session->setUser($users->get('p0-b'));
$recipient = $root->getUserFolder('p0-b');
if ($mode === 'revoke') {
    $session->setUser($users->get('p0-a'));
    $shares->deleteShare($shares->getShareById($state['read']['shareId']));
    check(true, '읽기 공유 회수');
    exit(0);
}
if ($mode === 'revoked') {
    check(count($recipient->getById($state['read']['fileId'])) === 0, '회수 후 B의 fileId 조회 결과 없음');
    exit(0);
}

check(count($recipient->getById($state['privateId'])) === 0, '공유하지 않은 A 파일은 B에게 노출되지 않음');
foreach (['read' => false, 'update' => true] as $scenario => $canUpdate) {
    $nodes = $recipient->getById($state[$scenario]['fileId']);
    check(count($nodes) === 1 && $nodes[0] instanceof File, "$scenario: B의 UserFolder->getById 결과");
    $file = $nodes[0];
    check($file->isReadable(), "$scenario: 읽기 가능");
    check($file->isUpdateable() === $canUpdate, "$scenario: 수정 권한 분리");
    check(hash('sha256', $file->getContent()) === $state[$scenario]['hash'], "$scenario: 원본 복사 바이트 읽기");
    if ($canUpdate) {
        // 문서 구조는 바꾸지 않고 복사본에 동일 바이트를 쓰는 권한 API 검사다.
        $file->putContent($file->getContent());
        check($file->getETag() !== '', '수정 가능한 복사본 쓰기 및 ETag 조회');
    } else {
        $denied = false;
        try {
            $file->putContent($file->getContent());
        } catch (\OCP\Files\NotPermittedException $e) {
            $denied = true;
        }
        check($denied, '읽기 전용 복사본 putContent 거부');
    }
}
