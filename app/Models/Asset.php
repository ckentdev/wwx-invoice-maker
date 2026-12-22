<?php

namespace App\Models;

use App\Enums\AssetKind;
use Database\Factories\AssetFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\URL;

/**
 * An uploaded image (a logo or signature) kept on a private disk. Browsers load it through a short-lived signed
 * URL because an <img> cannot send the API token.
 */
class Asset extends Model
{
    /** @use HasFactory<AssetFactory> */
    use HasFactory;

    public const URL_LIFETIME_MINUTES = 60;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'kind' => AssetKind::class,
            'size' => 'integer',
            'width' => 'integer',
            'height' => 'integer',
        ];
    }

    /**
     * A relative, signed URL so it works through the dev proxy and behind any API host.
     */
    public function temporaryUrl(): string
    {
        return URL::temporarySignedRoute(
            'v1.assets.file',
            now()->addMinutes(self::URL_LIFETIME_MINUTES),
            ['asset' => $this->id],
            absolute: false,
        );
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
