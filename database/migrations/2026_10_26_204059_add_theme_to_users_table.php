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
        Schema::table('users', function (Blueprint $table) {
            $table->string('theme_brand', 16)->default('violet')->after('password');
            $table->string('theme_custom_color', 7)->nullable()->after('theme_brand');
            $table->string('theme_mode', 8)->default('system')->after('theme_custom_color');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['theme_brand', 'theme_custom_color', 'theme_mode']);
        });
    }
};
