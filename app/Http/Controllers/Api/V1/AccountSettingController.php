<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateAccountSettingsRequest;
use App\Http\Resources\AccountSettingResource;
use App\Models\AccountSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AccountSettingController extends Controller
{
    /**
     * The signed-in user's invoice defaults (built-in defaults until they save their own).
     */
    public function show(Request $request): AccountSettingResource
    {
        return AccountSettingResource::make(AccountSetting::forUser($request->user()));
    }

    /**
     * Save the signed-in user's invoice defaults. Existing invoices keep their own values.
     */
    public function update(UpdateAccountSettingsRequest $request): JsonResponse
    {
        $settings = AccountSetting::forUser($request->user());
        $settings->fill($request->validated());
        $settings->formatting = [...AccountSetting::DEFAULT_FORMATTING, ...$request->validated('formatting', [])];
        $settings->sender_details = $request->validated('sender_details') ?? [];
        $settings->save();

        // The first save creates the row, but to the client this is still an update.
        return AccountSettingResource::make($settings)->response()->setStatusCode(200);
    }
}
