<?php
declare(strict_types=1);

use Ediary\Config;
use Ediary\Controllers\AuthController;
use Ediary\Controllers\EntryController;
use Ediary\Controllers\ExportController;
use Ediary\Controllers\ImageController;
use Ediary\Controllers\ItemTypeController;
use Ediary\Controllers\RegistrationController;
use Ediary\Controllers\TimelineController;
use Ediary\Controllers\UserController;
use Ediary\HttpException;
use Ediary\Request;
use Ediary\Response;
use Ediary\Router;
use Ediary\Schema;

require __DIR__ . '/src/bootstrap.php';

// Optional CORS (only needed when the frontend runs on another origin without a proxy).
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && in_array($origin, (array) Config::get('cors_origins', []), true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Auth-Token, X-HTTP-Method-Override');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Vary: Origin');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    Response::noContent();
}

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');

$router = new Router();

$router
    ->get('/health', function () {
        $installed = Config::isConfigured() && Schema::isInstalled();
        Response::json([
            'status'    => 'ok',
            'version'   => EDIARY_VERSION,
            'installed' => $installed,
            'env'       => Config::get('env', 'production'),
            'registration' => $installed && Config::registrationEnabled(),
        ]);
    }, 'public')

    // Auth & profile
    ->post('/auth/login', [AuthController::class, 'login'], 'public')
    ->post('/auth/register', [RegistrationController::class, 'register'], 'public')
    ->post('/auth/verify', [RegistrationController::class, 'verify'], 'public')
    ->post('/auth/resend-verification', [RegistrationController::class, 'resend'], 'public')
    ->post('/auth/logout', [AuthController::class, 'logout'])
    ->get('/auth/me', [AuthController::class, 'me'])
    ->put('/auth/me', [AuthController::class, 'updateMe'])

    // Item types (readable by everyone, managed by admins)
    ->get('/item-types', [ItemTypeController::class, 'index'])
    ->post('/item-types', [ItemTypeController::class, 'store'], 'admin')
    ->put('/item-types/order', [ItemTypeController::class, 'reorder'], 'admin')
    ->put('/item-types/{id}', [ItemTypeController::class, 'update'], 'admin')
    ->delete('/item-types/{id}', [ItemTypeController::class, 'destroy'], 'admin')

    // Diary entries
    ->get('/entries', [EntryController::class, 'index'])
    ->get('/entries/{date}', [EntryController::class, 'show'])
    ->put('/entries/{date}', [EntryController::class, 'save'])
    ->delete('/entries/{date}', [EntryController::class, 'destroy'])
    ->post('/entries/{date}/images', [ImageController::class, 'upload'])

    // Images
    ->get('/images/{id}', [ImageController::class, 'show'])
    ->put('/images/{id}', [ImageController::class, 'update'])
    ->delete('/images/{id}', [ImageController::class, 'destroy'])

    // Timeline & export
    ->get('/timeline', [TimelineController::class, 'show'])
    ->get('/export', [ExportController::class, 'export'])

    // Admin: users
    ->get('/users', [UserController::class, 'index'], 'admin')
    ->post('/users', [UserController::class, 'store'], 'admin')
    ->put('/users/{id}', [UserController::class, 'update'], 'admin')
    ->delete('/users/{id}', [UserController::class, 'destroy'], 'admin');

try {
    $request = Request::fromGlobals();
    if ($request->path !== '/health' && !Config::isConfigured()) {
        throw new HttpException(503, 'not_installed');
    }
    if ($request->path !== '/health') {
        Schema::upgradeIfNeeded();
    }
    $router->dispatch($request);
} catch (HttpException $e) {
    Response::json(['error' => $e->errorCode, 'message' => $e->getMessage()] + $e->details, $e->status);
} catch (\Throwable $e) {
    error_log('[ediary] ' . $e);
    Response::json([
        'error'   => 'server_error',
        'message' => Config::isDev() ? $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine() : 'Internal error',
    ], 500);
}
