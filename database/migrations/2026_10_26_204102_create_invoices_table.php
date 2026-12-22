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
        Schema::create('invoices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('invoice_number', 64);
            $table->boolean('number_is_manual')->default(false);
            $table->string('status', 16)->default('draft');
            $table->string('title')->nullable();
            $table->date('invoice_date');
            $table->date('due_date')->nullable();
            $table->char('currency', 3);
            $table->unsignedTinyInteger('decimal_places')->default(2);
            $table->string('tax_mode', 16)->default('exclusive');
            $table->string('invoice_discount_type', 16)->nullable();
            $table->decimal('invoice_discount_value', 18, 4)->default(0);
            $table->string('discount_applies', 16)->default('before_tax');
            $table->json('extra_charges')->nullable();
            $table->json('sender_details');
            $table->json('recipient_details');
            $table->string('reference_number', 100)->nullable();
            $table->string('purchase_order_number', 100)->nullable();
            $table->string('payment_terms')->nullable();
            $table->text('introduction')->nullable();
            $table->text('notes')->nullable();
            $table->text('terms')->nullable();
            $table->text('payment_instructions')->nullable();
            $table->text('footer_text')->nullable();
            $table->json('hidden_fields')->nullable();
            $table->decimal('subtotal', 19, 4)->default(0);
            $table->decimal('discount_total', 19, 4)->default(0);
            $table->decimal('tax_total', 19, 4)->default(0);
            $table->decimal('extra_charges_total', 19, 4)->default(0);
            $table->decimal('grand_total', 19, 4)->default(0);
            $table->json('layout_config')->nullable();
            $table->unsignedSmallInteger('layout_version')->default(1);
            $table->foreignId('template_id')->nullable()->constrained('invoice_templates')->nullOnDelete();
            $table->foreignId('duplicated_from_id')->nullable()->constrained('invoices')->nullOnDelete();
            $table->unsignedInteger('lock_version')->default(1);
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['user_id', 'invoice_number']);
            $table->index(['user_id', 'updated_at']);
            $table->index(['user_id', 'invoice_date']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('invoices');
    }
};
