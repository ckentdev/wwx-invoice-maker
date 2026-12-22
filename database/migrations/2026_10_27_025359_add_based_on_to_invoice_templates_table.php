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
        Schema::table('invoice_templates', function (Blueprint $table) {
            // The built-in template a custom copy came from, so it can be restored to the original design.
            $table->string('based_on', 64)->nullable()->after('system_key');
            $table->unsignedSmallInteger('sort_order')->default(0)->after('based_on');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('invoice_templates', function (Blueprint $table) {
            $table->dropColumn(['based_on', 'sort_order']);
        });
    }
};
