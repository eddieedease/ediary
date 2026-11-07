<?php
declare(strict_types=1);

namespace Ediary;

/**
 * Errors carry a stable machine-readable `code` (e.g. "auth.invalid_credentials")
 * so the Angular app can show a translated message in Dutch or English.
 */
final class HttpException extends \RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message = '',
        public readonly array $details = [],
    ) {
        parent::__construct($message !== '' ? $message : $errorCode);
    }

    public static function badRequest(string $code, string $message = '', array $details = []): self
    {
        return new self(400, $code, $message, $details);
    }

    public static function unauthorized(string $code = 'auth.required'): self
    {
        return new self(401, $code);
    }

    public static function forbidden(string $code = 'auth.forbidden'): self
    {
        return new self(403, $code);
    }

    public static function notFound(string $code = 'not_found'): self
    {
        return new self(404, $code);
    }

    public static function validation(array $fields): self
    {
        return new self(422, 'validation', 'Validation failed', ['fields' => $fields]);
    }
}
