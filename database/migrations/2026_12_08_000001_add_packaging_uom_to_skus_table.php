<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('skus', function (Blueprint $table) {
            if (! Schema::hasColumn('skus', 'pack_qty')) {
                $table->integer('pack_qty')->default(1)->nullable()->after('unit_id');
            }
            if (! Schema::hasColumn('skus', 'inner_unit_id')) {
                $table->foreignId('inner_unit_id')
                    ->nullable()
                    ->after('pack_qty')
                    ->constrained('units')
                    ->nullOnDelete();
            }
        });
    }

    public function down(): void
    {
        Schema::table('skus', function (Blueprint $table) {
            if (Schema::hasColumn('skus', 'inner_unit_id')) {
                $table->dropConstrainedForeignId('inner_unit_id');
            }
            if (Schema::hasColumn('skus', 'pack_qty')) {
                $table->dropColumn('pack_qty');
            }
        });
    }
};

