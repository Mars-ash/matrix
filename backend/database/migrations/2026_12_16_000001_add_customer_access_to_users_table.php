<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Customer accounts: a user with role "customer" sees only projects whose
 * `customer` matches its `customer_name`. Accounts can be switched off
 * without deleting them, and customer accounts may have no email.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('customer_name')->nullable()->after('role');
            $table->boolean('is_active')->default(true)->after('customer_name');
            $table->string('email')->nullable()->change();

            $table->index('customer_name');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['customer_name']);
            $table->dropColumn(['customer_name', 'is_active']);
        });
    }
};
