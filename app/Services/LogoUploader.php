<?php

namespace App\Services;

use App\Enums\AssetKind;
use App\Models\Asset;
use App\Models\User;
use enshrined\svgSanitize\Sanitizer;
use GdImage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Stores an uploaded logo on the private disk in a form that is safe to render and export:
 * PNG and JPEG images are decoded and re-encoded (dropping metadata and anything appended to the file) and
 * scaled down to the configured maximum; SVG files are rebuilt from an allow-list of elements and attributes
 * with every remote reference removed.
 */
class LogoUploader
{
    private const DISK = 'local';

    /**
     * Refuse images whose pixel count would make decoding them a memory risk.
     */
    private const MAX_PIXELS = 40_000_000;

    public function store(User $user, UploadedFile $file, AssetKind $kind = AssetKind::Logo): Asset
    {
        $contents = (string) file_get_contents($file->getRealPath());
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($contents) ?: '';

        [$bytes, $mimeType, $extension, $width, $height] = match (true) {
            $mime === 'image/png' => $this->reencode($contents, 'png'),
            $mime === 'image/jpeg' => $this->reencode($contents, 'jpeg'),
            $this->looksLikeSvg($mime, $contents) => $this->sanitizeSvg($contents),
            default => $this->reject('The logo must be a PNG, JPG or SVG image.'),
        };

        $path = "assets/{$user->id}/".Str::uuid().".{$extension}";
        Storage::disk(self::DISK)->put($path, $bytes);

        $asset = new Asset;
        $asset->forceFill([
            'user_id' => $user->id,
            'kind' => $kind,
            'disk' => self::DISK,
            'path' => $path,
            'mime_type' => $mimeType,
            'size' => strlen($bytes),
            'width' => $width,
            'height' => $height,
        ])->save();

        return $asset;
    }

    /**
     * @return array{string, string, string, int, int}
     */
    private function reencode(string $contents, string $format): array
    {
        $info = @getimagesizefromstring($contents);
        if ($info === false || $info[0] < 1 || $info[1] < 1) {
            $this->reject('This image could not be read. Try exporting it again as PNG or JPG.');
        }
        if ($info[0] * $info[1] > self::MAX_PIXELS) {
            $this->reject('This image is too large. Use an image under 40 megapixels.');
        }

        $image = @imagecreatefromstring($contents);
        if (! $image instanceof GdImage) {
            $this->reject('This image could not be read. Try exporting it again as PNG or JPG.');
        }

        $image = $this->fit($image, (int) config('invoices.logo_max_dimension'));

        ob_start();
        if ($format === 'png') {
            imagealphablending($image, false);
            imagesavealpha($image, true);
            imagepng($image, null, 6);
        } else {
            imagejpeg($image, null, 90);
        }
        $bytes = (string) ob_get_clean();

        return [$bytes, "image/{$format}", $format === 'png' ? 'png' : 'jpg', imagesx($image), imagesy($image)];
    }

    private function fit(GdImage $image, int $maxDimension): GdImage
    {
        $width = imagesx($image);
        $height = imagesy($image);
        $scale = min(1, $maxDimension / max($width, $height));
        if ($scale >= 1) {
            return $image;
        }

        $resized = imagecreatetruecolor(max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)));
        imagealphablending($resized, false);
        imagesavealpha($resized, true);
        imagefill($resized, 0, 0, imagecolorallocatealpha($resized, 0, 0, 0, 127));
        imagecopyresampled($resized, $image, 0, 0, 0, 0, imagesx($resized), imagesy($resized), $width, $height);

        return $resized;
    }

    private function looksLikeSvg(string $mime, string $contents): bool
    {
        return in_array($mime, ['image/svg+xml', 'text/xml', 'application/xml', 'text/plain', 'text/html'], true)
            && preg_match('/<svg[\s>]/i', $contents) === 1;
    }

    /**
     * @return array{string, string, string, null, null}
     */
    private function sanitizeSvg(string $contents): array
    {
        $sanitizer = new Sanitizer;
        $sanitizer->removeRemoteReferences(true);
        $sanitizer->minify(true);

        $clean = $sanitizer->sanitize($contents);
        if (! is_string($clean) || preg_match('/<svg[\s>]/i', $clean) !== 1) {
            $this->reject('This SVG could not be read safely. Try exporting it again, or upload a PNG.');
        }

        return [$clean, 'image/svg+xml', 'svg', null, null];
    }

    private function reject(string $message): never
    {
        throw ValidationException::withMessages(['logo' => $message]);
    }
}
