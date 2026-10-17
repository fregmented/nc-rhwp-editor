<?php
require_once '/var/www/html/lib/composer/autoload.php';
require_once '/var/www/html/3rdparty/autoload.php';
spl_autoload_register(static function (string $class): void {
    $filesPrefix = 'OCA\\Files\\';
    if (str_starts_with($class, $filesPrefix)) {
        require '/var/www/html/apps/files/lib/' . str_replace('\\', '/', substr($class, strlen($filesPrefix))) . '.php';
        return;
    }
    $prefix = 'OCA\\Rhwp\\';
    if (str_starts_with($class, $prefix)) {
        require '/var/www/html/custom_apps/nc-rhwp-editor/lib/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
    }
});
