<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * How an account's automations behave: its time zone for showing and choosing send times, emailing invoices when
 * they are finalized, how far back missed recurring dates are still made, and which notifications to send.
 */
#[Fillable(['timezone', 'send_on_finalize', 'finalize_send_delay', 'catch_up_days', 'notify_review', 'notify_failures', 'notify_by_email'])]
class AutomationSetting extends Model
{
    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'send_on_finalize' => 'boolean',
            'finalize_send_delay' => 'integer',
            'catch_up_days' => 'integer',
            'notify_review' => 'boolean',
            'notify_failures' => 'boolean',
            'notify_by_email' => 'boolean',
        ];
    }

    /**
     * The settings an account has before it saves any (not stored).
     */
    public static function defaults(User $user): self
    {
        $settings = new self([
            'timezone' => 'UTC',
            'send_on_finalize' => false,
            'finalize_send_delay' => 10,
            'catch_up_days' => 30,
            'notify_review' => true,
            'notify_failures' => true,
            'notify_by_email' => false,
        ]);
        $settings->user_id = $user->id;

        return $settings;
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
