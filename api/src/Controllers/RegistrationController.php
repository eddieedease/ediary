<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Auth;
use Ediary\Config;
use Ediary\Database;
use Ediary\Emails;
use Ediary\HttpException;
use Ediary\RateLimit;
use Ediary\Request;
use Ediary\Response;
use Ediary\Validate;

/**
 * Self-registration with email confirmation.
 *
 * - New accounts start with is_verified = 0 and can't log in until the link is used.
 * - Responses never reveal whether an email address already has an account.
 * - Tokens are random, single-use, stored hashed and expire after VERIFY_TTL_HOURS.
 * - Unconfirmed accounts are removed after UNVERIFIED_TTL_DAYS.
 */
final class RegistrationController
{
    private const VERIFY_TTL_HOURS = 48;
    private const UNVERIFIED_TTL_DAYS = 7;
    private const RESEND_COOLDOWN_SECONDS = 60;

    public static function register(Request $req): never
    {
        if (!Config::registrationEnabled()) {
            throw HttpException::forbidden('auth.registration_disabled');
        }
        // Honeypot: real people never see or fill this field. Pretend it worked.
        if (trim((string) $req->input('website', '')) !== '') {
            Response::json(['status' => 'sent'], 202);
        }
        RateLimit::hit($req, 'register', 10, 60);

        Database::run(
            'DELETE FROM users WHERE is_verified = 0 AND created_at < NOW() - INTERVAL ' . self::UNVERIFIED_TTL_DAYS . ' DAY'
        );

        $username = trim((string) $req->input('username', ''));
        $email = mb_strtolower(trim((string) $req->input('email', '')));
        $password = (string) $req->input('password', '');
        $displayName = mb_substr(trim((string) $req->input('display_name', '')), 0, 100);
        $locale = Validate::locale((string) $req->input('locale', 'nl'));

        $errors = [];
        if ($e = Validate::username($username)) {
            $errors['username'] = $e;
        } elseif (Database::value('SELECT id FROM users WHERE username = ?', [$username])) {
            $errors['username'] = 'validation.username_taken';
        }
        if ($email === '' || mb_strlen($email) > 190 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'validation.email';
        }
        if ($e = Validate::password($password)) {
            $errors['password'] = $e;
        }
        if ($errors) {
            throw HttpException::validation($errors);
        }

        $existing = Database::one('SELECT * FROM users WHERE LOWER(email) = ? ORDER BY is_verified DESC LIMIT 1', [$email]);
        if ($existing) {
            // Same response as a new sign-up, so nobody can probe which addresses are registered.
            try {
                if ((int) $existing['is_verified'] === 1) {
                    Emails::alreadyRegistered($existing, Config::appUrl() . '/login');
                } else {
                    self::sendVerification($existing);
                }
            } catch (\Throwable $e) {
                error_log('[ediary] registration mail failed: ' . $e->getMessage());
            }
            Response::json(['status' => 'sent'], 202);
        }

        $id = Database::insert('users', [
            'username'      => $username,
            'email'         => $email,
            'password_hash' => Auth::hash($password),
            'display_name'  => $displayName,
            'role'          => 'user',
            'locale'        => $locale,
            'is_verified'   => 0,
        ]);
        $user = Database::one('SELECT * FROM users WHERE id = ?', [$id]);
        try {
            self::sendVerification($user, force: true);
        } catch (\Throwable $e) {
            // Without the email the account is unusable, so roll back and let the person retry.
            Database::run('DELETE FROM users WHERE id = ?', [$id]);
            error_log('[ediary] verification mail failed: ' . $e->getMessage());
            throw new HttpException(503, 'mail.send_failed', Config::isDev() ? $e->getMessage() : '');
        }
        Response::json(['status' => 'sent'], 202);
    }

    public static function verify(Request $req): never
    {
        RateLimit::hit($req, 'verify', 20, 60);
        $token = (string) $req->input('token', '');
        if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
            throw HttpException::badRequest('auth.link_invalid');
        }
        $row = Database::one(
            'SELECT u.* FROM user_tokens t JOIN users u ON u.id = t.user_id
              WHERE t.token_hash = ? AND t.purpose = "verify" AND t.expires_at > NOW()',
            [hash('sha256', $token)]
        );
        if (!$row) {
            throw HttpException::badRequest('auth.link_invalid');
        }
        if (!(int) $row['is_active']) {
            throw HttpException::forbidden('auth.account_disabled');
        }
        Database::run('UPDATE users SET is_verified = 1, last_login_at = NOW() WHERE id = ?', [$row['id']]);
        Database::run('DELETE FROM user_tokens WHERE user_id = ? AND purpose = "verify"', [$row['id']]);

        $user = Database::one('SELECT * FROM users WHERE id = ?', [$row['id']]);
        Response::json([
            'token' => Auth::issueToken((int) $user['id']),
            'user'  => Auth::publicUser($user),
        ]);
    }

    /** Sends a new link to an unconfirmed account, found by username or email. Always answers the same. */
    public static function resend(Request $req): never
    {
        RateLimit::hit($req, 'resend', 5, 60);
        $login = trim((string) $req->input('login', ''));
        if ($login !== '') {
            $user = Database::one(
                'SELECT * FROM users WHERE is_verified = 0 AND is_active = 1 AND (username = ? OR LOWER(email) = ?) LIMIT 1',
                [$login, mb_strtolower($login)]
            );
            if ($user) {
                try {
                    self::sendVerification($user);
                } catch (\Throwable $e) {
                    error_log('[ediary] resend mail failed: ' . $e->getMessage());
                }
            }
        }
        Response::json(['status' => 'sent'], 202);
    }

    private static function sendVerification(array $user, bool $force = false): void
    {
        if (!$force) {
            $recent = Database::value(
                'SELECT COUNT(*) FROM user_tokens WHERE user_id = ? AND purpose = "verify" AND created_at > NOW() - INTERVAL ' . self::RESEND_COOLDOWN_SECONDS . ' SECOND',
                [$user['id']]
            );
            if ((int) $recent > 0) {
                return; // a link was just sent; don't flood the inbox
            }
        }
        $token = bin2hex(random_bytes(32));
        Database::run('DELETE FROM user_tokens WHERE user_id = ? AND purpose = "verify"', [$user['id']]);
        Database::insert('user_tokens', [
            'user_id'    => $user['id'],
            'purpose'    => 'verify',
            'token_hash' => hash('sha256', $token),
            'expires_at' => date('Y-m-d H:i:s', strtotime('+' . self::VERIFY_TTL_HOURS . ' hours')),
        ]);
        Emails::verify($user, Config::appUrl() . '/verify?token=' . $token, self::VERIFY_TTL_HOURS);
    }
}
