<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Phase 10: scheduled emails, review before sending, automation settings, the automation history and in-app
     * notifications.
     */
    public function up(): void
    {
        Schema::create('automation_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('timezone', 64)->default('UTC');
            $table->boolean('send_on_finalize')->default(false);
            $table->unsignedSmallInteger('finalize_send_delay')->default(10);
            $table->unsignedSmallInteger('catch_up_days')->default(30);
            $table->boolean('notify_review')->default(true);
            $table->boolean('notify_failures')->default(true);
            $table->boolean('notify_by_email')->default(false);
            $table->timestamps();
        });

        Schema::create('automation_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('type', 40);
            $table->string('outcome', 16);
            $table->foreignId('recurring_invoice_rule_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('recurring_invoice_run_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('invoice_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('email_delivery_id')->nullable()->constrained('invoice_email_deliveries')->nullOnDelete();
            $table->string('message', 500);
            $table->json('metadata')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['user_id', 'id']);
            $table->index(['user_id', 'outcome', 'id']);
        });

        Schema::table('invoice_email_deliveries', function (Blueprint $table) {
            $table->string('source', 16)->default('manual')->after('template_id');
            $table->text('subject_template')->nullable()->after('subject');
            $table->text('body_template')->nullable()->after('rendered_body');
            $table->string('invoice_status_before', 16)->nullable()->after('status');
            $table->index(['status', 'scheduled_at']);
        });

        Schema::table('recurring_invoice_runs', function (Blueprint $table) {
            $table->string('approval_status', 16)->nullable()->after('status');
            $table->timestamp('approved_at')->nullable()->after('approval_status');
            $table->index(['user_id', 'approval_status']);
        });

        Schema::create('notifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('type');
            $table->morphs('notifiable');
            $table->text('data');
            $table->timestamp('read_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notifications');
        Schema::table('recurring_invoice_runs', function (Blueprint $table) {
            $table->dropIndex(['user_id', 'approval_status']);
            $table->dropColumn(['approval_status', 'approved_at']);
        });
        Schema::table('invoice_email_deliveries', function (Blueprint $table) {
            $table->dropIndex(['status', 'scheduled_at']);
            $table->dropColumn(['source', 'subject_template', 'body_template', 'invoice_status_before']);
        });
        Schema::dropIfExists('automation_events');
        Schema::dropIfExists('automation_settings');
    }
};
