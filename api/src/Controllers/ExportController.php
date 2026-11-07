<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Database;
use Ediary\Request;

/** GET /export : download all your own entries and values as JSON. Your data stays yours. */
final class ExportController
{
    public static function export(Request $req): never
    {
        $uid = (int) $req->user['id'];
        $types = [];
        foreach (Database::all('SELECT * FROM item_types') as $t) {
            $types[(int) $t['id']] = $t['slug'];
        }
        $entries = Database::all('SELECT * FROM entries WHERE user_id = ? ORDER BY entry_date', [$uid]);
        $values = EntryController::valuesFor(array_column($entries, 'id'));
        $images = [];
        foreach (Database::all('SELECT entry_id, original_name, caption, created_at FROM entry_images WHERE user_id = ?', [$uid]) as $img) {
            $images[(int) $img['entry_id']][] = $img;
        }

        $out = [
            'app'         => 'ediary',
            'version'     => EDIARY_VERSION,
            'exported_at' => date('c'),
            'user'        => $req->user['username'],
            'entries'     => array_map(function ($e) use ($values, $types, $images) {
                $named = [];
                foreach ($values[$e['id']] ?? [] as $typeId => $v) {
                    $named[$types[$typeId] ?? (string) $typeId] = $v;
                }
                return [
                    'date'       => $e['entry_date'],
                    'body'       => $e['body'],
                    'values'     => (object) $named,
                    'images'     => $images[(int) $e['id']] ?? [],
                    'created_at' => $e['created_at'],
                    'updated_at' => $e['updated_at'],
                ];
            }, $entries),
        ];

        header('Content-Type: application/json; charset=utf-8');
        header('Content-Disposition: attachment; filename="ediary-export-' . date('Y-m-d') . '.json"');
        echo json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
}
