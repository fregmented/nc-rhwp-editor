<?php
declare(strict_types=1);
use OCA\Rhwp\AppInfo\Application;
use OCA\Rhwp\Service\DocumentService;
use OCP\Server;
define('OC_CONSOLE', true);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $e): never { fwrite(STDERR, get_class($e) . ': ' . $e->getMessage() . "\n"); exit(1); });
Server::get(\OCP\IUserSession::class)->setUser(Server::get(\OCP\IUserManager::class)->get('p0-a'));
$root = Server::get(\OCP\Files\IRootFolder::class)->getUserFolder('p0-a');
if (($argv[1] ?? '') === 'reader') {
    $file = $root->getById((int)$argv[2])[0];
    $file->lock(\OCP\Lock\ILockingProvider::LOCK_SHARED);
    echo "READY\n"; flush();
    fgets(STDIN);
    $file->unlock(\OCP\Lock\ILockingProvider::LOCK_SHARED);
    exit;
}
$app = new Application();
$service = $app->getContainer()->get(DocumentService::class);
$file = $root->newFile('audit-recovery-' . bin2hex(random_bytes(5)) . '.hwp', file_get_contents('/test_samples/public/p0-basic.hwp'));
$before = hash('sha256', $file->getContent());
$events = Server::get(\OCP\EventDispatcher\IEventDispatcher::class);
$recovery = null;
$created = [];
try {
    for ($i = 0; $i < 2; $i++) {
        $meta = $service->read($file->getId(), false);
        $process = null; $pipes = [];
        $reader = static function (\OCP\Files\Events\Node\BeforeNodeWrittenEvent $event) use ($file, &$process, &$pipes): void {
            if ($event->getNode()->getId() !== $file->getId()) return;
            $process = proc_open([PHP_BINARY, __FILE__, 'reader', (string)$file->getId()], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
            if (trim(fgets($pipes[1])) !== 'READY') throw new RuntimeException('Reader failed');
        };
        // Run after the application validation/backup listener but before core write promotion.
        $events->addListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $reader, -100);
        $input = fopen('/test_samples/public/p0-basic.hwp', 'rb');
        try {
            try { $service->write($file->getId(), $meta['etag'], $input); throw new RuntimeException('Expected lock conflict'); }
            catch (\OCP\Lock\LockedException) { echo "Expected pre-write lock conflict $i\n"; }
        } finally {
            fclose($input);
            $events->removeListener(\OCP\Files\Events\Node\BeforeNodeWrittenEvent::class, $reader);
            if (is_resource($process)) {
                fclose($pipes[0]); fclose($pipes[1]);
                $err = stream_get_contents($pipes[2]); fclose($pipes[2]);
                if (proc_close($process) !== 0) throw new RuntimeException('Reader failed: ' . $err);
            }
            Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll();
        }
        $recovery = $app->getContainer()->get(\OCP\Files\IAppData::class)->getFolder('recovery');
        $created = array_values(array_filter($recovery->getDirectoryListing(), static fn($item) => str_starts_with($item->getName(), $file->getId() . '-')));
        if (count($created) !== 0 || hash('sha256', $file->getContent()) !== $before) throw new RuntimeException('쓰기 전 실패 복구본 누적 또는 원본 변경');
        $bytes = array_sum(array_map(static fn($item) => $item->getSize(), $created));
        echo json_encode(['attempt' => $i + 1, 'retained_backups' => count($created), 'retained_bytes' => $bytes, 'source_bytes' => $file->getSize(), 'source_unchanged' => hash('sha256', $file->getContent()) === $before], JSON_THROW_ON_ERROR) . "\n";
    }
} finally {
    Server::get(\OCP\Lock\ILockingProvider::class)->releaseAll();
    foreach ($created as $item) $item->delete();
    $file->delete();
    echo "Audit source and backups cleaned\n";
}
