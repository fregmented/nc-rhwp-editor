<?php
declare(strict_types=1);
namespace OCA\Rhwp\Service;

/** NC 35의 legacy hook이 typed 이벤트 예외를 삼켜도 검증 누락 쓰기는 중단한다. */
final class WriteGuard {
    private static bool $installed = false;
    private static array $checks = [];

    public static function install(array $paths, callable $check): \Closure {
        if (!self::$installed) {
            \OCP\Util::connectHook('OC_Filesystem', 'write', self::class, 'beforeWrite');
            self::$installed = true;
        }
        $key = bin2hex(random_bytes(16));
        self::$checks[$key] = [$paths, $check];
        return static function () use ($key): void { unset(self::$checks[$key]); };
    }

    public static function beforeWrite(array $params): void {
        foreach (self::$checks as [$paths, $check]) {
            if (in_array($params['path'] ?? null, $paths, true)) { $check(); }
        }
    }
}
