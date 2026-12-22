<?php

namespace Database\Factories;

use App\Enums\StickyNoteColor;
use App\Models\StickyNote;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<StickyNote>
 */
class StickyNoteFactory extends Factory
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
            'title' => fake()->words(3, true),
            'body' => fake()->sentence(),
            'color' => StickyNoteColor::Yellow,
        ];
    }
}
