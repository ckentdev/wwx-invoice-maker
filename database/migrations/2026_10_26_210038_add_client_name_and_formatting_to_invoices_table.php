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
        Schema::table('invoices', function (Blueprint $table) {
            // Copied from recipient_details on save so the list can search and sort by client.
            $table->string('client_name')->default('')->after('recipient_details');
            $table->json('formatting')->nullable()->after('decimal_places');

            $table->index(['user_id', 'client_name']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->dropIndex(['user_id', 'client_name']);
            $table->dropColumn(['client_name', 'formatting']);
        });
    }
};
