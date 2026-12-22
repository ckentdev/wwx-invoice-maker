<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateAutomationSettingsRequest;
use App\Models\AutomationSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AutomationSettingController extends Controller
{
    /**
     * The account's automation settings. `saved` is false until they are first saved; the app then suggests the
     * browser's time zone instead of the stored default.
     */
    public function show(Request $request): JsonResponse
    {
        $settings = $request->user()->automationSetting()->first();

        return response()->json(['data' => $this->present($settings ?? AutomationSetting::defaults($request->user()), $settings !== null)]);
    }

    public function update(UpdateAutomationSettingsRequest $request): JsonResponse
    {
        $settings = $request->user()->automationSetting()->firstOrNew();
        $settings->fill($request->validated())->save();

        return response()->json(['data' => $this->present($settings, true)]);
    }

    /**
     * @return array<string, mixed>
     */
    private function present(AutomationSetting $settings, bool $saved): array
    {
        return [
            'timezone' => $settings->timezone,
            'send_on_finalize' => $settings->send_on_finalize,
            'finalize_send_delay' => $settings->finalize_send_delay,
            'catch_up_days' => $settings->catch_up_days,
            'notify_review' => $settings->notify_review,
            'notify_failures' => $settings->notify_failures,
            'notify_by_email' => $settings->notify_by_email,
            'saved' => $saved,
        ];
    }
}
