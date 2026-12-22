<?php

namespace Database\Factories;

use App\Models\InvoiceTemplate;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<InvoiceTemplate>
 */
class InvoiceTemplateFactory extends Factory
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
            'name' => fake()->words(2, true),
            'layout_config' => ['version' => 1],
        ];
    }

    /**
     * A built-in template: no owner, read-only for everyone.
     */
    public function system(): static
    {
        return $this->state(fn (array $attributes) => [
            'user_id' => null,
            'is_system' => true,
            'system_key' => fake()->unique()->slug(2),
        ]);
    }
}
