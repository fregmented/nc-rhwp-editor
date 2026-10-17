<?php
declare(strict_types=1);
define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . "\n"); exit(1); });
$session = \OCP\Server::get(\OCP\IUserSession::class);
$session->setUser(\OCP\Server::get(\OCP\IUserManager::class)->get('p0-a'));
$file = \OCP\Server::get(\OCP\Files\IRootFolder::class)->getUserFolder('p0-a')->getById((int)$argv[1])[0];
try {
    // RHWP의 앱 잠금을 사용하지 않는 외부 Node writer를 재현한다.
    $file->putContent('external writer must be blocked');
    fwrite(STDERR, "외부 쓰기 미차단\n"); exit(1);
} catch (\OCP\Lock\LockedException) { echo "LOCKED\n"; }
