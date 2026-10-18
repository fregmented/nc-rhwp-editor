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
use OCP\IUserSession;

final class EditorController extends Controller {
    public function __construct(IRequest $request, private IURLGenerator $urls, private IUserSession $session) {
        parent::__construct('nc-rhwp-editor', $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function index(int $fileId): TemplateResponse {
        $response = new TemplateResponse('nc-rhwp-editor', 'editor', [
            'fileId' => $fileId,
            'draftUser' => $this->session->getUser()?->getUID() ?? '',
            'studioUrl' => $this->urls->linkToRoute('nc-rhwp-editor.studio.index'),
            'hostScript' => $this->asset('js/editor.js'),
            'hostStyle' => $this->asset('css/editor.css'),
            'menuStyle' => $this->asset('css/editor-menu.css'),
        ], TemplateResponse::RENDER_AS_BASE);
        $policy = new ContentSecurityPolicy();
        $policy->addAllowedFrameDomain("'self'");
        $response->setContentSecurityPolicy($policy);
        $response->addHeader('Cache-Control', 'no-store');
        $response->addHeader('X-Content-Type-Options', 'nosniff');
        return $response;
    }

    private function asset(string $path): string {
        // 앱 버전이 같은 개발/후보 빌드에서도 이전 UI 번들이 섞이지 않게 한다.
        $hash = hash_file('sha256', __DIR__ . '/../../' . $path);
        if ($hash === false) {
            throw new \RuntimeException('편집기 자산을 확인할 수 없습니다.');
        }
        return $this->urls->linkTo('nc-rhwp-editor', $path) . '?v=' . $hash;
    }
}
