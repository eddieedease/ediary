<?php
declare(strict_types=1);

/**
 * ediary web installer.
 * 1. checks server requirements  2. tests the database  3. creates tables + admin  4. writes config.php
 * Locks itself once an admin exists. Delete this folder after installing for extra safety.
 */

use Ediary\Config;
use Ediary\Database;
use Ediary\Schema;

require dirname(__DIR__) . '/src/bootstrap.php';

session_start();

$lang = in_array($_GET['lang'] ?? $_SESSION['lang'] ?? 'nl', ['nl', 'en'], true) ? ($_GET['lang'] ?? $_SESSION['lang'] ?? 'nl') : 'nl';
$_SESSION['lang'] = $lang;

$T = [
    'nl' => [
        'title' => 'ediary installeren', 'intro' => 'Een paar stappen en je dagboek staat klaar.',
        'req' => 'Systeemvereisten', 'db' => 'Database', 'admin' => 'Beheerder', 'done' => 'Klaar',
        'php' => 'PHP 8.1 of nieuwer', 'pdo' => 'PDO MySQL-extensie', 'gd' => 'GD-extensie (afbeeldingen)',
        'fileinfo' => 'Fileinfo-extensie', 'mbstring' => 'mbstring-extensie', 'writable_cfg' => 'api/ map schrijfbaar (config.php)',
        'writable_storage' => 'api/storage/uploads schrijfbaar',
        'host' => 'Host', 'port' => 'Poort', 'name' => 'Databasenaam', 'user' => 'Gebruiker', 'pass' => 'Wachtwoord',
        'username' => 'Gebruikersnaam', 'display' => 'Weergavenaam', 'email' => 'E-mail (optioneel)', 'password' => 'Wachtwoord (min. 6 tekens)',
        'password2' => 'Herhaal wachtwoord', 'next' => 'Volgende', 'install' => 'Installeren', 'retry' => 'Opnieuw controleren',
        'fix' => 'Los de rode punten op en controleer opnieuw.', 'db_ok' => 'Verbinding gelukt.',
        'db_fail' => 'Verbinding mislukt:', 'mismatch' => 'De wachtwoorden komen niet overeen.',
        'bad_username' => 'Gebruikersnaam: 3-50 tekens, letters, cijfers, punt, streepje.', 'short' => 'Wachtwoord is te kort.',
        'success' => 'ediary is geïnstalleerd!', 'open' => 'Open ediary',
        'delete_hint' => 'Tip: verwijder voor de zekerheid de map api/install/ van je server.',
        'locked' => 'ediary is al geïnstalleerd. Het installatieprogramma is vergrendeld.',
        'cfg_manual' => 'config.php kon niet worden geschreven. Maak het bestand api/config.php aan met deze inhoud:',
        'default_lang' => 'Standaardtaal',
        'site' => 'Website & e-mail', 'app_url' => 'Adres van je site', 'bad_url' => 'Vul een geldig adres in, bijv. https://dagboek.example.nl',
        'mail_hint' => 'Nodig voor bevestigingsmails bij registratie. Laat SMTP-server leeg om PHP mail() te gebruiken (komt vaker in spam).',
        'mail_from' => 'Afzenderadres', 'smtp_host' => 'SMTP-server', 'smtp_port' => 'Poort', 'smtp_secure' => 'Beveiliging',
        'smtp_user' => 'SMTP-gebruiker', 'smtp_pass' => 'SMTP-wachtwoord', 'registration' => 'Iedereen mag zich registreren (met e-mailbevestiging)',
        'bad_from' => 'Ongeldig afzenderadres.',
    ],
    'en' => [
        'title' => 'Install ediary', 'intro' => 'A few steps and your diary is ready.',
        'req' => 'Requirements', 'db' => 'Database', 'admin' => 'Administrator', 'done' => 'Done',
        'php' => 'PHP 8.1 or newer', 'pdo' => 'PDO MySQL extension', 'gd' => 'GD extension (images)',
        'fileinfo' => 'Fileinfo extension', 'mbstring' => 'mbstring extension', 'writable_cfg' => 'api/ folder writable (config.php)',
        'writable_storage' => 'api/storage/uploads writable',
        'host' => 'Host', 'port' => 'Port', 'name' => 'Database name', 'user' => 'User', 'pass' => 'Password',
        'username' => 'Username', 'display' => 'Display name', 'email' => 'Email (optional)', 'password' => 'Password (min. 6 characters)',
        'password2' => 'Repeat password', 'next' => 'Next', 'install' => 'Install', 'retry' => 'Check again',
        'fix' => 'Fix the red items and check again.', 'db_ok' => 'Connection successful.',
        'db_fail' => 'Connection failed:', 'mismatch' => 'Passwords do not match.',
        'bad_username' => 'Username: 3-50 characters, letters, digits, dot, dash.', 'short' => 'Password is too short.',
        'success' => 'ediary is installed!', 'open' => 'Open ediary',
        'delete_hint' => 'Tip: delete the api/install/ folder from your server to be safe.',
        'locked' => 'ediary is already installed. The installer is locked.',
        'cfg_manual' => 'config.php could not be written. Create api/config.php with this content:',
        'default_lang' => 'Default language',
        'site' => 'Website & email', 'app_url' => 'Address of your site', 'bad_url' => 'Enter a valid address, e.g. https://diary.example.com',
        'mail_hint' => 'Needed for confirmation emails when people register. Leave SMTP server empty to use PHP mail() (lands in spam more often).',
        'mail_from' => 'Sender address', 'smtp_host' => 'SMTP server', 'smtp_port' => 'Port', 'smtp_secure' => 'Security',
        'smtp_user' => 'SMTP user', 'smtp_pass' => 'SMTP password', 'registration' => 'Anyone may register (with email confirmation)',
        'bad_from' => 'Invalid sender address.',
    ],
][$lang];

