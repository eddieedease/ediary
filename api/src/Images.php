<?php
declare(strict_types=1);

namespace Ediary;

/**
 * Image storage. Files live in api/storage/uploads (blocked from direct web access by
 * .htaccess) and are only served through the authenticated /images/{id} endpoint.
 * Uploads are re-encoded with GD: that strips EXIF/GPS metadata, fixes phone rotation,
 * caps the size and creates a thumbnail.
 */
final class Images
{
    public const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
    private const MAX_DIMENSION = 2000;
    private const THUMB_DIMENSION = 480;
    private const ALLOWED = [
        'image/jpeg' => 'jpg',
        'image/png'  => 'png',
        'image/webp' => 'webp',
        'image/gif'  => 'gif',
    ];

    /** Normalise $_FILES['files'] (multiple) or $_FILES['file'] into a flat list. */
    public static function uploadedFiles(): array
    {
        $out = [];
        foreach (['files', 'file'] as $key) {
            if (!isset($_FILES[$key])) {
                continue;
            }
            $f = $_FILES[$key];
            if (is_array($f['name'])) {
                foreach ($f['name'] as $i => $name) {
                    $out[] = [
                        'name' => $name, 'tmp_name' => $f['tmp_name'][$i], 'error' => $f['error'][$i], 'size' => $f['size'][$i],
                    ];
                }
            } else {
                $out[] = $f;
            }
        }
        return $out;
    }

    public static function store(array $file, int $userId, int $entryId): array
    {
        if ($file['error'] === UPLOAD_ERR_INI_SIZE || $file['error'] === UPLOAD_ERR_FORM_SIZE || $file['size'] > self::MAX_UPLOAD_BYTES) {
            throw HttpException::badRequest('image.too_large');
        }
        if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
            throw HttpException::badRequest('image.upload_failed');
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($file['tmp_name']) ?: '';
        if (!isset(self::ALLOWED[$mime])) {
            throw HttpException::badRequest('image.unsupported_type');
        }
        if (!extension_loaded('gd')) {
            throw new HttpException(500, 'image.gd_missing');
        }

        $src = self::load($file['tmp_name'], $mime);
        if (!$src) {
            throw HttpException::badRequest('image.unreadable');
        }
        if ($mime === 'image/jpeg') {
            $src = self::autoRotate($src, $file['tmp_name']);
        }

        $dir = Config::storagePath('uploads/' . $userId . '/' . date('Y/m'));
        if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
            throw new HttpException(500, 'image.storage_not_writable');
        }
        // PNG/GIF keep transparency as PNG; everything else becomes JPEG (webp support varies on hosts).
        $keepPng = in_array($mime, ['image/png', 'image/gif'], true);
        $ext = $keepPng ? 'png' : 'jpg';
        $base = bin2hex(random_bytes(12));
        $rel = $userId . '/' . date('Y/m') . '/' . $base;

        $full = self::resize($src, self::MAX_DIMENSION);
        $thumb = self::resize($src, self::THUMB_DIMENSION);
        self::save($full, Config::storagePath("uploads/$rel.$ext"), $ext);
        self::save($thumb, Config::storagePath("uploads/{$rel}_t.$ext"), $ext);

        $data = [
            'entry_id'      => $entryId,
            'user_id'       => $userId,
            'filename'      => "$rel.$ext",
            'original_name' => mb_substr(basename((string) $file['name']), 0, 255),
            'mime'          => $ext === 'png' ? 'image/png' : 'image/jpeg',
            'width'         => imagesx($full),
            'height'        => imagesy($full),
            'size_bytes'    => (int) filesize(Config::storagePath("uploads/$rel.$ext")),
        ];
        $data['id'] = Database::insert('entry_images', $data);
        $data['caption'] = '';
        $data['created_at'] = date('Y-m-d H:i:s');
        return self::format($data);
    }

    public static function path(array $img, bool $thumb = false): string
    {
        $file = $img['filename'];
        if ($thumb) {
            $file = preg_replace('/\.(\w+)$/', '_t.$1', $file);
        }
        return Config::storagePath('uploads/' . $file);
    }

    public static function deleteFiles(array $img): void
    {
        foreach ([false, true] as $thumb) {
            $p = self::path($img, $thumb);
            if (is_file($p)) {
                @unlink($p);
            }
        }
    }

    public static function format(array $img): array
    {
        return [
            'id'            => (int) $img['id'],
            'entry_id'      => (int) $img['entry_id'],
            'original_name' => $img['original_name'],
            'mime'          => $img['mime'],
            'width'         => (int) $img['width'],
            'height'        => (int) $img['height'],
            'size_bytes'    => (int) $img['size_bytes'],
            'caption'       => $img['caption'] ?? '',
            'created_at'    => $img['created_at'] ?? null,
        ];
    }

    private static function load(string $path, string $mime): \GdImage|false
    {
        return match ($mime) {
            'image/jpeg' => @imagecreatefromjpeg($path),
            'image/png'  => @imagecreatefrompng($path),
            'image/webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($path) : false,
            'image/gif'  => @imagecreatefromgif($path),
            default      => false,
        };
    }

    private static function autoRotate(\GdImage $img, string $path): \GdImage
    {
        if (!function_exists('exif_read_data')) {
            return $img;
        }
        $exif = @exif_read_data($path);
        $angle = match ((int) ($exif['Orientation'] ?? 1)) {
            3 => 180, 6 => -90, 8 => 90, default => 0,
        };
        if ($angle !== 0) {
            $rotated = imagerotate($img, $angle, 0);
            return $rotated ?: $img;
        }
        return $img;
    }

    private static function resize(\GdImage $src, int $max): \GdImage
    {
        $w = imagesx($src);
        $h = imagesy($src);
        $scale = min(1, $max / max($w, $h));
        $nw = max(1, (int) round($w * $scale));
        $nh = max(1, (int) round($h * $scale));
        $dst = imagecreatetruecolor($nw, $nh);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
        imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
        return $dst;
    }

    private static function save(\GdImage $img, string $path, string $ext): void
    {
        $ok = $ext === 'png' ? imagepng($img, $path, 6) : self::saveJpeg($img, $path);
        if (!$ok) {
            throw new HttpException(500, 'image.storage_not_writable');
        }
    }

    private static function saveJpeg(\GdImage $img, string $path): bool
    {
        // Flatten transparency onto white for JPEG.
        $bg = imagecreatetruecolor(imagesx($img), imagesy($img));
        imagefill($bg, 0, 0, imagecolorallocate($bg, 255, 255, 255));
        imagecopy($bg, $img, 0, 0, 0, 0, imagesx($img), imagesy($img));
        imageinterlace($bg, true);
        return imagejpeg($bg, $path, 84);
    }
}
