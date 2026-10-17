<?php
declare(strict_types=1);

namespace OCA\Rhwp\Service;

// NC 35의 파일 pre-write hook은 HintException만 쓰기 중단 예외로 전달한다.
final class ApiException extends \OCP\HintException {
    public function __construct(public readonly int $status, public readonly string $errorCode, string $message) {
        parent::__construct($message);
    }
}
