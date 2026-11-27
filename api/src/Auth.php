<?php
declare(strict_types=1);

namespace Ediary;

/**
 * Opaque bearer tokens: a random token is given to the client, only its SHA-256
 * hash is stored. Tokens can be revoked (logout) and expire after 30 days of non-use.
 */
final class Auth
{
    public const TOKEN_TTL_DAYS = 30;
    private const MAX_ATTEMPTS = 10;
    private const ATTEMPT_WINDOW_MINUTES = 15;

    public static function issueToken(int $userId): string
    {
        $token = bin2hex(random_bytes(32));
        Database::insert('auth_tokens', [
            'user_id'    => $userId,
            'token_hash' => hash('sha256', $token),
            'expires_at' => self::expiry(),
        ]);
        // Opportunistic cleanup of expired tokens and old login attempts.
        if (random_int(1, 20) === 1) {
            Database::run('DELETE FROM auth_tokens WHERE expires_at < NOW()');
            Database::run('DELETE FROM login_attempts WHERE attempted_at < NOW() - INTERVAL 1 DAY');
        }
        return $token;
    }

    public static function revoke(string $token): void
    {
        Database::run('DELETE FROM auth_tokens WHERE token_hash = ?', [hash('sha256', $token)]);
    }

    public static function userFromRequest(Request $req): array
    {
        $token = $req->bearerToken();
        if (!$token) {
            throw HttpException::unauthorized();
        }
        $row = Database::one(
            'SELECT u.*, t.id AS token_id, t.last_used_at AS token_used
               FROM auth_tokens t JOIN users u ON u.id = t.user_id
              WHERE t.token_hash = ? AND t.expires_at > NOW() AND u.is_active = 1 AND u.is_verified = 1',
            [hash('sha256', $token)]
        );
        if (!$row) {
            throw HttpException::unauthorized('auth.session_expired');
        }
        // Sliding expiry, written at most once per hour.
        if ($row['token_used'] === null || strtotime($row['token_used']) < time() - 3600) {
            Database::run(
                'UPDATE auth_tokens SET last_used_at = NOW(), expires_at = ? WHERE id = ?',
                [self::expiry(), $row['token_id']]
            );
        }
        unset($row['token_id'], $row['token_used']);
        return $row;
    }

    public static function attempt(Request $req, string $username, string $password): array
    {
        $recent = (int) Database::value(
            'SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND attempted_at > NOW() - INTERVAL ' . self::ATTEMPT_WINDOW_MINUTES . ' MINUTE',
            [$req->ip()]
        );
        if ($recent >= self::MAX_ATTEMPTS) {
            throw new HttpException(429, 'auth.too_many_attempts');
        }

        $user = Database::one('SELECT * FROM users WHERE username = ? AND is_active = 1', [$username]);
        if (!$user || !password_verify($password, $user['password_hash'])) {
            Database::insert('login_attempts', ['ip' => $req->ip(), 'username' => mb_substr($username, 0, 50)]);
            throw HttpException::unauthorized('auth.invalid_credentials');
        }

        // Correct password but email not confirmed yet: say so (and only then, so this reveals nothing new).
        if (!(int) ($user['is_verified'] ?? 1)) {
            throw HttpException::forbidden('auth.email_unverified');
        }

        if (password_needs_rehash($user['password_hash'], PASSWORD_DEFAULT)) {
            Database::run('UPDATE users SET password_hash = ? WHERE id = ?', [self::hash($password), $user['id']]);
        }
        Database::run('UPDATE users SET last_login_at = NOW() WHERE id = ?', [$user['id']]);
        Database::run('DELETE FROM login_attempts WHERE ip = ?', [$req->ip()]);
        return $user;
    }

    public static function hash(string $password): string
    {
        return password_hash($password, PASSWORD_DEFAULT);
    }

    public static function publicUser(array $u): array
    {
        return [
            'id'           => (int) $u['id'],
            'username'     => $u['username'],
            'email'        => $u['email'],
            'display_name' => $u['display_name'] !== '' ? $u['display_name'] : $u['username'],
            'role'         => $u['role'],
            'locale'       => $u['locale'],
            'is_active'    => (bool) $u['is_active'],
            'is_verified'  => (bool) ($u['is_verified'] ?? true),
            'created_at'   => $u['created_at'],
            'last_login_at'=> $u['last_login_at'],
        ];
    }

    private static function expiry(): string
    {
        return date('Y-m-d H:i:s', strtotime('+' . self::TOKEN_TTL_DAYS . ' days'));
    }
}
