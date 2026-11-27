<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Auth;
use Ediary\Database;
use Ediary\HttpException;
use Ediary\Request;
use Ediary\Response;
use Ediary\Validate;

/**
 * Admin user management. Admins manage accounts, but cannot read anyone's diary:
 * no endpoint exposes another user's entries.
 */
final class UserController
{
    public static function index(Request $req): never
    {
        $rows = Database::all(
            'SELECT u.*, (SELECT COUNT(*) FROM entries e WHERE e.user_id = u.id) AS entry_count
               FROM users u ORDER BY u.username'
        );
        Response::json(array_map(
            fn ($u) => Auth::publicUser($u) + ['entry_count' => (int) $u['entry_count']],
            $rows
        ));
    }

    public static function store(Request $req): never
    {
        $in = $req->json();
        $username = trim((string) ($in['username'] ?? ''));
        $password = (string) ($in['password'] ?? '');
        $errors = [];
        if ($e = Validate::username($username)) {
            $errors['username'] = $e;
        } elseif (Database::value('SELECT id FROM users WHERE username = ?', [$username])) {
            $errors['username'] = 'validation.username_taken';
        }
        if ($e = Validate::password($password)) {
            $errors['password'] = $e;
        }
        if ($errors) {
            throw HttpException::validation($errors);
        }
        $id = Database::insert('users', [
            'username'      => $username,
            'password_hash' => Auth::hash($password),
            'display_name'  => mb_substr(trim((string) ($in['display_name'] ?? '')), 0, 100),
            'email'         => trim((string) ($in['email'] ?? '')) ?: null,
            'role'          => ($in['role'] ?? 'user') === 'admin' ? 'admin' : 'user',
            'locale'        => Validate::locale((string) ($in['locale'] ?? 'nl')),
        ]);
        Response::json(Auth::publicUser(Database::one('SELECT * FROM users WHERE id = ?', [$id])), 201);
    }

    public static function update(Request $req): never
    {
        $user = Database::one('SELECT * FROM users WHERE id = ?', [$req->intParam('id')]);
        if (!$user) {
            throw HttpException::notFound();
        }
        $in = $req->json();
        $isSelf = (int) $user['id'] === (int) $req->user['id'];
        $data = [];
        $errors = [];

        if (isset($in['display_name'])) {
            $data['display_name'] = mb_substr(trim((string) $in['display_name']), 0, 100);
        }
        if (array_key_exists('email', $in)) {
            $data['email'] = trim((string) $in['email']) ?: null;
        }
        if (isset($in['locale'])) {
            $data['locale'] = Validate::locale((string) $in['locale']);
        }
        if (isset($in['role'])) {
            $role = $in['role'] === 'admin' ? 'admin' : 'user';
            if ($isSelf && $role !== 'admin') {
                $errors['role'] = 'validation.cannot_demote_self';
            }
            $data['role'] = $role;
        }
        if (isset($in['is_active'])) {
            if ($isSelf && !$in['is_active']) {
                $errors['is_active'] = 'validation.cannot_disable_self';
            }
            $data['is_active'] = $in['is_active'] ? 1 : 0;
        }
        if (isset($in['is_verified'])) {
            $data['is_verified'] = $in['is_verified'] ? 1 : 0;
        }
        if (!empty($in['password'])) {
            if ($e = Validate::password((string) $in['password'])) {
                $errors['password'] = $e;
            }
            $data['password_hash'] = Auth::hash((string) $in['password']);
        }
        if ($errors) {
            throw HttpException::validation($errors);
        }
        Database::update('users', $data, 'id = :id', ['id' => $user['id']]);
        if (isset($data['password_hash']) || (isset($data['is_active']) && !$data['is_active'])) {
            Database::run('DELETE FROM auth_tokens WHERE user_id = ?', [$user['id']]);
        }
        Response::json(Auth::publicUser(Database::one('SELECT * FROM users WHERE id = ?', [$user['id']])));
    }

    public static function destroy(Request $req): never
    {
        $id = $req->intParam('id');
        if ($id === (int) $req->user['id']) {
            throw HttpException::badRequest('validation.cannot_delete_self');
        }
        foreach (Database::all('SELECT * FROM entry_images WHERE user_id = ?', [$id]) as $img) {
            \Ediary\Images::deleteFiles($img);
        }
        Database::run('DELETE FROM users WHERE id = ?', [$id]);
        Response::noContent();
    }
}
