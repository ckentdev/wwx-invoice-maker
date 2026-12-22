<?php

namespace Database\Factories;

use App\Models\Invoice;
use App\Models\InvoiceItem;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<InvoiceItem>
 */
class InvoiceItemFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'invoice_id' => Invoice::factory(),
            'position' => 0,
            'description' => fake()->sentence(4),
            'quantity' => fake()->numberBetween(1, 10),
            'unit' => 'pcs',
            'unit_price' => fake()->randomFloat(2, 5, 500),
            'tax_rate' => 0,
        ];
    }
}
