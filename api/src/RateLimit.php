<?php
declare(strict_types=1);

namespace Ediary;

/** Simple per-IP limits for public endpoints, stored in the database (works on any shared host). */
final class RateLimit
{
    public static function hit(Request $req, string $action, int $max, int $minutes): void
    {
        $count = (int) Database::value(
            'SELECT COUNT(*) FROM rate_limits WHERE action = ? AND ip = ? AND created_at > NOW() - INTERVAL ' . $minutes . ' MINUTE',
            [$action, $req->ip()]
        );
        if ($count >= $max) {
            throw new HttpException(429, 'auth.too_many_attempts');
        }
        Database::insert('rate_limits', ['ip' => $req->ip(), 'action' => $action]);
        if (random_int(1, 50) === 1) {
            Database::run('DELETE FROM rate_limits WHERE created_at < NOW() - INTERVAL 1 DAY');
        }
    }
}
