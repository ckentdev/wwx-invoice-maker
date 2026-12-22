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
        Schema::create('recurring_invoice_rules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('template_id')->nullable()->constrained('invoice_templates')->nullOnDelete();
            $table->foreignId('source_invoice_id')->nullable()->constrained('invoices')->nullOnDelete();
            $table->string('name', 120);
            // A versioned snapshot of the invoice content each run copies, so later edits to the source invoice,
            // the contact or the template never change what this schedule produces.
            $table->json('invoice_config');
            $table->unsignedSmallInteger('config_version')->default(1);
            $table->string('recurrence_type', 24);
            $table->unsignedSmallInteger('recurrence_interval')->default(1);
            $table->json('schedule_config');
            $table->string('timezone', 64);
            $table->date('start_at');
            $table->date('end_at')->nullable();
            $table->unsignedInteger('end_after_count')->nullable();
            $table->timestamp('next_run_at')->nullable();
            $table->timestamp('last_run_at')->nullable();
            $table->unsignedInteger('generated_count')->default(0);
            $table->boolean('auto_send')->default(false);
            $table->boolean('requires_approval')->default(false);
            $table->string('status', 16)->default('active');
            $table->timestamps();
            $table->softDeletes();

            $table->index(['status', 'next_run_at']);
            $table->index(['user_id', 'status']);
        });

        Schema::create('recurring_invoice_runs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('recurring_invoice_rule_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // The occurrence this run is for (UTC). One run per occurrence: a scheduler that runs twice, or two
            // schedulers at once, cannot create a second invoice for the same date.
            $table->timestamp('scheduled_for');
            $table->string('kind', 12)->default('scheduled');
            $table->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('email_delivery_id')->nullable()->constrained('invoice_email_deliveries')->nullOnDelete();
            $table->string('status', 16)->default('pending');
            $table->unsignedSmallInteger('attempt_count')->default(0);
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->string('error_message', 1000)->nullable();
            $table->string('note', 500)->nullable();
            $table->string('idempotency_key', 100)->unique();
            $table->timestamps();

            // Named explicitly: the generated name is longer than MySQL's 64-character limit.
            $table->unique(['recurring_invoice_rule_id', 'scheduled_for'], 'recurring_runs_rule_occurrence_unique');
            $table->index(['user_id', 'created_at']);
        });

        Schema::table('invoices', function (Blueprint $table) {
            $table->foreignId('recurring_rule_id')->nullable()->after('contact_id')->constrained('recurring_invoice_rules')->nullOnDelete();
            // At most one invoice per run, enforced by the database even if two workers race.
            $table->foreignId('recurring_run_id')->nullable()->unique()->after('recurring_rule_id')->constrained('recurring_invoice_runs')->nullOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            // Foreign key, then its unique index, then the column: the order both MySQL and SQLite accept.
            $table->dropForeign(['recurring_run_id']);
            $table->dropUnique(['recurring_run_id']);
            $table->dropColumn('recurring_run_id');
            $table->dropConstrainedForeignId('recurring_rule_id');
        });
        Schema::dropIfExists('recurring_invoice_runs');
        Schema::dropIfExists('recurring_invoice_rules');
    }
};
