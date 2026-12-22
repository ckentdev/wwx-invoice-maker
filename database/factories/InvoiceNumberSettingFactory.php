<?php

namespace Database\Factories;

use App\Enums\NumberResetPeriod;
use App\Enums\NumberSegment;
use App\Models\InvoiceNumberSetting;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<InvoiceNumberSetting>
 */
class InvoiceNumberSettingFactory extends Factory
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
            'prefix' => 'INV',
            'separator' => '-',
            'segment' => NumberSegment::Year,
            'padding_length' => 4,
            'reset_period' => NumberResetPeriod::Never,
            'start_number' => 1,
        ];
    }
}
