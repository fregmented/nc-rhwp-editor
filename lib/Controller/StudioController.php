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
        parent::__construct('nc-rhwp-editor', $request);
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

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function printSurface(): TemplateResponse {
        return $this->shell('print');
    }

    private function shell(string $template): TemplateResponse {
        $response = new TemplateResponse('nc-rhwp-editor', $template, [
            'assetBase' => $this->urls->linkTo('nc-rhwp-editor', 'js/studio/'),
            'hostScript' => $this->urls->linkTo('nc-rhwp-editor', 'js/poc.js'),
            'hostStyle' => $this->urls->linkTo('nc-rhwp-editor', 'css/poc.css'),
            'studioUrl' => $this->urls->linkToRoute('nc-rhwp-editor.studio.index'),
            'printUrl' => $this->urls->linkToRoute('nc-rhwp-editor.studio.printSurface'),
        ], TemplateResponse::RENDER_AS_BLANK);
        $policy = new ContentSecurityPolicy();
        if ($template === 'studio' || $template === 'print') {
            // 사용자가 선택한 메모리 글꼴을 Studio와 인쇄 문서에서 사용한다.
            $policy->addAllowedFontDomain('blob:');
        }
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
