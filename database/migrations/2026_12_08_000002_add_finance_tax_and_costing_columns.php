<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            if (! Schema::hasColumn('transactions', 'subtotal_amount')) {
                $table->decimal('subtotal_amount', 15, 2)->default(0)->nullable()->after('notes');
            }
            if (! Schema::hasColumn('transactions', 'tax_rate')) {
                $table->decimal('tax_rate', 5, 2)->default(0)->nullable()->after('subtotal_amount');
            }
            if (! Schema::hasColumn('transactions', 'tax_amount')) {
                $table->decimal('tax_amount', 15, 2)->default(0)->nullable()->after('tax_rate');
            }
        });

        Schema::table('transaction_items', function (Blueprint $table) {
            $table->decimal('unit_price', 15, 2)->default(0)->change();
        });

        Schema::table('skus', function (Blueprint $table) {
            $table->decimal('base_cost', 15, 2)->default(0)->change();
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $cols = array_filter(
                ['subtotal_amount', 'tax_rate', 'tax_amount'],
                fn ($col) => Schema::hasColumn('transactions', $col)
            );
            if (! empty($cols)) {
                $table->dropColumn($cols);
            }
        });
    }
};

