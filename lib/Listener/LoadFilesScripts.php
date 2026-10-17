<?php
declare(strict_types=1);

namespace OCA\Rhwp\Listener;

use OCA\Files\Event\LoadAdditionalScriptsEvent;
use OCP\EventDispatcher\Event;
use OCP\EventDispatcher\IEventListener;
use OCP\Util;

/** @template-implements IEventListener<LoadAdditionalScriptsEvent> */
final class LoadFilesScripts implements IEventListener {
    public function handle(Event $event): void {
        // 프레임워크 외 호출도 보호한다. generic PHPDoc은 런타임 검사를 대체하지 않는다.
        // @phpstan-ignore instanceof.alwaysTrue
        if ($event instanceof LoadAdditionalScriptsEvent) {
            Util::addInitScript('nc-rhwp-editor', 'files');
        }
    }
}
