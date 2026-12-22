<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('invoice_number_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('prefix', 20)->default('INV');
            $table->string('separator', 3)->default('-');
            $table->string('segment', 16)->default('year');
            $table->unsignedTinyInteger('padding_length')->default(4);
            $table->string('suffix', 20)->nullable();
            $table->string('reset_period', 16)->default('never');
            $table->unsignedBigInteger('start_number')->default(1);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('invoice_number_settings');
    }
};
