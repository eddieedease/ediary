<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Database;
use Ediary\HttpException;
use Ediary\Images;
use Ediary\Request;
use Ediary\Response;
use Ediary\Validate;

final class EntryController
{
    /** GET /entries?from=&to=&q= : list of entries (newest first) with excerpt, values and image count. */
    public static function index(Request $req): never
    {
        $uid = (int) $req->user['id'];
        $where = ['e.user_id = :uid'];
        $params = ['uid' => $uid];

        if ($from = $req->query('from')) {
            $where[] = 'e.entry_date >= :from';
            $params['from'] = Validate::date((string) $from);
        }
        if ($to = $req->query('to')) {
            $where[] = 'e.entry_date <= :to';
            $params['to'] = Validate::date((string) $to);
        }
        if (($q = trim((string) $req->query('q', ''))) !== '') {
            $where[] = 'e.body LIKE :q';
            $params['q'] = '%' . addcslashes($q, '%_\\') . '%';
        }
        $limit = max(1, min(366, (int) $req->query('limit', 60)));
        $offset = max(0, (int) $req->query('offset', 0));

        $rows = Database::all(
            'SELECT e.id, e.entry_date, e.body, e.updated_at,
                    (SELECT COUNT(*) FROM entry_images i WHERE i.entry_id = e.id) AS image_count
               FROM entries e WHERE ' . implode(' AND ', $where) . "
           ORDER BY e.entry_date DESC LIMIT $limit OFFSET $offset",
            $params
        );
        $values = self::valuesFor(array_column($rows, 'id'));
        $firstImages = self::firstImages(array_column($rows, 'id'));

        Response::json(array_map(static fn ($r) => [
            'id'          => (int) $r['id'],
            'date'        => $r['entry_date'],
            'excerpt'     => self::excerpt($r['body']),
            'word_count'  => self::wordCount($r['body']),
            'image_count' => (int) $r['image_count'],
            'cover_image' => $firstImages[$r['id']] ?? null,
            'values'      => (object) ($values[$r['id']] ?? []),
            'updated_at'  => $r['updated_at'],
        ], $rows));
    }

    /** GET /entries/{date} : always returns an entry shape; id is null when nothing is logged yet. */
    public static function show(Request $req): never
    {
        $date = Validate::date($req->param('date'));
        Response::json(self::load((int) $req->user['id'], $date));
    }

    /** PUT /entries/{date} {body, values: {typeId: number|null}} */
    public static function save(Request $req): never
    {
        $uid = (int) $req->user['id'];
        $date = Validate::date($req->param('date'));
        $body = (string) $req->input('body', '');
        if (strlen($body) > 1_000_000) {
            throw HttpException::badRequest('entry.too_long');
        }
        $values = $req->input('values', []);
        if (!is_array($values)) {
            throw HttpException::badRequest('invalid_values');
        }

        $types = [];
        foreach (Database::all('SELECT * FROM item_types') as $t) {
            $types[(int) $t['id']] = $t;
        }

        Database::transaction(function () use ($uid, $date, $body, $values, $types) {
            $entryId = self::ensureEntry($uid, $date);
            Database::run('UPDATE entries SET body = ? WHERE id = ?', [$body, $entryId]);

            foreach ($values as $typeId => $value) {
                $typeId = (int) $typeId;
                if (!isset($types[$typeId])) {
                    continue;
                }
                if ($value === null || $value === '') {
                    Database::run('DELETE FROM entry_values WHERE entry_id = ? AND item_type_id = ?', [$entryId, $typeId]);
                    continue;
                }
                $t = $types[$typeId];
                $num = (float) $value;
                if ($t['kind'] !== 'number') {
                    $num = max((float) $t['min_value'], min((float) $t['max_value'], $num));
                }
                Database::run(
                    'INSERT INTO entry_values (entry_id, item_type_id, value) VALUES (?, ?, ?)
                     ON DUPLICATE KEY UPDATE value = VALUES(value)',
                    [$entryId, $typeId, round($num, 2)]
                );
            }
        });

        // Clean up entries that ended up completely empty.
        $entry = self::load($uid, $date);
        if ($entry['id'] && trim($entry['body']) === '' && !$entry['images'] && !(array) $entry['values']) {
            Database::run('DELETE FROM entries WHERE id = ?', [$entry['id']]);
            $entry = self::load($uid, $date);
        }
        Response::json($entry);
    }

