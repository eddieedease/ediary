<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Auth;
use Ediary\Database;
use Ediary\HttpException;
use Ediary\Request;
use Ediary\Response;
use Ediary\Validate;

final class AuthController
{
    public static function login(Request $req): never
    {
        $username = trim((string) $req->input('username', ''));
        $password = (string) $req->input('password', '');
        if ($username === '' || $password === '') {
            throw HttpException::badRequest('auth.invalid_credentials');
        }
        $user = Auth::attempt($req, $username, $password);
        Response::json([
            'token' => Auth::issueToken((int) $user['id']),
            'user'  => Auth::publicUser($user),
        ]);
    }

    public static function logout(Request $req): never
    {
        Auth::revoke((string) $req->bearerToken());
        Response::noContent();
    }

    public static function me(Request $req): never
    {
        Response::json(Auth::publicUser($req->user));
    }

    public static function updateMe(Request $req): never
    {
        $u = $req->user;
        $data = [];
        $errors = [];

        if (($v = $req->input('display_name')) !== null) {
            $data['display_name'] = mb_substr(trim((string) $v), 0, 100);
        }
        if (($v = $req->input('email')) !== null) {
            $email = trim((string) $v);
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                $errors['email'] = 'validation.email';
            }
            $data['email'] = $email !== '' ? $email : null;
        }
        if (($v = $req->input('locale')) !== null) {
            $data['locale'] = Validate::locale((string) $v);
        }
        if (($new = (string) $req->input('new_password', '')) !== '') {
            if (!password_verify((string) $req->input('current_password', ''), $u['password_hash'])) {
                $errors['current_password'] = 'validation.current_password';
            } elseif ($e = Validate::password($new)) {
                $errors['new_password'] = $e;
            } else {
                $data['password_hash'] = Auth::hash($new);
            }
        }
        if ($errors) {
            throw HttpException::validation($errors);
        }

        Database::update('users', $data, 'id = :id', ['id' => $u['id']]);
        if (isset($data['password_hash'])) {
            // Sign out other devices after a password change.
            Database::run(
                'DELETE FROM auth_tokens WHERE user_id = ? AND token_hash <> ?',
                [$u['id'], hash('sha256', (string) $req->bearerToken())]
            );
        }
        $fresh = Database::one('SELECT * FROM users WHERE id = ?', [$u['id']]);
        Response::json(Auth::publicUser($fresh));
    }
}
