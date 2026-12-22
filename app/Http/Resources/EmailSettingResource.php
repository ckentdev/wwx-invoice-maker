<?php

namespace App\Http\Resources;

use App\Models\EmailSetting;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Email settings for the settings page. The SMTP password itself is never included, only whether one is saved.
 *
 * @mixin EmailSetting
 */
class EmailSettingResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'provider' => $this->provider,
            'from_name' => $this->from_name,
            'from_email' => $this->from_email,
            'reply_to' => $this->reply_to,
            'smtp_host' => $this->smtp_host,
            'smtp_port' => $this->smtp_port,
            'smtp_encryption' => $this->smtp_encryption,
            'smtp_username' => $this->smtp_username,
            'smtp_password_set' => filled($this->getAttributes()['smtp_password'] ?? null),
            'ready' => $this->isReady(),
            'system_from_address' => config('mail.from.address'),
            'last_tested_at' => $this->last_tested_at,
            'last_test_succeeded' => $this->last_test_succeeded,
            'last_test_error' => $this->last_test_error,
        ];
    }
}
