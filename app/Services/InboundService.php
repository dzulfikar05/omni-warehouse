<?php

namespace App\Services;

use App\Contracts\InboundContract;
use App\Models\InventoryStock;
use App\Models\Sku;
use App\Models\Tenant;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class InboundService implements InboundContract
{
    /**
     * Helper terpusat untuk mencari transaksi inbound secara konsisten
     * berdasarkan manifest_code (baik format TX-PO-... maupun UUID lokal).
     */
    private function findManifestTransaction(int $tenantId, string $manifestCode, bool $lock = false)
    {
        $cleanCode = trim($manifestCode);

        $query = DB::table('transactions')
            ->where('tenant_id', $tenantId)
            ->whereIn('transaction_type', ['IN', 'INBOUND'])
            ->where(function ($q) use ($cleanCode) {
                $q->where('local_uuid', $cleanCode);

                // Jika tabel transactions memiliki kolom transaction_code atau code, ikut dicari
                if (Schema::hasColumn('transactions', 'transaction_code')) {
                    $q->orWhere('transaction_code', $cleanCode);
                }
                if (Schema::hasColumn('transactions', 'code')) {
                    $q->orWhere('code', $cleanCode);
                }
            });

        if ($lock) {
            $query->lockForUpdate();
        }

        return $query->first();
    }

    /**
     * Helper terpusat untuk mengambil daftar lokasi rak milik tenant.
     */
    private function getTenantLocations(int $tenantId, ?int $warehouseId = null)
    {
        $query = DB::table('locations')
            ->join('warehouses', 'locations.warehouse_id', '=', 'warehouses.id')
            ->where('warehouses.tenant_id', $tenantId)
            ->select(
                'locations.id',
                'locations.rack_code',
                'locations.zone'
            );

        if ($warehouseId) {
            $query->where('locations.warehouse_id', $warehouseId);
        }

        if (Schema::hasColumn('locations', 'is_active')) {
            $query->where('locations.is_active', true);
        }

        return $query->orderBy('locations.rack_code')->get();
    }

    public function getInboundManifestsList(string $tenant_slug, array $filters = []): array
    {
        $tenant = Tenant::where('slug', $tenant_slug)->first();
        if (!$tenant) {
            return ['manifests' => [], 'statuses' => [], 'summary' => []];
        }

        $itemSummary = DB::table('transaction_items')
            ->select(
                'transaction_id',
                DB::raw('COUNT(DISTINCT sku_id) as total_skus'),
                DB::raw('COALESCE(SUM(quantity), 0) as total_units')
            )
            ->groupBy('transaction_id');

        $baseQuery = DB::table('transactions')
            ->where('transactions.tenant_id', $tenant->id)
            ->whereIn('transactions.transaction_type', ['IN', 'INBOUND']);

        $statuses = (clone $baseQuery)
            ->whereNotNull('transactions.status')
            ->distinct()
            ->orderBy('transactions.status')
            ->pluck('transactions.status')
            ->map(fn($status) => strtoupper($status))
            ->values()
            ->all();

        $summary = (clone $baseQuery)
            ->leftJoinSub($itemSummary, 'item_summary', 'transactions.id', '=', 'item_summary.transaction_id')
            ->selectRaw("
                COUNT(*) as total,
                SUM(CASE WHEN UPPER(transactions.status) IN ('PENDING', 'DRAFT', 'RECEIVING', 'ON_HOLD', 'HOLD') THEN 1 ELSE 0 END) as pending,
                SUM(CASE WHEN UPPER(transactions.status) IN ('COMPLETED', 'COMMITTED', 'CLOSED', 'SUCCESS') THEN 1 ELSE 0 END) as completed,
                COALESCE(SUM(item_summary.total_units), 0) as total_units
            ")
            ->first();

        $query = (clone $baseQuery)
            ->leftJoin('suppliers', function ($join) use ($tenant) {
                $join->on('transactions.supplier_id', '=', 'suppliers.id')
                    ->where('suppliers.tenant_id', $tenant->id);
            })
            ->leftJoin('users', function ($join) use ($tenant) {
                $join->on('transactions.user_id', '=', 'users.id')
                    ->where('users.tenant_id', $tenant->id);
            })
            ->leftJoin('warehouses', function ($join) use ($tenant) {
                $join->on('transactions.warehouse_id', '=', 'warehouses.id')
                    ->where('warehouses.tenant_id', $tenant->id);
            })
            ->leftJoinSub($itemSummary, 'item_summary', 'transactions.id', '=', 'item_summary.transaction_id')
            ->select(
                'transactions.local_uuid as manifest_code',
                'transactions.status',
                'suppliers.name as supplier_name',
                'warehouses.name as warehouse_name',
                'users.name as created_by',
                'transactions.created_at',
                DB::raw('COALESCE(item_summary.total_skus, 0) as total_skus'),
                DB::raw('COALESCE(item_summary.total_units, 0) as total_units')
            );

        if (isset($filters['search']) && $filters['search'] !== '') {
            $search = trim($filters['search']);
            $query->where(function ($searchQuery) use ($search, $tenant) {
                $searchQuery
                    ->where('transactions.local_uuid', 'like', "%{$search}%")
                    ->orWhereExists(function ($itemQuery) use ($search, $tenant) {
                        $itemQuery->selectRaw('1')
                            ->from('transaction_items')
                            ->join('skus', 'transaction_items.sku_id', '=', 'skus.id')
                            ->join('products', 'skus.product_id', '=', 'products.id')
                            ->whereColumn('transaction_items.transaction_id', 'transactions.id')
                            ->where('products.tenant_id', $tenant->id)
                            ->where(function ($sq) use ($search) {
                                $sq->where('skus.sku_code', 'like', "%{$search}%")
                                    ->orWhere('skus.barcode', 'like', "%{$search}%");
                            });
                    });
            });
        }

        if (!empty($filters['date_from'])) {
            $query->whereDate('transactions.created_at', '>=', $filters['date_from']);
        }
        if (!empty($filters['date_to'])) {
            $query->whereDate('transactions.created_at', '<=', $filters['date_to']);
        }
        if (!empty($filters['status'])) {
            $query->whereRaw('UPPER(transactions.status) = ?', [strtoupper($filters['status'])]);
        }
        if (!empty($filters['supplier_id'])) {
            $query->where('transactions.supplier_id', $filters['supplier_id']);
        }

        return [
            'manifests' => $query
                ->orderByDesc('transactions.created_at')
                ->paginate(10)
                ->withQueryString()
                ->through(fn($manifest) => [
                    'manifest_code' => $manifest->manifest_code,
                    'po_number' => $manifest->manifest_code,
                    'status' => strtoupper($manifest->status),
                    'supplier_name' => $manifest->supplier_name ?? '-',
                    'created_by' => $manifest->created_by ?? '-',
                    'created_at' => $manifest->created_at,
                    'total_skus' => (int) $manifest->total_skus,
                    'total_units' => (int) $manifest->total_units,
                ]),
            'statuses' => $statuses,
            'summary' => [
                'total' => (int) ($summary->total ?? 0),
                'pending' => (int) ($summary->pending ?? 0),
                'completed' => (int) ($summary->completed ?? 0),
                'total_units' => (int) ($summary->total_units ?? 0),
            ],
        ];
    }

    public function createManifest(string $tenant_slug, array $data, int $userId): array
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $incomingUuid = !empty($data['local_uuid']) ? trim($data['local_uuid']) : null;

        return DB::transaction(function () use ($tenant, $data, $userId, $incomingUuid) {
            if ($incomingUuid) {
                $existing = $this->findManifestTransaction($tenant->id, $incomingUuid);

                if ($existing) {
                    return [
                        'manifest_code'  => $existing->local_uuid,
                        'already_synced' => true,
                    ];
                }
            }

            $manifestCode = $incomingUuid ?? ('TX-INB-' . strtoupper(Str::random(8)));

            $taxRate = isset($data['tax_rate']) ? (float) $data['tax_rate'] : 0.0;

            $transactionId = DB::table('transactions')->insertGetId([
                'tenant_id'        => $tenant->id,
                'user_id'          => $userId,
                'supplier_id'      => $data['supplier_id'] ?? null,
                'warehouse_id'     => $data['warehouse_id'] ?? null,
                'local_uuid'       => $manifestCode,
                'status'           => 'DRAFT',
                'sync_status'      => 'SYNCED',
                'transaction_type' => 'INBOUND',
                'subtotal_amount'  => 0,
                'tax_rate'         => $taxRate,
                'tax_amount'       => 0,
                'created_by'       => $userId,
                'created_at'       => now(),
                'updated_at'       => now(),
            ]);

            $poSubtotal = 0;

            if (!empty($data['items']) && is_array($data['items'])) {
                foreach ($data['items'] as $item) {
                    $skuId = $item['sku_id'] ?? $item['product_id'] ?? null;
                    $quantity = (int) ($item['po_qty'] ?? $item['expected_qty'] ?? 1);

                    if (!$skuId) {
                        continue;
                    }

                    $skuModel = Sku::find($skuId);
                    $unitPrice = (isset($item['unit_price']) && $item['unit_price'] !== '' && $item['unit_price'] !== null)
                        ? (float) $item['unit_price']
                        : (float) ($skuModel?->base_cost ?? 0);

                    $poSubtotal += ($quantity * $unitPrice);

                    DB::table('transaction_items')->insert([
                        'transaction_id' => $transactionId,
                        'sku_id'         => $skuId,
                        'quantity'       => $quantity,
                        'unit_price'     => round($unitPrice, 2),
                        'good_qty'       => 0,
                        'damaged_qty'    => 0,
                        'created_by'     => $userId,
                        'created_at'     => now(),
                        'updated_at'     => now(),
                    ]);
                }
            }

            $poTaxAmount = round($poSubtotal * ($taxRate / 100), 2);
            DB::table('transactions')
                ->where('id', $transactionId)
                ->update([
                    'subtotal_amount' => round($poSubtotal, 2),
                    'tax_amount'      => $poTaxAmount,
                ]);

            return [
                'manifest_code'  => $manifestCode,
                'already_synced' => false,
            ];
        });
    }

    public function createManifestFromPo(string $tenant_slug, array $data, int $userId): array
    {
        return $this->createManifest($tenant_slug, $data, $userId);
    }

    public function getManifestDetail(string $tenant_slug, string $manifest_code): array
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $cleanCode = trim($manifest_code);

        $transaction = DB::table('transactions')
            ->where('transactions.tenant_id', $tenant->id)
            ->whereIn('transactions.transaction_type', ['IN', 'INBOUND'])
            ->where(function ($q) use ($cleanCode) {
                $q->where('transactions.local_uuid', $cleanCode);
                if (Schema::hasColumn('transactions', 'transaction_code')) {
                    $q->orWhere('transactions.transaction_code', $cleanCode);
                }
                if (Schema::hasColumn('transactions', 'code')) {
                    $q->orWhere('transactions.code', $cleanCode);
                }
            })
            ->leftJoin('suppliers', 'transactions.supplier_id', '=', 'suppliers.id')
            ->leftJoin('users', 'transactions.user_id', '=', 'users.id')
            ->leftJoin('warehouses', 'transactions.warehouse_id', '=', 'warehouses.id')
            ->select(
                'transactions.*',
                'suppliers.name as supplier_name',
                'warehouses.name as warehouse_name',
                'users.name as operator_name'
            )
            ->first();

        if (!$transaction) {
            abort(404, "Manifest inbound '{$cleanCode}' tidak ditemukan.");
        }

        // Pastikan satu sumber kebenaran untuk kode manifes yang dikembalikan ke client
        $resolvedManifestCode = $transaction->local_uuid;

        $rawItems = DB::table('transaction_items')
            ->where('transaction_items.transaction_id', $transaction->id)
            ->join('skus', 'transaction_items.sku_id', '=', 'skus.id')
            ->join('products', 'skus.product_id', '=', 'products.id')
            ->leftJoin('units', 'skus.unit_id', '=', 'units.id')
            ->leftJoin('categories', 'products.category_id', '=', 'categories.id')
            ->leftJoin('locations', 'transaction_items.to_location_id', '=', 'locations.id')
            ->select(
                'transaction_items.*',
                'skus.sku_code as sku',
                'skus.barcode',
                'products.name as product_name',
                'categories.name as category',
                'units.symbol as unit',
                'locations.rack_code as target_rack'
            )
            ->get();

        $items = $rawItems->map(function ($item) {
            $poQty = (int) $item->quantity;
            $goodQty = (int) ($item->good_qty ?? 0);
            $damagedQty = (int) ($item->damaged_qty ?? 0);
            $scanned = $goodQty + $damagedQty;

            $status = 'pending';
            $statusLabel = 'Menunggu Scan';

            if ($damagedQty > 0) {
                $status = 'issue';
                $statusLabel = 'Ada Selisih / BAP';
            } elseif ($goodQty >= $poQty && $poQty > 0) {
                $status = 'valid';
                $statusLabel = 'Sesuai / Valid';
            } elseif ($scanned > 0) {
                $status = 'process';
                $statusLabel = 'Proses Scan';
            }

            $unitPrice = (float) ($item->unit_price ?? 0);
            $effectiveQty = $goodQty > 0 ? $goodQty : $poQty;

            return [
                'id' => (int) $item->id,
                'sku_id' => (int) $item->sku_id,
                'sku' => $item->sku,
                'barcode' => $item->barcode ?? $item->sku,
                'product_name' => $item->product_name,
                'category' => $item->category ?? 'General',
                'po_qty' => $poQty,
                'expected_qty' => $poQty,
                'good_qty' => $goodQty,
                'damaged_qty' => $damagedQty,
                'unit_price' => $unitPrice,
                'line_total' => round($effectiveQty * $unitPrice, 2),
                'damaged_value' => round($damagedQty * $unitPrice, 2),
                'unit' => $item->unit ?? 'Pcs',
                'target_rack' => $item->target_rack, // Biarkan null jika belum dialokasi agar Flutter tahu belum dipilih
                'damage_note' => $item->damage_note ?? '',
                'status' => $status,
                'status_label' => $statusLabel,
            ];
        })->toArray();

        $totalPo = array_sum(array_column($items, 'po_qty'));
        $totalGood = array_sum(array_column($items, 'good_qty'));
        $totalDamaged = array_sum(array_column($items, 'damaged_qty'));
        $computedSubtotal = array_sum(array_column($items, 'line_total'));
        $damagedValue = array_sum(array_column($items, 'damaged_value'));
        $taxRate = (float) ($transaction->tax_rate ?? 0);
        $subtotalAmount = (float) (($transaction->subtotal_amount ?? 0) > 0 ? $transaction->subtotal_amount : $computedSubtotal);
        $taxAmount = (float) (($transaction->tax_amount ?? 0) > 0 ? $transaction->tax_amount : round($subtotalAmount * ($taxRate / 100), 2));

        // Sertakan daftar lokasi rak terfilter sesuai gudang tujuan agar Flutter/Web konsisten
        $locations = $this->getTenantLocations($tenant->id, $transaction->warehouse_id ?? null)->map(function ($loc) {
            $currentStock = DB::table('inventory_stocks')
                ->where('location_id', $loc->id)
                ->sum('quantity');

            return [
                'id' => (int) $loc->id,
                'rack_code' => $loc->rack_code,
                'zone' => $loc->zone,
                'stock_quantity' => (int) $currentStock,
            ];
        })->toArray();

        return [
            'manifest' => [
                'manifest_code' => $resolvedManifestCode,
                'po_number' => $resolvedManifestCode,
                'status' => strtoupper($transaction->status),
                'supplier_id' => (int) ($transaction->supplier_id ?? 0),
                'supplier_name' => $transaction->supplier_name ?? '-',
                'warehouse_id' => (int) ($transaction->warehouse_id ?? 0),
                'warehouse_name' => $transaction->warehouse_name ?? $tenant->name,
                'operator_name' => $transaction->operator_name ?? 'Operator',
                'total_skus' => count($items),
                'total_units' => $totalPo,
                'total_po_units' => $totalPo,
                'good_units' => $totalGood,
                'damaged_units' => $totalDamaged,
                'subtotal_amount' => round($subtotalAmount, 2),
                'tax_rate' => $taxRate,
                'tax_amount' => round($taxAmount, 2),
                'grand_total' => round($subtotalAmount + $taxAmount, 2),
                'damaged_value' => round($damagedValue, 2),
                'progress_percentage' => $totalPo > 0 ? round((($totalGood + $totalDamaged) / $totalPo) * 100, 1) : 0,
            ],
            'items' => $items,
            'available_locations' => $locations,
        ];
    }

    public function verifyBarcode(string $tenant_slug, string $manifest_code, string $barcode): array
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $cleanBarcode = trim($barcode);

        return DB::transaction(function () use ($tenant, $manifest_code, $cleanBarcode) {
            $transaction = $this->findManifestTransaction($tenant->id, $manifest_code, true);

            if (!$transaction) {
                return ['success' => false, 'message' => "Manifest '{$manifest_code}' tidak ditemukan."];
            }

            $currentStatus = strtoupper($transaction->status);
            if (in_array($currentStatus, ['COMMITTED', 'CLOSED', 'CANCELLED'])) {
                return ['success' => false, 'message' => "Inbound dikunci dengan status '{$currentStatus}'."];
            }

            $sku = DB::table('skus')
                ->join('products', 'skus.product_id', '=', 'products.id')
                ->where('products.tenant_id', $tenant->id)
                ->where(function ($q) use ($cleanBarcode) {
                    $q->where('skus.barcode', $cleanBarcode)
                        ->orWhere('skus.sku_code', $cleanBarcode);
                })
                ->select('skus.id', 'skus.sku_code')
                ->first();

            if (!$sku) {
                return ['success' => false, 'message' => "Barcode/SKU '{$cleanBarcode}' tidak terdaftar!"];
            }

            $item = DB::table('transaction_items')
                ->where('transaction_id', $transaction->id)
                ->where('sku_id', $sku->id)
                ->lockForUpdate()
                ->first();

            if (!$item) {
                return ['success' => false, 'message' => "SKU '{$sku->sku_code}' tidak terdaftar dalam manifest ini!"];
            }

            $goodQtyCurrent = (int) ($item->good_qty ?? 0);
            $poQuantity = (int) $item->quantity;

            if ($goodQtyCurrent >= $poQuantity) {
                return [
                    'success' => false,
                    'message' => "Item '{$sku->sku_code}' sudah tervalidasi lengkap ({$goodQtyCurrent}/{$poQuantity} unit).",
                ];
            }

            DB::table('transaction_items')
                ->where('id', $item->id)
                ->update([
                    'good_qty' => $goodQtyCurrent + 1,
                    'updated_at' => now(),
                ]);

            if (in_array($currentStatus, ['DRAFT', 'PENDING'])) {
                DB::table('transactions')
                    ->where('id', $transaction->id)
                    ->update(['status' => 'RECEIVING', 'updated_at' => now()]);
            }

            return [
                'success' => true,
                'message' => "Berhasil scan SKU '{$sku->sku_code}' (+1 Unit).",
            ];
        });
    }

    public function updatePutawayAllocation(string $tenant_slug, array $data): array
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        $item = DB::table('transaction_items')
            ->join('transactions', 'transaction_items.transaction_id', '=', 'transactions.id')
            ->where('transactions.tenant_id', $tenant->id)
            ->where('transaction_items.id', $data['item_id'])
            ->select('transaction_items.id', 'transactions.id as transaction_id', 'transactions.status')
            ->first();

        if (!$item) {
            abort(404, 'Item inbound tidak ditemukan pada tenant ini.');
        }

        if (in_array(strtoupper($item->status), ['COMMITTED', 'CLOSED', 'CANCELLED'])) {
            abort(422, 'Manifest sudah final/dibatalkan dan tidak dapat diubah.');
        }

        $location = DB::table('locations')
            ->join('warehouses', 'locations.warehouse_id', '=', 'warehouses.id')
            ->where('warehouses.tenant_id', $tenant->id)
            ->where('locations.rack_code', trim($data['target_rack']))
            ->select('locations.id')
            ->first();

        if (!$location) {
            abort(422, "Lokasi rak '{$data['target_rack']}' tidak ditemukan.");
        }

        DB::transaction(function () use ($item, $location, $data) {
            DB::table('transaction_items')
                ->where('id', $item->id)
                ->update([
                    'to_location_id' => $location->id,
                    'good_qty'       => $data['good_qty'] ?? 0,
                    'damaged_qty'    => $data['damaged_qty'] ?? 0,
                    'damage_note'    => $data['damage_note'] ?? null,
                    'updated_at'     => now(),
                ]);

            if (in_array(strtoupper($item->status), ['DRAFT', 'PENDING'])) {
                DB::table('transactions')
                    ->where('id', $item->transaction_id)
                    ->update(['status' => 'RECEIVING', 'updated_at' => now()]);
            }
        });

        return ['success' => true, 'message' => 'Alokasi rak dan fisik berhasil diperbarui.'];
    }

    public function commitInbound(string $tenant_slug, string $manifest_code): bool
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        return DB::transaction(function () use ($tenant, $manifest_code) {
            $transaction = $this->findManifestTransaction($tenant->id, $manifest_code, true);

            if (!$transaction) {
                abort(404, "Manifest '{$manifest_code}' tidak ditemukan saat commit.");
            }

            // Idempotency guard: cegah penambahan stok ganda jika client melakukan retry akibat timeout
            if (strtoupper($transaction->status) === 'COMMITTED') {
                return true;
            }
            if (strtoupper($transaction->status) === 'CANCELLED') {
                abort(422, 'Manifest telah dibatalkan dan tidak dapat di-commit.');
            }

            $items = DB::table('transaction_items')
                ->where('transaction_id', $transaction->id)
                ->lockForUpdate()
                ->get();

            // Validasi bisnis: pastikan item yang memiliki good_qty > 0 sudah dialokasikan ke rak
            foreach ($items as $item) {
                $goodQty = (int) ($item->good_qty ?? 0);
                if ($goodQty > 0 && !$item->to_location_id) {
                    abort(422, 'Terdapat item dengan jumlah baik > 0 yang belum dialokasikan ke lokasi rak.');
                }
            }

            $committedSubtotal = 0.0;

            foreach ($items as $item) {
                $goodQty = (int) ($item->good_qty ?? 0);
                if ($goodQty > 0 && $item->to_location_id) {
                    $sku = Sku::where('id', $item->sku_id)->lockForUpdate()->first();
                    $oldStock = (float) DB::table('inventory_stocks')
                        ->where('sku_id', $item->sku_id)
                        ->sum('quantity');
                    $oldCost = (float) ($sku?->base_cost ?? 0);
                    $incomingUnitCost = (float) (($item->unit_price ?? 0) > 0 ? $item->unit_price : $oldCost);

                    // Moving Weighted Average Cost (PSAK 14): murni berdasarkan harga DPP (tanpa PPN)
                    $newTotalQty = $oldStock + $goodQty;
                    if ($sku && $newTotalQty > 0 && $incomingUnitCost > 0) {
                        $newWeightedCost = (($oldStock * $oldCost) + ($goodQty * $incomingUnitCost)) / $newTotalQty;
                        $sku->base_cost = round($newWeightedCost, 2);
                    }

                    // Simpan snapshot unit_price jika sebelumnya kosong (misal dari dokumen lama)
                    if ((float) ($item->unit_price ?? 0) <= 0 && $incomingUnitCost > 0) {
                        DB::table('transaction_items')
                            ->where('id', $item->id)
                            ->update(['unit_price' => round($incomingUnitCost, 2)]);
                    }

                    $committedSubtotal += ($goodQty * $incomingUnitCost);

                    $stock = InventoryStock::firstOrNew([
                        'sku_id'       => $item->sku_id,
                        'location_id'  => $item->to_location_id,
                        'batch_number' => $item->batch_number ?? 'DEFAULT',
                    ]);

                    $stock->quantity = ($stock->quantity ?? 0) + $goodQty;
                    $stock->created_by = $transaction->user_id;
                    $stock->save();

                    if ($sku) {
                        $sku->current_stock = (float) ($sku->current_stock ?? 0) + $goodQty;
                        $sku->save();
                    }
                }
            }

            $taxRate = (float) ($transaction->tax_rate ?? 0);
            $finalTaxAmount = round($committedSubtotal * ($taxRate / 100), 2);

            DB::table('transactions')
                ->where('id', $transaction->id)
                ->update([
                    'status'          => 'COMMITTED',
                    'sync_status'     => 'SYNCED',
                    'subtotal_amount' => round($committedSubtotal, 2),
                    'tax_amount'      => $finalTaxAmount,
                    'updated_at'      => now(),
                ]);

            return true;
        });
    }

    public function holdInbound(string $tenant_slug, string $manifest_code, ?string $reason = 'Hold by Operator'): bool
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $transaction = $this->findManifestTransaction($tenant->id, $manifest_code);

        if (!$transaction) {
            return false;
        }

        return DB::table('transactions')
            ->where('id', $transaction->id)
            ->update([
                'status'     => 'ON_HOLD',
                'updated_at' => now(),
            ]) > 0;
    }

    public function resumeInbound(string $tenant_slug, string $manifest_code): bool
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $transaction = $this->findManifestTransaction($tenant->id, $manifest_code);

        if (!$transaction) {
            return false;
        }

        return DB::table('transactions')
            ->where('id', $transaction->id)
            ->update([
                'status'     => 'RECEIVING',
                'updated_at' => now(),
            ]) > 0;
    }

    public function holdInboundSession(string $tenant_slug, string $manifest_code, ?string $reason = 'Penundaan Operator'): bool
    {
        return $this->holdInbound($tenant_slug, $manifest_code, $reason);
    }

    public function resumeInboundSession(string $tenant_slug, string $manifest_code): bool
    {
        return $this->resumeInbound($tenant_slug, $manifest_code);
    }

    public function cancelInboundSession(string $tenant_slug, string $manifest_code, ?string $reason = null): bool
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        return DB::transaction(function () use ($tenant, $manifest_code, $reason) {
            $transaction = $this->findManifestTransaction($tenant->id, $manifest_code, true);

            if (!$transaction) {
                abort(404, "Manifest inbound '{$manifest_code}' tidak ditemukan.");
            }

            $status = strtoupper((string) $transaction->status);
            if (in_array($status, ['COMMITTED', 'CLOSED', 'COMPLETED'])) {
                abort(422, 'Manifest yang sudah di-commit tidak dapat dibatalkan.');
            }
            if ($status === 'CANCELLED') {
                return true;
            }

            $existingNotes = trim((string) ($transaction->notes ?? ''));
            $cancelNote = 'Dibatalkan: ' . (trim((string) $reason) ?: 'Dibatalkan oleh admin');
            $combinedNotes = $existingNotes !== '' ? "{$existingNotes} | {$cancelNote}" : $cancelNote;

            return DB::table('transactions')
                ->where('id', $transaction->id)
                ->update([
                    'status'     => 'CANCELLED',
                    'notes'      => $combinedNotes,
                    'updated_at' => now(),
                ]) > 0;
        });
    }

    public function syncOfflineManifest(string $tenant_slug, array $payload, int $userId): array
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $incomingCode = trim($payload['manifest_code'] ?? $payload['local_uuid'] ?? '');
        if ($incomingCode === '') {
            abort(422, 'manifest_code atau local_uuid wajib diisi saat sinkronisasi.');
        }

        $shouldCommit = (bool) ($payload['should_commit'] ?? false);

        return DB::transaction(function () use ($tenant_slug, $tenant, $payload, $incomingCode, $shouldCommit) {
            $transaction = $this->findManifestTransaction($tenant->id, $incomingCode, true);

            if (!$transaction) {
                abort(404, "Manifest inbound '{$incomingCode}' tidak ditemukan.");
            }

            if (strtoupper($transaction->status) === 'COMMITTED') {
                return [
                    'manifest_code'  => $transaction->local_uuid,
                    'status'         => 'COMMITTED',
                    'already_synced' => true,
                    'message'        => 'Data offline inbound sudah ter-commit sebelumnya.',
                ];
            }

            $transactionId = $transaction->id;
            $persistedCode = $transaction->local_uuid;
            DB::table('transactions')
                ->where('id', $transactionId)
                ->update([
                    'status'      => 'RECEIVING',
                    'sync_status' => 'SYNCED',
                    'updated_at'  => now(),
                ]);

            $rackMap = $this->getTenantLocations($tenant->id)->pluck('id', 'rack_code');

            foreach ($payload['items'] as $index => $itemData) {
                $skuId = (int) $itemData['sku_id'];
                $skuBelongsToTenant = DB::table('skus')
                    ->join('products', 'skus.product_id', '=', 'products.id')
                    ->where('skus.id', $skuId)
                    ->where('products.tenant_id', $tenant->id)
                    ->exists();
                if (!$skuBelongsToTenant) {
                    throw ValidationException::withMessages([
                        "items.{$index}.sku_id" => 'SKU tidak terdaftar pada tenant ini.',
                    ]);
                }

                $goodQty = (int) ($itemData['good_qty'] ?? 0);
                $damagedQty = (int) ($itemData['damaged_qty'] ?? 0);
                $targetRack = isset($itemData['target_rack']) ? trim((string) $itemData['target_rack']) : null;
                $toLocationId = $targetRack ? ($rackMap[$targetRack] ?? null) : null;

                $existingItem = DB::table('transaction_items')
                    ->where('transaction_id', $transactionId)
                    ->where('sku_id', $skuId)
                    ->lockForUpdate()
                    ->first();

                if (!$existingItem) {
                    throw ValidationException::withMessages([
                        "items.{$index}.sku_id" => 'SKU tidak termasuk dalam manifest inbound ini.',
                    ]);
                }

                DB::table('transaction_items')
                    ->where('id', $existingItem->id)
                    ->update([
                        'to_location_id' => $toLocationId ?? $existingItem->to_location_id,
                        'good_qty'       => $goodQty,
                        'damaged_qty'    => $damagedQty,
                        'damage_note'    => $itemData['damage_note'] ?? $existingItem->damage_note,
                        'updated_at'     => now(),
                    ]);
            }

            if ($shouldCommit) {
                $this->commitInbound($tenant_slug, $persistedCode);
            }

            return [
                'manifest_code'  => $persistedCode,
                'status'         => $shouldCommit ? 'COMMITTED' : 'RECEIVING',
                'already_synced' => false,
                'message'        => 'Sinkronisasi transaksi inbound offline berhasil.',
            ];
        });
    }
}
