<?php
declare(strict_types=1);

/**
 * Development setup: creates the schema, default items and two dev accounts
 *   admin / admin123  (admin)
 *   user  / user123   (regular user, with ~60 days of demo entries)
 *
 * Runs automatically when the Docker PHP container starts. Safe to re-run.
 * Usage: php api/bin/dev-setup.php [--reset-demo]
 */

use Ediary\Config;
use Ediary\Database;
use Ediary\Schema;

if (PHP_SAPI !== 'cli') {
    exit('CLI only');
}
require __DIR__ . '/../src/bootstrap.php';

if (!Config::isDev()) {
    fwrite(STDERR, "Refusing to run: env is not 'dev'.\n");
    exit(1);
}

// Wait for MySQL to accept connections (the container may still be booting).
for ($i = 1; ; $i++) {
    try {
        Database::connect();
        break;
    } catch (PDOException $e) {
        if ($i >= 30) {
            fwrite(STDERR, "Database not reachable: {$e->getMessage()}\n");
            exit(1);
        }
        echo "Waiting for database ($i)...\n";
        sleep(2);
    }
}

Schema::install();
echo "Schema ready.\n";

$accounts = [
    ['admin', 'admin123', 'admin', 'Admin'],
    ['user', 'user123', 'user', 'Demo gebruiker'],
];
foreach ($accounts as [$username, $password, $role, $name]) {
    if (!Database::value('SELECT id FROM users WHERE username = ?', [$username])) {
        Schema::createUser($username, $password, $role, $name);
        echo "Created $role '$username' / '$password'.\n";
    }
}
Schema::setSetting('installed_at', date('c'));

$userId = (int) Database::value('SELECT id FROM users WHERE username = "user"');
$reset = in_array('--reset-demo', $argv, true);
if ($reset) {
    Database::run('DELETE FROM entries WHERE user_id = ?', [$userId]);
}
if ((int) Database::value('SELECT COUNT(*) FROM entries WHERE user_id = ?', [$userId]) === 0) {
    seedDemo($userId);
}
echo "Dev setup complete.\n";

/** A believable ~2 months of entries: values drift with some correlation, a few days skipped. */
function seedDemo(int $userId): void
{
    $types = [];
    foreach (Database::all('SELECT id, slug FROM item_types') as $t) {
        $types[$t['slug']] = (int) $t['id'];
    }
    $texts = [
        'Rustige dag. Lekker gewandeld in de ochtend en daarna geconcentreerd gewerkt. Avond op de bank met een boek.',
        'Drukke dag op het werk, veel meetings achter elkaar. Merkte dat ik aan het eind van de middag echt leeg was.',
        'Slecht geslapen, wakker geworden om 4 uur en niet meer in slaap gekomen. De hele dag wat prikkelbaar.',
        'Gezwommen vanochtend! Voelt goed om weer in beweging te komen. Daarna boodschappen gedaan en gekookt.',
        'Met vrienden een biertje gedronken. Goede gesprekken, veel gelachen. Precies wat ik nodig had.',
        'Beetje somber vandaag, geen duidelijke reden. Toch even naar buiten geweest, dat hielp een klein beetje.',
        'Productieve dag aan mijn eigen project gewerkt. Dat flow-gevoel is heerlijk.',
        'Regen, regen, regen. Binnen gebleven en de keuken opgeruimd. Kat lag de hele dag op mijn schoot.',
        'Lastig gesprek gehad. Ben blij dat ik het heb uitgesproken, ook al was het spannend.',
        'Niets bijzonders. Gewerkt, gegeten, geslapen. Soms is gewoon ook prima.',
        'Vroeg op, veel energie. Fietstochtje gemaakt en in de middag nieuwe muziek ontdekt.',
        'Deadline gehaald, maar de stress was flink. Morgen rustig aan doen.',
    ];

    mt_srand(42);
    $sleep = 6.5;
    $stress = 5.0;
    for ($d = 59; $d >= 1; $d--) {
        if (mt_rand(1, 100) <= 12) {
            continue; // skipped day
        }
        $date = date('Y-m-d', strtotime("-$d days"));
        $weekend = date('N', strtotime($date)) >= 6;

        $sleep = clamp($sleep + mt_rand(-20, 20) / 10 + ($weekend ? 0.6 : 0) - ($sleep - 6.5) * 0.3, 2, 10);
        $stress = clamp($stress + mt_rand(-20, 20) / 10 - ($weekend ? 1.2 : 0) - ($stress - 5) * 0.3, 1, 10);
        $energy = clamp($sleep * 0.7 - $stress * 0.25 + mt_rand(0, 30) / 10 + 1, 1, 10);
        $dayScore = clamp(($energy + (11 - $stress) + $sleep) / 3 + mt_rand(-10, 10) / 10, 1, 10);
        $emotion = clamp(($dayScore - 5.5) * 0.9 + mt_rand(-10, 10) / 10, -5, 5);

        $entryId = Database::insert('entries', [
            'user_id'    => $userId,
            'entry_date' => $date,
            'body'       => $texts[mt_rand(0, count($texts) - 1)],
        ]);
        $values = [
            'day_score' => round($dayScore),
            'energy'    => round($energy),
            'sleep'     => round($sleep),
            'emotion'   => round($emotion),
            'stress'    => round($stress),
        ];
        foreach ($values as $slug => $v) {
            if (isset($types[$slug]) && mt_rand(1, 100) > 4) {
                Database::insert('entry_values', ['entry_id' => $entryId, 'item_type_id' => $types[$slug], 'value' => $v]);
            }
        }
    }
    echo "Seeded demo entries for 'user'.\n";
}

function clamp(float $v, float $min, float $max): float
{
    return max($min, min($max, $v));
}
