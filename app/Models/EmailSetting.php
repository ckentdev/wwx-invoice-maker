<?php

namespace App\Models;

use App\Enums\EmailProvider;
use App\Enums\SmtpEncryption;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * How a user's invoice emails are sent. The SMTP password is encrypted at rest and hidden from serialization;
 * the API only ever reports whether one is set.
 */
#[Fillable(['provider', 'from_name', 'from_email', 'reply_to', 'smtp_host', 'smtp_port', 'smtp_encryption', 'smtp_username', 'smtp_password'])]
#[Hidden(['smtp_password'])]
class EmailSetting extends Model
{
    /**
     * Defaults for a user who has not saved settings yet.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'provider' => 'system',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'provider' => EmailProvider::class,
            'smtp_encryption' => SmtpEncryption::class,
            'smtp_port' => 'integer',
            'smtp_password' => 'encrypted',
            'last_tested_at' => 'datetime',
            'last_test_succeeded' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Whether emails can be sent with these settings: the system mailer always can; SMTP needs a server and a
     * from address.
     */
    public function isReady(): bool
    {
        return $this->provider === EmailProvider::System
            || ($this->smtp_host !== null && $this->smtp_port !== null && $this->from_email !== null);
    }
}
