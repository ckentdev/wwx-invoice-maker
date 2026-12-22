<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ThemeBrand;
use App\Http\Controllers\Controller;
use App\Http\Requests\UpdateAppearanceRequest;
use App\Http\Resources\UserResource;

class AppearanceController extends Controller
{
    /**
     * Save the signed-in user's interface theme.
     */
    public function update(UpdateAppearanceRequest $request): UserResource
    {
        $brand = $request->enum('brand', ThemeBrand::class);

        $request->user()->update([
            'theme_brand' => $brand,
            // A custom color is only kept while the custom brand is selected.
            'theme_custom_color' => $brand === ThemeBrand::Custom ? strtoupper($request->string('custom_color')->toString()) : null,
            'theme_mode' => $request->validated('mode'),
        ]);

        return UserResource::make($request->user());
    }
}
