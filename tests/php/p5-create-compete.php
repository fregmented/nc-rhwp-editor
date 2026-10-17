<?php
declare(strict_types=1);
define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
\OCP\Server::get(\OCP\IUserSession::class)->setUser(\OCP\Server::get(\OCP\IUserManager::class)->get('p0-a'));
$root = \OCP\Server::get(\OCP\Files\IRootFolder::class)->getUserFolder('p0-a');
$folder = $root->getById((int)$argv[1])[0];
try { $folder->newFile($argv[2], 'EXTERNAL_WRITER'); echo "WROTE\n"; }
catch (\OCP\Lock\LockedException) { echo "LOCKED\n"; }
