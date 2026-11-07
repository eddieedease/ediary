<?php
declare(strict_types=1);

namespace Ediary;

final class Validate
{
    public static function date(string $value): string
    {
        $d = \DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        if (!$d || $d->format('Y-m-d') !== $value) {
            throw HttpException::badRequest('invalid_date');
        }
        return $value;
    }

    public static function username(string $value): ?string
    {
        if (!preg_match('/^[a-zA-Z0-9._-]{3,50}$/', $value)) {
            return 'validation.username';
        }
        return null;
    }

    public static function password(string $value): ?string
    {
        return mb_strlen($value) < 6 ? 'validation.password_length' : null;
    }

    public static function locale(string $value): string
    {
        return in_array($value, ['nl', 'en'], true) ? $value : 'nl';
    }

    public static function color(string $value): ?string
    {
        return preg_match('/^#[0-9a-fA-F]{6}$/', $value) ? strtolower($value) : null;
    }

    public static function slug(string $value): string
    {
        $slug = strtolower(trim($value));
        $slug = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $slug) ?: $slug;
        $slug = preg_replace('/[^a-z0-9]+/', '_', $slug);
        return trim($slug, '_') ?: 'item';
    }
}