$h = static fn (?string $s): string => htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8');

// Locked if already configured and an admin exists.
if (Config::isConfigured()) {
    try {
        Database::connect();
        if (Schema::isInstalled() && !isset($_SESSION['just_installed'])) {
            render($T, $lang, $h, 0, '<p class="ok">' . $h($T['locked']) . '</p><p><a class="btn" href="../../">' . $h($T['open']) . '</a></p>');
        }
    } catch (\Throwable) {
        // fall through to installer, config may be wrong
    }
}

$checks = [
    'php'              => PHP_VERSION_ID >= 80100,
    'pdo'              => extension_loaded('pdo_mysql'),
    'gd'               => extension_loaded('gd'),
    'fileinfo'         => extension_loaded('fileinfo'),
    'mbstring'         => extension_loaded('mbstring'),
    'writable_cfg'     => is_writable(EDIARY_ROOT) || is_writable(Config::path()),
    'writable_storage' => (is_dir(EDIARY_ROOT . '/storage/uploads') || @mkdir(EDIARY_ROOT . '/storage/uploads', 0775, true)) && is_writable(EDIARY_ROOT . '/storage/uploads'),
];
// config.php not writable is a soft requirement: we show its contents to paste manually.
$hardOk = !in_array(false, array_diff_key($checks, ['writable_cfg' => 1]), true);

