<?php
// Copy to config.php, or let the web installer (/api/install/) write it for you.
return [
    'env'          => 'production',      // 'dev' shows error details
    'db_host'      => 'localhost',
    'db_port'      => 3306,
    'db_name'      => 'ediary',
    'db_user'      => 'ediary',
    'db_pass'      => '',
    'timezone'     => 'Europe/Amsterdam',
    'cors_origins' => [],                // e.g. ['https://other-origin.example']

    // Public address of the app, used for links in emails. Self-registration is off while this is empty.
    'app_url'      => 'https://diary.example.com',
    'registration' => true,              // false = only admins can create accounts

    // Outgoing email. Leave smtp_host empty to use PHP's mail() instead.
    'mail_from'      => 'noreply@example.com',
    'mail_from_name' => 'ediary',
    'smtp_host'      => '',              // e.g. mail.example.com
    'smtp_port'      => 587,
    'smtp_secure'    => 'tls',           // 'tls' (STARTTLS, port 587), 'ssl' (port 465) or '' (none)
    'smtp_user'      => '',
    'smtp_pass'      => '',
    // 'storage_path' => '/home/account/ediary-storage', // optional: keep uploads outside the web root
];
