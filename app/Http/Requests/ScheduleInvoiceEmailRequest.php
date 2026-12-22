<?php

namespace App\Http\Requests;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Validation\ValidationRule;

/**
 * Email an invoice later: everything SendInvoiceEmailRequest takes, plus when to send it. The time is a moment
 * with its offset (the browser sends it in the user's time zone) between a minute and a year from now.
 */
class ScheduleInvoiceEmailRequest extends SendInvoiceEmailRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [...parent::rules(), 'send_at' => self::sendAtRules()];
    }

    /**
     * @return list<string>
     */
    public static function sendAtRules(): array
    {
        return ['required', 'date', 'after:'.now()->addSeconds(30)->toIso8601String(), 'before:'.now()->addYear()->toIso8601String()];
    }

    public function sendAt(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->validated('send_at'))->utc()->startOfMinute();
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return ['send_at.after' => 'Choose a time in the future.', 'send_at.before' => 'Choose a time within the next year.'];
    }
}
