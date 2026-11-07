<?php
declare(strict_types=1);

namespace Ediary\Controllers;

use Ediary\Database;
use Ediary\HttpException;
use Ediary\Images;
use Ediary\Request;
use Ediary\Response;
use Ediary\Validate;

final class ImageController
{
    /** POST /entries/{date}/images (multipart: files[]) */
    public static function upload(Request $req): never
    {
        $uid = (int) $req->user['id'];
        $date = Validate::date($req->param('date'));
        $files = Images::uploadedFiles();
        if (!$files) {
            // Empty $_FILES on a POST usually means post_max_size was exceeded.
            throw HttpException::badRequest(($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 ? 'image.too_large' : 'image.none');
        }
        $entryId = EntryController::ensureEntry($uid, $date);
        $stored = [];
        foreach (array_slice($files, 0, 20) as $file) {
            $stored[] = Images::store($file, $uid, $entryId);
        }
        Response::json($stored, 201);
    }

    /** GET /images/{id}?size=thumb */
    public static function show(Request $req): never
    {
        $img = self::own($req);
        $thumb = $req->query('size') === 'thumb';
        $path = Images::path($img, $thumb);
        if (!is_file($path)) {
            $path = Images::path($img, false);
        }
        if (!is_file($path)) {
            throw HttpException::notFound('image.missing_file');
        }
        Response::file($path, $img['mime'], 60 * 60 * 24 * 30);
    }

    public static function update(Request $req): never
    {
        $img = self::own($req);
        $caption = mb_substr(trim((string) $req->input('caption', '')), 0, 255);
        Database::run('UPDATE entry_images SET caption = ? WHERE id = ?', [$caption, $img['id']]);
        $img['caption'] = $caption;
        Response::json(Images::format($img));
    }

    public static function destroy(Request $req): never
    {
        $img = self::own($req);
        Images::deleteFiles($img);
        Database::run('DELETE FROM entry_images WHERE id = ?', [$img['id']]);
        Response::noContent();
    }

    /** Images are strictly private: even admins can only access their own. */
    private static function own(Request $req): array
    {
        $img = Database::one(
            'SELECT * FROM entry_images WHERE id = ? AND user_id = ?',
            [$req->intParam('id'), (int) $req->user['id']]
        );
        if (!$img) {
            throw HttpException::notFound();
        }
        return $img;
    }
}
