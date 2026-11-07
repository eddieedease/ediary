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
    // 'storage_path' => '/home/account/ediary-storage', // optional: keep uploads outside the web root
];
