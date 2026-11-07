<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Database;
use Ediary\HttpException;
use Ediary\Request;
use Ediary\Response;
use Ediary\Validate;

final class ItemTypeController
{
    private const KINDS = ['scale', 'polarity', 'boolean', 'number'];
    private const ICONS = ['circle', 'sun', 'moon', 'bolt', 'heart', 'flame', 'drop', 'leaf', 'star',
        'cup', 'run', 'book', 'music', 'users', 'brain', 'pill', 'cloud', 'smile', 'coffee', 'scale'];

    public static function index(Request $req): never
    {
        $all = $req->query('all') === '1'; // archived types are needed to label history
        $rows = Database::all(
            'SELECT t.*, (SELECT COUNT(*) FROM entry_values v WHERE v.item_type_id = t.id) AS usage_count
               FROM item_types t ' . ($all ? '' : 'WHERE t.is_active = 1 ') .
            'ORDER BY t.sort_order, t.id'
        );
        Response::json(array_map([self::class, 'format'], $rows));
    }

    public static function store(Request $req): never
    {
        $data = self::validated($req->json(), null);
        $base = Validate::slug($data['label_en'] ?: $data['label_nl']);
        $slug = $base;
        for ($i = 2; Database::value('SELECT id FROM item_types WHERE slug = ?', [$slug]); $i++) {
            $slug = $base . '_' . $i;
        }
        $data['slug'] = $slug;
        $data['sort_order'] = (int) Database::value('SELECT COALESCE(MAX(sort_order), 0) + 10 FROM item_types');
        $id = Database::insert('item_types', $data);
        Response::json(self::find($id), 201);
    }

    public static function update(Request $req): never
    {
        $existing = Database::one('SELECT * FROM item_types WHERE id = ?', [$req->intParam('id')]);
        if (!$existing) {
            throw HttpException::notFound();
        }
        $data = self::validated($req->json() + $existing, $existing);
        if (array_key_exists('is_active', $req->json())) {
            $data['is_active'] = $req->json()['is_active'] ? 1 : 0;
        }
        Database::update('item_types', $data, 'id = :id', ['id' => $existing['id']]);
        Response::json(self::find((int) $existing['id']));
    }

    /** Types with logged data (and system types) are archived instead of deleted, so history stays intact. */
    public static function destroy(Request $req): never
    {
        $type = Database::one('SELECT * FROM item_types WHERE id = ?', [$req->intParam('id')]);
        if (!$type) {
            throw HttpException::notFound();
        }
        $used = (int) Database::value('SELECT COUNT(*) FROM entry_values WHERE item_type_id = ?', [$type['id']]);
        if ($type['is_system'] || $used > 0) {
            Database::run('UPDATE item_types SET is_active = 0 WHERE id = ?', [$type['id']]);
            Response::json(['archived' => true]);
        }
        Database::run('DELETE FROM item_types WHERE id = ?', [$type['id']]);
        Response::json(['deleted' => true]);
    }

    public static function reorder(Request $req): never
    {
        $ids = $req->input('ids', []);
        if (!is_array($ids)) {
            throw HttpException::badRequest('invalid_order');
        }
        Database::transaction(function () use ($ids) {
            foreach (array_values($ids) as $i => $id) {
                Database::run('UPDATE item_types SET sort_order = ? WHERE id = ?', [($i + 1) * 10, (int) $id]);
            }
        });
        Response::noContent();
    }

    public static function find(int $id): array
    {
        $row = Database::one(
            'SELECT t.*, (SELECT COUNT(*) FROM entry_values v WHERE v.item_type_id = t.id) AS usage_count
               FROM item_types t WHERE t.id = ?',
            [$id]
        );
        return self::format($row);
    }