// Best guess of the public address: this installer lives at <site>/api/install/.
$https = ($_SERVER['HTTPS'] ?? '') !== '' && ($_SERVER['HTTPS'] ?? '') !== 'off' || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
$detectedUrl = ($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost')
    . rtrim(preg_replace('#/api/install(/.*)?$#', '', dirname($_SERVER['SCRIPT_NAME'] ?? '/api/install/index.php')), '/');

$step = (int) ($_POST['step'] ?? $_GET['step'] ?? 1);
$error = '';
$db = $_SESSION['db'] ?? ['db_host' => 'localhost', 'db_port' => 3306, 'db_name' => 'ediary', 'db_user' => '', 'db_pass' => ''];

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals($_SESSION['csrf'] ?? '', $_POST['csrf'] ?? '')) {
        $step = 1;
    } elseif ($step === 2) {
        $db = [
            'db_host' => trim($_POST['db_host'] ?? 'localhost'),
            'db_port' => (int) ($_POST['db_port'] ?? 3306),
            'db_name' => trim($_POST['db_name'] ?? ''),
            'db_user' => trim($_POST['db_user'] ?? ''),
            'db_pass' => (string) ($_POST['db_pass'] ?? ''),
        ];
        $_SESSION['db'] = $db;
        try {
            Database::connect($db);
            $step = 3;
        } catch (\Throwable $e) {
            $error = $T['db_fail'] . ' ' . $e->getMessage();
        }
    } elseif ($step === 3) {
        $username = trim($_POST['username'] ?? '');
        $password = (string) ($_POST['password'] ?? '');
        $defaultLang = ($_POST['default_lang'] ?? 'nl') === 'en' ? 'en' : 'nl';
        $appUrl = rtrim(trim($_POST['app_url'] ?? ''), '/');
        $mailFrom = trim($_POST['mail_from'] ?? '');
        $secure = in_array($_POST['smtp_secure'] ?? 'tls', ['tls', 'ssl', ''], true) ? ($_POST['smtp_secure'] ?? 'tls') : 'tls';
        if (!preg_match('#^https?://[^\s/]+(/[^\s]*)?$#', $appUrl)) {
            $error = $T['bad_url'];
        } elseif ($mailFrom !== '' && !filter_var($mailFrom, FILTER_VALIDATE_EMAIL)) {
            $error = $T['bad_from'];
        } elseif (!preg_match('/^[a-zA-Z0-9._-]{3,50}$/', $username)) {
            $error = $T['bad_username'];
        } elseif (mb_strlen($password) < 6) {
            $error = $T['short'];
        } elseif ($password !== ($_POST['password2'] ?? '')) {
            $error = $T['mismatch'];
        } else {
            try {
                Database::connect($db);
                Schema::install();
                if (!Database::value('SELECT id FROM users WHERE username = ?', [$username])) {
                    Schema::createUser($username, $password, 'admin', trim($_POST['display_name'] ?? ''), $defaultLang, trim($_POST['email'] ?? '') ?: null);
                }
                Schema::setSetting('installed_at', date('c'));
                Schema::setSetting('default_locale', $defaultLang);

                $config = "<?php\n// Generated by the ediary installer on " . date('Y-m-d H:i') . "\nreturn " . var_export([
                    'env'          => 'production',
                    'db_host'      => $db['db_host'],
                    'db_port'      => $db['db_port'],
                    'db_name'      => $db['db_name'],
                    'db_user'      => $db['db_user'],
                    'db_pass'      => $db['db_pass'],
                    'timezone'     => date_default_timezone_get(),
                    'cors_origins' => [],
                    'app_url'        => $appUrl,
                    'registration'   => !empty($_POST['registration']),
                    'mail_from'      => $mailFrom,
                    'mail_from_name' => 'ediary',
                    'smtp_host'      => trim($_POST['smtp_host'] ?? ''),
                    'smtp_port'      => (int) ($_POST['smtp_port'] ?? 587) ?: 587,
                    'smtp_secure'    => $secure,
                    'smtp_user'      => trim($_POST['smtp_user'] ?? ''),
                    'smtp_pass'      => (string) ($_POST['smtp_pass'] ?? ''),
                ], true) . ";\n";
                $_SESSION['config_written'] = @file_put_contents(Config::path(), $config) !== false;
                $_SESSION['config_content'] = $config;
                $_SESSION['just_installed'] = true;
                unset($_SESSION['db']);
                $step = 4;
            } catch (\Throwable $e) {
                $error = $e->getMessage();
            }
        }
    }
}

$_SESSION['csrf'] ??= bin2hex(random_bytes(16));
$csrf = '<input type="hidden" name="csrf" value="' . $h($_SESSION['csrf']) . '">';

