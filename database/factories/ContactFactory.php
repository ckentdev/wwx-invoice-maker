<?php

namespace Database\Factories;

use App\Enums\ContactType;
use App\Models\Contact;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Contact>
 */
class ContactFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $first = fake()->firstName();
        $last = fake()->lastName();

        return [
            'user_id' => User::factory(),
            'contact_type' => ContactType::Individual,
            'first_name' => $first,
            'last_name' => $last,
            'display_name' => "{$first} {$last}",
            'billing_address' => ['line1' => fake()->streetAddress(), 'city' => fake()->city(), 'country' => 'Philippines'],
        ];
    }

    /**
     * Give the contact a primary email, kept in contact_emails as well, as ContactWriter does.
     */
    public function withEmail(?string $email = null): static
    {
        return $this->afterCreating(function (Contact $contact) use ($email): void {
            $address = $email ?? fake()->unique()->safeEmail();
            $contact->forceFill(['primary_email' => $address])->save();
            $contact->emails()->create(['email' => $address, 'is_primary' => true]);
        });
    }
}
