<?php
declare(strict_types=1);

namespace Ediary;

/**
 * Configuration comes from api/config.php (written by the web installer)
 * or, when that file is absent, from environment variables (Docker dev setup).
 */
final class Config
{
    private static ?array $values = null;

    public static function path(): string
    {
        return EDIARY_ROOT . '/config.php';
    }

    public static function all(): array
    {
        if (self::$values !== null) {
            return self::$values;
        }

        if (is_file(self::path())) {
            $values = require self::path();
            self::$values = is_array($values) ? $values : [];
            return self::$values;
        }

        if (getenv('DB_HOST') !== false) {
            self::$values = [
                'env'      => getenv('APP_ENV') ?: 'dev',
                'db_host'  => getenv('DB_HOST'),
                'db_port'  => (int) (getenv('DB_PORT') ?: 3306),
                'db_name'  => getenv('DB_NAME') ?: 'ediary',
                'db_user'  => getenv('DB_USER') ?: 'ediary',
                'db_pass'  => getenv('DB_PASS') ?: '',
                'timezone' => getenv('APP_TIMEZONE') ?: 'Europe/Amsterdam',
                'cors_origins' => array_filter(explode(',', getenv('CORS_ORIGINS') ?: '')),
                'app_url'        => getenv('APP_URL') ?: '',
                'registration'   => getenv('REGISTRATION') !== '0',
                'mail_from'      => getenv('MAIL_FROM') ?: '',
                'mail_from_name' => getenv('MAIL_FROM_NAME') ?: 'ediary',
                'smtp_host'      => getenv('SMTP_HOST') ?: '',
                'smtp_port'      => (int) (getenv('SMTP_PORT') ?: 587),
                'smtp_secure'    => getenv('SMTP_SECURE') !== false ? getenv('SMTP_SECURE') : 'tls',
                'smtp_user'      => getenv('SMTP_USER') ?: '',
                'smtp_pass'      => getenv('SMTP_PASS') ?: '',
            ];
            return self::$values;
        }

        self::$values = [];
        return self::$values;
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        return self::all()[$key] ?? $default;
    }

    public static function isConfigured(): bool
    {
        return self::get('db_host') !== null;
    }

    public static function isDev(): bool
    {
        return self::get('env', 'production') === 'dev';
    }

    public static function storagePath(string $sub = ''): string
    {
        $base = self::get('storage_path') ?: EDIARY_ROOT . '/storage';
        return rtrim($base, '/') . ($sub !== '' ? '/' . ltrim($sub, '/') : '');
    }

    /** Public address of the app (no trailing slash), used for links in emails. Empty when not configured. */
    public static function appUrl(): string
    {
        return rtrim((string) self::get('app_url', ''), '/');
    }

    /** Self-registration needs an app URL to build confirmation links, and can be switched off in config.php. */
    public static function registrationEnabled(): bool
    {
        return self::get('registration', true) !== false && self::appUrl() !== '';
    }

    /** Used by the installer once it has written config.php. */
    public static function reset(): void
    {
        self::$values = null;
    }
}
