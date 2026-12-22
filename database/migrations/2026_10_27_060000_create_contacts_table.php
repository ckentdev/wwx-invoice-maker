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
        Schema::create('contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('contact_type', 16)->default('individual');
            $table->string('first_name', 100)->nullable();
            $table->string('last_name', 100)->nullable();
            $table->string('company_name')->nullable();
            // Always set: what lists and pickers show, derived from the names when not given.
            $table->string('display_name');
            // Copy of the primary row in contact_emails, so lists can search and sort by it.
            $table->string('primary_email')->nullable();
            $table->string('phone', 50)->nullable();
            $table->json('billing_address')->nullable();
            $table->string('tax_id', 100)->nullable();
            $table->string('default_currency', 3)->nullable();
            $table->string('default_payment_terms')->nullable();
            $table->json('default_tax_settings')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['user_id', 'display_name']);
            $table->index(['user_id', 'primary_email']);
            $table->index(['user_id', 'company_name']);
        });

        Schema::create('contact_emails', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->string('email');
            $table->string('label', 50)->nullable();
            $table->boolean('is_primary')->default(false);
            $table->timestamps();

            $table->unique(['contact_id', 'email']);
            $table->index('email');
        });

        Schema::table('invoices', function (Blueprint $table) {
            // The contact an invoice was addressed to. The recipient itself is the snapshot in recipient_details,
            // so editing or deleting the contact never changes an issued invoice.
            $table->foreignId('contact_id')->nullable()->after('user_id')->constrained()->nullOnDelete();
            $table->index(['user_id', 'contact_id', 'invoice_date']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->dropIndex(['user_id', 'contact_id', 'invoice_date']);
            $table->dropConstrainedForeignId('contact_id');
        });
        Schema::dropIfExists('contact_emails');
        Schema::dropIfExists('contacts');
    }
};
