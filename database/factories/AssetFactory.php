<?php

namespace Database\Factories;

use App\Enums\AssetKind;
use App\Models\Asset;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Asset>
 */
class AssetFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'kind' => AssetKind::Logo,
            'disk' => 'local',
            'path' => 'assets/'.fake()->uuid().'.png',
            'mime_type' => 'image/png',
            'size' => 1024,
            'width' => 200,
            'height' => 80,
        ];
    }
}
