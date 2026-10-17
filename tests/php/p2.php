<?php
declare(strict_types=1);

use OCP\Constants;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\IUserSession;
use OCP\Server;
use OCP\Share\IManager;
use OCP\Share\IShare;

define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
$users = Server::get(IUserManager::class);
$session = Server::get(IUserSession::class);
$session->setUser($users->get('p0-a'));
$root = Server::get(IRootFolder::class);
$owner = $root->getUserFolder('p0-a');
$shares = Server::get(IManager::class);
$folder = $owner->nodeExists('rhwp-p2') ? $owner->get('rhwp-p2') : $owner->newFolder('rhwp-p2');
$mode = $argv[1] ?? 'setup';
$statePath = '/tmp/rhwp-p2-state.json';
if ($mode === 'setup') {
    if ($folder->nodeExists('moved.hwp')) { $folder->get('moved.hwp')->delete(); }
    $state = [];
    foreach (['read.hwp', 'update.hwpx', 'owner.hwp', 'private.hwpx', 'move.hwp', 'delete.hwpx', 'invalid.hwp', 'wrong.txt', 'protected.hwp', 'race.hwpx'] as $name) {
        $format = str_ends_with($name, 'hwpx') ? 'hwpx' : 'hwp';
        $bytes = file_get_contents('/test_samples/public/p0-basic.' . $format);
        if ($name === 'invalid.hwp') { $bytes = 'not a document'; }
        if ($name === 'protected.hwp') {
            $offset = strpos($bytes, 'HWP Document File');
            if ($offset === false) { throw new RuntimeException('FileHeader 찾기 실패'); }
            $bytes[$offset + 36] = chr(ord($bytes[$offset + 36]) | 2);
        }
        $file = $folder->nodeExists($name) ? $folder->get($name) : $folder->newFile($name);
        $file->putContent($bytes);
        foreach ($shares->getSharesBy('p0-a', IShare::TYPE_USER, $file) as $old) { $shares->deleteShare($old); }
        if (in_array($name, ['read.hwp', 'update.hwpx', 'race.hwpx'], true)) {
            $share = $shares->newShare()->setNode($file)->setShareType(IShare::TYPE_USER)->setSharedBy('p0-a')->setSharedWith('p0-b');
            $share->setPermissions(Constants::PERMISSION_READ | ($name === 'read.hwp' ? 0 : Constants::PERMISSION_UPDATE));
            $share = $shares->createShare($share);
            $session->setUser($users->get('p0-b'));
            $shares->acceptShare($share, 'p0-b');
            $session->setUser($users->get('p0-a'));
        }
        $state[$name] = $file->getId();
    }
    $state['folder'] = $folder->getId();
    file_put_contents($statePath, json_encode($state, JSON_THROW_ON_ERROR));
    echo json_encode($state, JSON_THROW_ON_ERROR) . "\n";
} elseif ($mode === 'state') {
    echo file_get_contents($statePath);
} elseif ($mode === 'mutate') {
    $state = json_decode(file_get_contents($statePath), true, flags: JSON_THROW_ON_ERROR);
    $node = $folder->get('move.hwp');
    $node->move($folder->getPath() . '/moved.hwp');
    $folder->get('delete.hwpx')->delete();
    foreach ($shares->getSharesBy('p0-a', IShare::TYPE_USER, $folder->get('read.hwp')) as $share) { $shares->deleteShare($share); }
    echo "PASS: 이동·삭제·공유 회수\n";
} elseif ($mode === 'verify') {
    $history = $owner->getParent()->get('files_versions/rhwp-p2');
    $count = count($history->getDirectoryListing());
    if ($count < 1) { throw new RuntimeException('versions 미생성'); }
    echo "PASS: versions 기록 $count 개\n";
}
