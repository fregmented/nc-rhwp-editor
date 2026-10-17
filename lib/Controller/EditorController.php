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
use OCP\Util;

final class EditorController extends Controller {
    public function __construct(IRequest $request, private IURLGenerator $urls) {
        parent::__construct('nc-rhwp-editor', $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function index(int $fileId): TemplateResponse {
        Util::addStyle('nc-rhwp-editor', 'editor');
        $response = new TemplateResponse('nc-rhwp-editor', 'editor', [
            'fileId' => $fileId,
            'studioUrl' => $this->urls->linkToRoute('nc-rhwp-editor.studio.index'),
            'hostScript' => $this->urls->linkTo('nc-rhwp-editor', 'js/editor.js'),
        ], TemplateResponse::RENDER_AS_BASE);
        $policy = new ContentSecurityPolicy();
        $policy->addAllowedFrameDomain("'self'");
        $response->setContentSecurityPolicy($policy);
        $response->addHeader('Cache-Control', 'no-store');
        $response->addHeader('X-Content-Type-Options', 'nosniff');
        return $response;
    }
}
