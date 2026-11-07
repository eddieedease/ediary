<?php
// Router for PHP's built-in server, an alternative to Docker:
//   php -S localhost:8080 scripts/php-dev-router.php
// (run from the project root, with DB_HOST/DB_USER/... and APP_ENV=dev exported)
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$root = dirname(__DIR__);

if (preg_match('#^/api/install(/|$)#', $path)) {
    $_SERVER['SCRIPT_NAME'] = '/api/install/index.php';
    chdir($root . '/api/install');
    require $root . '/api/install/index.php';
    return true;
}
if (str_starts_with($path, '/api')) {
    $_SERVER['SCRIPT_NAME'] = '/api/index.php';
    require $root . '/api/index.php';
    return true;
}
http_response_code(404);
echo 'Run the Angular dev server for the frontend (cd web && npm start).';
