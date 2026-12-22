<?php

namespace Database\Factories;

use App\Models\InvoiceEmailTemplate;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<InvoiceEmailTemplate>
 */
class InvoiceEmailTemplateFactory extends Factory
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
            'name' => fake()->unique()->words(2, true),
            'subject' => InvoiceEmailTemplate::STANDARD_SUBJECT,
            'body' => InvoiceEmailTemplate::STANDARD_BODY,
            'is_default' => false,
        ];
    }
}
