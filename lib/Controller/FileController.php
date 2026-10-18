<?php
declare(strict_types=1);

namespace OCA\Rhwp\Controller;

use OCA\Rhwp\Service\ApiException;
use OCA\Rhwp\Service\DocumentService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Http\StreamResponse;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\NotEnoughSpaceException;
use OCP\Lock\LockedException;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

final class FileController extends Controller {
    public function __construct(IRequest $request, private DocumentService $documents, private LoggerInterface $logger) {
        parent::__construct('nc-rhwp-editor', $request);
    }

    #[NoAdminRequired]
    public function meta(int $fileId): Response {
        return $this->respond(fn() => $this->json($this->documents->read($fileId, false)));
    }

    #[NoAdminRequired]
    public function content(int $fileId): Response {
        return $this->respond(function () use ($fileId): Response {
            [$meta, $stream] = $this->documents->read($fileId, true);
            return new StreamResponse($stream, 200, ['Content-Type' => 'application/octet-stream',
                'Content-Disposition' => "attachment; filename=\"document.{$meta['format']}\"; filename*=UTF-8''" . rawurlencode($meta['name']),
                'Content-Length' => (string)fstat($stream)['size'], 'ETag' => $meta['etag']]);
        });
    }

    #[NoAdminRequired]
    public function update(int $fileId): Response {
        return $this->respond(function () use ($fileId): Response {
            if (strtolower(trim(explode(';', $this->request->getHeader('Content-Type'))[0])) !== 'application/octet-stream') {
                throw new ApiException(415, 'unsupported_content_type', 'application/octet-stream 형식이 필요합니다.');
            }
            $length = $this->request->getHeader('Content-Length');
            if ($length !== '' && (!ctype_digit($length) || (float)$length > $this->documents->limit())) {
                throw new ApiException(413, 'document_too_large', '서버 문서 크기 제한을 초과했습니다.');
            }
            // NC 35 Request::__get('put')가 raw body 스트림을 제공한다. IRequest 선언에는 없다.
            // @phpstan-ignore property.notFound
            $input = $this->request->put;
            try { return $this->json($this->documents->write($fileId, $this->request->getHeader('If-Match'), $input)); }
            finally { if (is_resource($input)) { fclose($input); } }
        });
    }

    #[NoAdminRequired]
    public function copy(int $fileId, string $name, ?int $folderId = null, ?int $overwriteId = null): Response {
        return $this->respond(function () use ($fileId, $name, $folderId, $overwriteId): Response {
            if (strtolower(trim(explode(';', $this->request->getHeader('Content-Type'))[0])) !== 'application/octet-stream') {
                throw new ApiException(415, 'unsupported_content_type', 'application/octet-stream 형식이 필요합니다.');
            }
            $length = $this->request->getHeader('Content-Length');
            if ($length !== '' && (!ctype_digit($length) || (float)$length > $this->documents->limit())) {
                throw new ApiException(413, 'document_too_large', '서버 문서 크기 제한을 초과했습니다.');
            }
            // NC 35 Request::__get('put')의 공개 프레임워크 본문 경로.
            // @phpstan-ignore property.notFound
            $input = $this->request->put;
            try { return $this->json($this->documents->saveAs($fileId, $name, $this->request->getHeader('If-None-Match'), $input, $folderId,
                $this->request->getHeader('If-Match') ?: null, $overwriteId), $this->request->getHeader('If-Match') === '' ? 201 : 200); }
            finally { if (is_resource($input)) { fclose($input); } }
        });
    }

    #[NoAdminRequired]
    public function browse(int $fileId, ?int $folderId = null, string $search = '', int $offset = 0): Response {
        return $this->respond(fn() => new JSONResponse($this->documents->browse($fileId, $folderId, $search, $offset)));
    }

    #[NoAdminRequired]
    public function target(int $fileId, string $name, ?int $folderId = null): Response {
        return $this->respond(fn() => new JSONResponse($this->documents->target($fileId, $name, $folderId)));
    }

    /** @param 200|201 $status */
    private function json(array $meta, int $status = 200): JSONResponse {
        return new JSONResponse($meta, $status, ['ETag' => $meta['etag']]);
    }

    private function respond(callable $action): Response {
        try { $response = $action(); }
        catch (ApiException $e) { $response = new JSONResponse(['code' => $e->errorCode, 'message' => $e->getMessage()], $e->status); }
        catch (NotFoundException) { $response = new JSONResponse(['code' => 'file_not_found', 'message' => '접근 가능한 파일을 찾을 수 없습니다.'], 404); }
        catch (NotPermittedException) { $response = new JSONResponse(['code' => 'access_denied', 'message' => '파일 작업 권한이 없습니다.'], 403); }
        catch (LockedException) { $response = new JSONResponse(['code' => 'file_locked', 'message' => '다른 작업이 진행 중입니다. 잠시 후 다시 시도해 주세요.'], 423); }
        catch (NotEnoughSpaceException) { $response = new JSONResponse(['code' => 'insufficient_storage', 'message' => '저장 공간이 부족합니다.'], 507); }
        catch (\Throwable $e) {
            $this->logger->error('RHWP 파일 API 오류 {type}', ['app' => 'nc-rhwp-editor', 'type' => get_class($e)]);
            $response = new JSONResponse(['code' => 'internal_error', 'message' => '파일 작업에 실패했습니다.'], 500);
        }
        $response->addHeader('Cache-Control', 'no-store');
        $response->addHeader('X-Content-Type-Options', 'nosniff');
        return $response;
    }
}