    public static function destroy(Request $req): never
    {
        $uid = (int) $req->user['id'];
        $date = Validate::date($req->param('date'));
        $entry = Database::one('SELECT id FROM entries WHERE user_id = ? AND entry_date = ?', [$uid, $date]);
        if ($entry) {
            foreach (Database::all('SELECT * FROM entry_images WHERE entry_id = ?', [$entry['id']]) as $img) {
                Images::deleteFiles($img);
            }
            Database::run('DELETE FROM entries WHERE id = ?', [$entry['id']]);
        }
        Response::noContent();
    }

    public static function ensureEntry(int $uid, string $date): int
    {
        Database::run(
            'INSERT INTO entries (user_id, entry_date, body) VALUES (?, ?, "")
             ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)',
            [$uid, $date]
        );
        return (int) Database::pdo()->lastInsertId();
    }

    public static function load(int $uid, string $date): array
    {
        $e = Database::one('SELECT * FROM entries WHERE user_id = ? AND entry_date = ?', [$uid, $date]);
        $prev = Database::value('SELECT MAX(entry_date) FROM entries WHERE user_id = ? AND entry_date < ?', [$uid, $date]);
        $next = Database::value('SELECT MIN(entry_date) FROM entries WHERE user_id = ? AND entry_date > ?', [$uid, $date]);

        if (!$e) {
            return [
                'id' => null, 'date' => $date, 'body' => '', 'values' => (object) [], 'images' => [],
                'created_at' => null, 'updated_at' => null, 'prev_date' => $prev, 'next_date' => $next,
            ];
        }
        $images = Database::all('SELECT * FROM entry_images WHERE entry_id = ? ORDER BY id', [$e['id']]);
        return [
            'id'         => (int) $e['id'],
            'date'       => $e['entry_date'],
            'body'       => $e['body'],
            'values'     => (object) (self::valuesFor([$e['id']])[$e['id']] ?? []),
            'images'     => array_map([Images::class, 'format'], $images),
            'created_at' => $e['created_at'],
            'updated_at' => $e['updated_at'],
            'prev_date'  => $prev,
            'next_date'  => $next,
        ];
    }

    /** @return array<int, array<int, float>> entryId => [typeId => value] */
    public static function valuesFor(array $entryIds): array
    {
        if (!$entryIds) {
            return [];
        }
        $in = implode(',', array_map('intval', $entryIds));
        $out = [];
        foreach (Database::all("SELECT entry_id, item_type_id, value FROM entry_values WHERE entry_id IN ($in)") as $v) {
            $out[(int) $v['entry_id']][(int) $v['item_type_id']] = (float) $v['value'];
        }
        return $out;
    }

    private static function firstImages(array $entryIds): array
    {
        if (!$entryIds) {
            return [];
        }
        $in = implode(',', array_map('intval', $entryIds));
        $out = [];
        foreach (Database::all("SELECT * FROM entry_images WHERE entry_id IN ($in) ORDER BY id") as $img) {
            $out[(int) $img['entry_id']] ??= Images::format($img);
        }
        return $out;
    }

    public static function excerpt(string $body, int $len = 220): string
    {
        $plain = trim(preg_replace('/\s+/u', ' ', strip_tags($body)));
        return mb_strlen($plain) > $len ? rtrim(mb_substr($plain, 0, $len)) . '…' : $plain;
    }

    public static function wordCount(string $body): int
    {
        $plain = trim(strip_tags($body));
        return $plain === '' ? 0 : count(preg_split('/\s+/u', $plain));
    }
}
