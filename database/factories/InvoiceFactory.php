<?php

namespace Database\Factories;

use App\Enums\DiscountApplies;
use App\Enums\InvoiceStatus;
use App\Enums\TaxMode;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Invoice>
 */
class InvoiceFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $invoiceDate = fake()->dateTimeBetween('-3 months');

        return [
            'user_id' => User::factory(),
            'invoice_number' => 'INV-'.fake()->unique()->numerify('######'),
            'status' => InvoiceStatus::Draft,
            'title' => 'Invoice',
            'invoice_date' => $invoiceDate,
            'due_date' => (clone $invoiceDate)->modify('+30 days'),
            'currency' => 'USD',
            'decimal_places' => 2,
            'tax_mode' => TaxMode::Exclusive,
            'discount_applies' => DiscountApplies::BeforeTax,
            'sender_details' => [
                'name' => fake()->company(),
                'address' => fake()->address(),
                'email' => fake()->companyEmail(),
                'phone' => fake()->phoneNumber(),
            ],
            'recipient_details' => [
                'name' => fake()->name(),
                'company' => fake()->company(),
                'address' => fake()->address(),
                'email' => fake()->safeEmail(),
            ],
        ];
    }

    /**
     * Indicate that the invoice has been finalized.
     */
    public function finalized(): static
    {
        return $this->state(fn (array $attributes) => [
            'status' => InvoiceStatus::Finalized,
        ]);
    }
}
