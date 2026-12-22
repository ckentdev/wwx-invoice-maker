<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class UpdateAutomationSettingsRequest extends FormRequest
{
    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'timezone' => ['required', 'string', 'timezone:all'],
            'send_on_finalize' => ['required', 'boolean'],
            'finalize_send_delay' => ['required', 'integer', 'between:0,1440'],
            'catch_up_days' => ['required', 'integer', 'between:1,365'],
            'notify_review' => ['required', 'boolean'],
            'notify_failures' => ['required', 'boolean'],
            'notify_by_email' => ['required', 'boolean'],
        ];
    }
}
