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
        Schema::create('account_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->char('default_currency', 3)->default('USD');
            $table->unsignedTinyInteger('default_decimal_places')->default(2);
            $table->string('default_tax_mode', 16)->default('exclusive');
            $table->decimal('default_tax_rate', 9, 4)->default(0);
            $table->unsignedSmallInteger('payment_terms_days')->default(30);
            $table->string('default_payment_terms')->nullable();
            $table->json('formatting')->nullable();
            $table->json('sender_details')->nullable();
            $table->text('default_notes')->nullable();
            $table->text('default_terms')->nullable();
            $table->text('default_payment_instructions')->nullable();
            $table->text('default_footer_text')->nullable();
            $table->string('duplicate_invoice_date', 16)->default('today');
            $table->string('duplicate_due_date', 16)->default('recalculate');
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('account_settings');
    }
};
