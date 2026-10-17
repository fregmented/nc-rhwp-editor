<?php

declare(strict_types=1);

namespace OCA\Rhwp\AppInfo;

use OCA\Files\Event\LoadAdditionalScriptsEvent;
use OCA\Rhwp\Listener\LoadFilesScripts;
use OCP\AppFramework\App;
use OCP\AppFramework\Bootstrap\IBootContext;
use OCP\AppFramework\Bootstrap\IBootstrap;
use OCP\AppFramework\Bootstrap\IRegistrationContext;

final class Application extends App implements IBootstrap {
    public const APP_ID = 'nc-rhwp-editor';

    public function __construct(array $urlParams = []) {
        parent::__construct(self::APP_ID, $urlParams);
    }

    public function register(IRegistrationContext $context): void {
        $context->registerEventListener(LoadAdditionalScriptsEvent::class, LoadFilesScripts::class);
    }

    public function boot(IBootContext $context): void {
    }
}