ob_start();
if ($step === 1) {
    echo '<ul class="checks">';
    foreach ($checks as $key => $ok) {
        echo '<li class="' . ($ok ? 'ok' : ($key === 'writable_cfg' ? 'warn' : 'bad')) . '">' . ($ok ? '✓' : '✕') . ' ' . $h($T[$key]) . '</li>';
    }
    echo '</ul>';
    if ($hardOk) {
        echo '<form method="post">' . $csrf . '<input type="hidden" name="step" value="1"><a class="btn" href="?step=2">' . $h($T['next']) . ' →</a></form>';
    } else {
        echo '<p class="err">' . $h($T['fix']) . '</p><a class="btn ghost" href="?step=1">' . $h($T['retry']) . '</a>';
    }
} elseif ($step === 2) {
    echo '<form method="post">' . $csrf . '<input type="hidden" name="step" value="2">';
    echo '<div class="row"><label>' . $h($T['host']) . '<input name="db_host" required value="' . $h($db['db_host']) . '"></label>';
    echo '<label class="small">' . $h($T['port']) . '<input name="db_port" type="number" value="' . $h((string) $db['db_port']) . '"></label></div>';
    echo '<label>' . $h($T['name']) . '<input name="db_name" required value="' . $h($db['db_name']) . '"></label>';
    echo '<label>' . $h($T['user']) . '<input name="db_user" required value="' . $h($db['db_user']) . '" autocomplete="off"></label>';
    echo '<label>' . $h($T['pass']) . '<input name="db_pass" type="password" value="" autocomplete="new-password"></label>';
    echo '<button class="btn">' . $h($T['next']) . ' →</button></form>';
} elseif ($step === 3) {
    echo '<p class="ok">' . $h($T['db_ok']) . '</p>';
    echo '<form method="post">' . $csrf . '<input type="hidden" name="step" value="3">';
    echo '<label>' . $h($T['username']) . '<input name="username" required value="' . $h($_POST['username'] ?? 'admin') . '"></label>';
    echo '<label>' . $h($T['display']) . '<input name="display_name" value="' . $h($_POST['display_name'] ?? '') . '"></label>';
    echo '<label>' . $h($T['email']) . '<input name="email" type="email" value="' . $h($_POST['email'] ?? '') . '"></label>';
    echo '<div class="row"><label>' . $h($T['password']) . '<input name="password" type="password" required minlength="6" autocomplete="new-password"></label>';
    echo '<label>' . $h($T['password2']) . '<input name="password2" type="password" required minlength="6" autocomplete="new-password"></label></div>';
    echo '<label>' . $h($T['default_lang']) . '<select name="default_lang"><option value="nl">Nederlands</option><option value="en"' . ($lang === 'en' ? ' selected' : '') . '>English</option></select></label>';
    $sec = $_POST['smtp_secure'] ?? 'tls';
    echo '<h2>' . $h($T['site']) . '</h2>';
    echo '<label>' . $h($T['app_url']) . '<input name="app_url" type="url" required value="' . $h($_POST['app_url'] ?? $detectedUrl) . '"></label>';
    echo '<p class="muted">' . $h($T['mail_hint']) . '</p>';
    echo '<label>' . $h($T['mail_from']) . '<input name="mail_from" type="email" placeholder="noreply@' . $h(preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? 'example.com')) . '" value="' . $h($_POST['mail_from'] ?? '') . '"></label>';
    echo '<div class="row"><label>' . $h($T['smtp_host']) . '<input name="smtp_host" value="' . $h($_POST['smtp_host'] ?? '') . '" autocomplete="off"></label>';
    echo '<label class="small">' . $h($T['smtp_port']) . '<input name="smtp_port" type="number" value="' . $h((string) ($_POST['smtp_port'] ?? 587)) . '"></label></div>';
    echo '<label>' . $h($T['smtp_secure']) . '<select name="smtp_secure">'
        . '<option value="tls"' . ($sec === 'tls' ? ' selected' : '') . '>STARTTLS (587)</option>'
        . '<option value="ssl"' . ($sec === 'ssl' ? ' selected' : '') . '>SSL/TLS (465)</option>'
        . '<option value=""' . ($sec === '' ? ' selected' : '') . '>—</option></select></label>';
    echo '<div class="row"><label>' . $h($T['smtp_user']) . '<input name="smtp_user" value="' . $h($_POST['smtp_user'] ?? '') . '" autocomplete="off"></label>';
    echo '<label>' . $h($T['smtp_pass']) . '<input name="smtp_pass" type="password" value="" autocomplete="new-password"></label></div>';
    $regChecked = $_SERVER['REQUEST_METHOD'] !== 'POST' || !empty($_POST['registration']);
    echo '<label class="check"><input type="checkbox" name="registration" value="1"' . ($regChecked ? ' checked' : '') . '> ' . $h($T['registration']) . '</label>';
    echo '<button class="btn">' . $h($T['install']) . '</button></form>';
} else {
    echo '<p class="ok big">🎉 ' . $h($T['success']) . '</p>';
    if (empty($_SESSION['config_written'])) {
        echo '<p class="err">' . $h($T['cfg_manual']) . '</p><pre>' . $h($_SESSION['config_content'] ?? '') . '</pre>';
    }
    echo '<p class="muted">' . $h($T['delete_hint']) . '</p><a class="btn" href="../../">' . $h($T['open']) . ' →</a>';
    unset($_SESSION['just_installed']);
}
render($T, $lang, $h, $step, (string) ob_get_clean(), $error);