    public static function format(array $t): array
    {
        return [
            'id'          => (int) $t['id'],
            'slug'        => $t['slug'],
            'label'       => ['nl' => $t['label_nl'], 'en' => $t['label_en']],
            'description' => ['nl' => $t['description_nl'], 'en' => $t['description_en']],
            'low_label'   => ['nl' => $t['low_label_nl'], 'en' => $t['low_label_en']],
            'high_label'  => ['nl' => $t['high_label_nl'], 'en' => $t['high_label_en']],
            'kind'        => $t['kind'],
            'min'         => (float) $t['min_value'],
            'max'         => (float) $t['max_value'],
            'step'        => (float) $t['step'],
            'unit'        => $t['unit'],
            'icon'        => $t['icon'],
            'color'       => $t['color'],
            'invert'      => (bool) $t['invert'],
            'is_system'   => (bool) $t['is_system'],
            'is_active'   => (bool) $t['is_active'],
            'sort_order'  => (int) $t['sort_order'],
            'usage_count' => (int) ($t['usage_count'] ?? 0),
        ];
    }

    /**
     * Accepts the nested shape the frontend sends ({label:{nl,en}, ...}) and returns DB columns.
     */
    private static function validated(array $in, ?array $existing): array
    {
        $pick = static function (string $field, string $lang) use ($in, $existing): string {
            if (isset($in[$field]) && is_array($in[$field])) {
                return trim((string) ($in[$field][$lang] ?? ''));
            }
            return trim((string) ($in["{$field}_{$lang}"] ?? $existing["{$field}_{$lang}"] ?? ''));
        };

        $errors = [];
        $out = [
            'label_nl'       => mb_substr($pick('label', 'nl'), 0, 100),
            'label_en'       => mb_substr($pick('label', 'en'), 0, 100),
            'description_nl' => mb_substr($pick('description', 'nl'), 0, 255),
            'description_en' => mb_substr($pick('description', 'en'), 0, 255),
            'low_label_nl'   => mb_substr($pick('low_label', 'nl'), 0, 50),
            'low_label_en'   => mb_substr($pick('low_label', 'en'), 0, 50),
            'high_label_nl'  => mb_substr($pick('high_label', 'nl'), 0, 50),
            'high_label_en'  => mb_substr($pick('high_label', 'en'), 0, 50),
            'unit'           => mb_substr(trim((string) ($in['unit'] ?? '')), 0, 20),
            'invert'         => !empty($in['invert']) ? 1 : 0,
        ];
        if ($out['label_nl'] === '' && $out['label_en'] === '') {
            $errors['label'] = 'validation.required';
        }
        // Fill the missing language with the other so labels never render empty.
        $out['label_nl'] = $out['label_nl'] ?: $out['label_en'];
        $out['label_en'] = $out['label_en'] ?: $out['label_nl'];

        $kind = (string) ($in['kind'] ?? 'scale');
        if (!in_array($kind, self::KINDS, true)) {
            $errors['kind'] = 'validation.invalid';
        }
        // The kind of a type with data can't change; it would make old values meaningless.
        if ($existing && $existing['kind'] !== $kind
            && (int) Database::value('SELECT COUNT(*) FROM entry_values WHERE item_type_id = ?', [$existing['id']]) > 0) {
            $errors['kind'] = 'validation.kind_locked';
        }
        $out['kind'] = $kind;

        [$min, $max, $step] = match ($kind) {
            'boolean'  => [0, 1, 1],
            'polarity' => [-abs((float) ($in['max'] ?? $in['max_value'] ?? 5)), abs((float) ($in['max'] ?? $in['max_value'] ?? 5)), (float) ($in['step'] ?? 1)],
            default    => [(float) ($in['min'] ?? $in['min_value'] ?? 1), (float) ($in['max'] ?? $in['max_value'] ?? 10), (float) ($in['step'] ?? 1)],
        };
        if ($min >= $max) {
            $errors['max'] = 'validation.min_max';
        }
        if ($step <= 0) {
            $errors['step'] = 'validation.invalid';
        }
        $out += ['min_value' => $min, 'max_value' => $max, 'step' => $step];

        $out['color'] = Validate::color((string) ($in['color'] ?? '')) ?? '#6366f1';
        $icon = (string) ($in['icon'] ?? 'circle');
        $out['icon'] = in_array($icon, self::ICONS, true) ? $icon : 'circle';

        if ($errors) {
            throw HttpException::validation($errors);
        }
        return $out;
    }
}
