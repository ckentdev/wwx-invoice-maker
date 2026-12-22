<?php

namespace Database\Factories;

use App\Enums\EmailDeliveryStatus;
use App\Models\Invoice;
use App\Models\InvoiceEmailDelivery;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<InvoiceEmailDelivery>
 */
class InvoiceEmailDeliveryFactory extends Factory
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
            'user_id' => fn (array $attributes): int => Invoice::findOrFail($attributes['invoice_id'])->user_id,
            'recipient_email' => fake()->safeEmail(),
            'subject' => 'Invoice INV-1',
            'rendered_body' => 'Hello',
            'attach_pdf' => true,
            'status' => EmailDeliveryStatus::Queued,
            'queued_at' => now(),
            'idempotency_key' => (string) Str::uuid(),
        ];
    }

    public function failed(string $error = 'The mail server refused the message.'): static
    {
        return $this->state(['status' => EmailDeliveryStatus::Failed, 'failed_at' => now(), 'attempt_count' => 1, 'last_error' => $error]);
    }
}