function render(array $T, string $lang, callable $h, int $step, string $body, string $error = ''): never
{
    $steps = [1 => $T['req'], 2 => $T['db'], 3 => $T['admin'], 4 => $T['done']];
    ?><!doctype html>
<html lang="<?= $lang ?>">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title><?= $h($T['title']) ?></title>
<style>
  :root { --ink:#1c1917; --muted:#78716c; --line:#e7e5e4; --bg:#faf7f2; --accent:#4f46e5; --ok:#15803d; --bad:#b91c1c; --warn:#b45309; }
  * { box-sizing:border-box }
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:var(--bg); color:var(--ink);
         font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif; padding:24px }
  .card { width:100%; max-width:520px; background:#fff; border:1px solid var(--line); border-radius:20px; padding:36px; box-shadow:0 20px 50px -30px rgba(0,0,0,.25) }
  h1 { font-family: Georgia, "Iowan Old Style", serif; font-weight:600; font-size:30px; margin:0 0 4px; letter-spacing:-.01em }
  h1 span { color:var(--accent) }
  .intro { color:var(--muted); margin:0 0 24px }
  .steps { display:flex; gap:6px; margin:0 0 28px; padding:0; list-style:none; font-size:12px }
  .steps li { flex:1; padding-top:8px; border-top:3px solid var(--line); color:var(--muted) }
  .steps li.on { border-color:var(--accent); color:var(--ink); font-weight:600 }
  label { display:block; font-size:13px; font-weight:600; margin:0 0 14px; flex:1 }
  label.small { flex:0 0 110px }
  input, select { display:block; width:100%; margin-top:6px; padding:10px 12px; border:1px solid var(--line); border-radius:10px; font:inherit; background:#fff }
  input:focus, select:focus { outline:2px solid var(--accent); outline-offset:-1px; border-color:transparent }
  .row { display:flex; gap:12px }
  .btn { display:inline-block; border:0; background:var(--accent); color:#fff; padding:11px 20px; border-radius:10px; font:inherit; font-weight:600; cursor:pointer; text-decoration:none; margin-top:6px }
  .btn.ghost { background:transparent; color:var(--accent); border:1px solid var(--accent) }
  .checks { list-style:none; padding:0; margin:0 0 20px }
  .checks li { padding:6px 0; border-bottom:1px dashed var(--line) }
  .ok { color:var(--ok) } .bad, .err { color:var(--bad) } .warn { color:var(--warn) } .muted { color:var(--muted); font-size:13px }
  .big { font-size:20px; font-weight:600 }
  h2 { font-family: Georgia, serif; font-size:18px; margin:26px 0 4px; padding-top:18px; border-top:1px solid var(--line) }
  label.check { display:flex; gap:8px; align-items:center; font-weight:500 } label.check input { width:auto; margin:0 }
  .alert { background:#fef2f2; color:var(--bad); padding:10px 14px; border-radius:10px; margin:0 0 18px; font-size:14px }
  pre { background:#f5f5f4; padding:12px; border-radius:10px; overflow:auto; font-size:12px }
  .lang { float:right; font-size:13px } .lang a { color:var(--muted); margin-left:8px } .lang a.on { color:var(--ink); font-weight:700 }
</style>
</head>
<body>
<main class="card">
  <div class="lang"><a href="?lang=nl&step=<?= $step ?>" class="<?= $lang === 'nl' ? 'on' : '' ?>">NL</a><a href="?lang=en&step=<?= $step ?>" class="<?= $lang === 'en' ? 'on' : '' ?>">EN</a></div>
  <h1>e<span>diary</span></h1>
  <p class="intro"><?= $h($T['intro']) ?></p>
  <?php if ($step > 0): ?>
  <ol class="steps"><?php foreach ($steps as $n => $label): ?><li class="<?= $n <= $step ? 'on' : '' ?>"><?= $n ?>. <?= $h($label) ?></li><?php endforeach ?></ol>
  <?php endif ?>
  <?php if ($error !== ''): ?><div class="alert"><?= $h($error) ?></div><?php endif ?>
  <?= $body ?>
</main>
</body>
</html><?php
    exit;
}
