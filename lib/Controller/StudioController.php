<?php

declare(strict_types=1);

namespace OCA\Rhwp\Controller;

use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IRequest;
use OCP\IURLGenerator;

final class StudioController extends Controller {
    public function __construct(IRequest $request, private IURLGenerator $urls) {
        parent::__construct('rhwp', $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function index(): TemplateResponse {
        return $this->shell('studio');
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function poc(): TemplateResponse {
        return $this->shell('poc');
    }

    private function shell(string $template): TemplateResponse {
        $response = new TemplateResponse('rhwp', $template, [
            'assetBase' => $this->urls->linkTo('rhwp', 'js/studio/'),
            'hostScript' => $this->urls->linkTo('rhwp', 'js/poc.js'),
            'hostStyle' => $this->urls->linkTo('rhwp', 'css/poc.css'),
            'studioUrl' => $this->urls->linkToRoute('rhwp.studio.index'),
        ], TemplateResponse::RENDER_AS_BLANK);
        $policy = new ContentSecurityPolicy();
        if ($template === 'studio') {
            $policy->allowEvalWasm();
        } else {
            $policy->addAllowedFrameDomain("'self'");
        }
        $response->setContentSecurityPolicy($policy);
        $response->addHeader('Cache-Control', 'no-store');
        $response->addHeader('X-Content-Type-Options', 'nosniff');
        return $response;
    }
}
