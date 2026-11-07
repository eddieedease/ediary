<?php
declare(strict_types=1);

/**
 * Shared bootstrap for the API, the installer and CLI scripts.
 * No Composer needed: keeps deployment to shared hosting a simple file upload.
 */

if (PHP_VERSION_ID < 80100) {
    http_response_code(500);
    exit('ediary requires PHP 8.1 or newer.');
}

define('EDIARY_ROOT', dirname(__DIR__));
define('EDIARY_VERSION', '0.1.0');

spl_autoload_register(static function (string $class): void {
    $prefix = 'Ediary\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $path = __DIR__ . '/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
    if (is_file($path)) {
        require $path;
    }
});

date_default_timezone_set(Ediary\Config::get('timezone', 'Europe/Amsterdam'));
