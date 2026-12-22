<?php

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database. Only reference data: accounts are created by signing up.
     */
    public function run(): void
    {
        $this->call(SystemTemplateSeeder::class);
    }
}
