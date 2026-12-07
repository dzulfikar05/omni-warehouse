<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Jobs\ExportInboundOutboundExcelJob;
use App\Jobs\ExportInboundOutboundPdfJob;
use App\Models\Category;
use App\Models\ExportLog;
use App\Models\Tenant;
use App\Models\Transaction;
use App\Models\TransactionItem;
use App\Models\Warehouse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class InboundOutboundReportController extends Controller
{
    public function index(Request $request, string $tenant_slug): Response
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        $sortBy    = $request->input('sort_by', 'created_at');
        $sortOrder = strtolower($request->input('sort_order', 'desc')) === 'asc' ? 'asc' : 'desc';

        $query = TransactionItem::whereHas('transaction', function ($q) use ($tenant) {
            $q->where('tenant_id', $tenant->id)
              ->whereIn('transaction_type', ['IN', 'OUT', 'INBOUND', 'OUTBOUND']);
        })->with([
            'transaction.supplier',
            'transaction.customer',
            'sku.product.category',
            'sku.unit',
        ]);

        if ($search = $request->input('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('serial_number', 'like', "%{$search}%")
                  ->orWhereHas('transaction', function ($tq) use ($search) {
                      $tq->where('local_uuid', 'like', "%{$search}%");
                  })
                  ->orWhereHas('sku', function ($sq) use ($search) {
                      $sq->where('sku_code', 'like', "%{$search}%")
                        ->orWhere('barcode', 'like', "%{$search}%")
                        ->orWhereHas('product', function ($pq) use ($search) {
                            $pq->where('name', 'like', "%{$search}%");
                        });
                  });
            });
        }

        if ($warehouseId = $request->input('warehouse_id')) {
            if ($warehouseId !== 'all') {
                $query->where(function ($q) use ($warehouseId) {
                    $q->whereHas('fromLocation', fn($l) => $l->where('warehouse_id', $warehouseId))
                      ->orWhereHas('toLocation', fn($l) => $l->where('warehouse_id', $warehouseId));
                });
            }
        }

        if ($categoryId = $request->input('category_id')) {
            if ($categoryId !== 'all') {
                $query->whereHas('sku.product', function ($q) use ($categoryId) {
                    $q->where('category_id', $categoryId);
                });
            }
        }

        if ($status = $request->input('status')) {
            if ($status !== 'all') {
                $normalizedStatus = strtolower($status);
                $query->whereHas('transaction', function ($q) use ($normalizedStatus, $status) {
                    if ($normalizedStatus === 'completed') {
                        $q->whereRaw("UPPER(COALESCE(status, '')) IN ('COMPLETED', 'COMMITTED')");
                    } elseif ($normalizedStatus === 'pending') {
                        $q->whereRaw("UPPER(COALESCE(status, '')) IN ('PENDING', 'DRAFT', 'RECEIVING', 'PICKING', 'ON_HOLD', 'HOLD')");
                    } elseif (in_array($normalizedStatus, ['canceled', 'cancelled'], true)) {
                        $q->whereRaw("UPPER(COALESCE(status, '')) IN ('CANCELED', 'CANCELLED')");
                    } else {
                        $q->whereRaw("UPPER(COALESCE(status, '')) = ?", [strtoupper($status)]);
                    }
                });
            }
        }

        if ($dateFrom = $request->input('date_from')) {
            $query->whereDate('created_at', '>=', $dateFrom);
        }

        if ($dateTo = $request->input('date_to')) {
            $query->whereDate('created_at', '<=', $dateTo);
        }

        // Apply Click-to-Sort Sorting
        match ($sortBy) {
            'quantity' => $query->orderBy('quantity', $sortOrder),
            'transaction_type' => $query->whereHas('transaction', function ($q) use ($sortOrder) {
                $q->orderBy('transaction_type', $sortOrder);
            }),
            'status' => $query->whereHas('transaction', function ($q) use ($sortOrder) {
                $q->orderBy('status', $sortOrder);
            }),
            'transaction_id' => $query->whereHas('transaction', function ($q) use ($sortOrder) {
                $q->orderBy('local_uuid', $sortOrder);
            }),
            'sku_id' => $query->whereHas('sku', function ($q) use ($sortOrder) {
                $q->orderBy('sku_code', $sortOrder);
            }),
            'product_name' => $query->whereHas('sku.product', function ($q) use ($sortOrder) {
                $q->orderBy('name', $sortOrder);
            }),
            default => $query->orderBy('created_at', $sortOrder),
        };

        $perPage = (int) $request->input('per_page', 10);
        $reports = $query->paginate($perPage)->withQueryString();

        // Hitung Kumpulan Statistik Riil Inbound & Outbound (kecualikan transaksi CANCELLED)
        $baseItemQuery = TransactionItem::whereHas('transaction', function ($q) use ($tenant) {
            $q->where('tenant_id', $tenant->id)
              ->whereRaw("UPPER(COALESCE(status, '')) NOT IN ('CANCELLED', 'CANCELED')");
        });

        $totalReceived = (clone $baseItemQuery)
            ->whereHas('transaction', fn($q) => $q->whereIn('transaction_type', ['IN', 'INBOUND']))
            ->sum('quantity');

        $totalDispatch = (clone $baseItemQuery)
            ->whereHas('transaction', fn($q) => $q->whereIn('transaction_type', ['OUT', 'OUTBOUND']))
            ->sum('quantity');

        $baseTxQuery = Transaction::where('tenant_id', $tenant->id);

        $openInboundPos = (clone $baseTxQuery)
            ->whereIn('transaction_type', ['IN', 'INBOUND'])
            ->whereRaw("UPPER(COALESCE(status, '')) IN ('DRAFT', 'PENDING', 'RECEIVING', 'ON_HOLD', 'HOLD')")
            ->count();

        $openOutboundPos = (clone $baseTxQuery)
            ->whereIn('transaction_type', ['OUT', 'OUTBOUND'])
            ->whereRaw("UPPER(COALESCE(status, '')) IN ('DRAFT', 'PENDING', 'PICKING', 'ON_HOLD', 'HOLD')")
            ->count();

        // Ringkasan Referensi Jurnal Finance (DPP Persediaan, PPN Terpisah, HPP Outbound, Rusak/BAP)
        $financeAgg = DB::table('transaction_items')
            ->join('transactions', 'transaction_items.transaction_id', '=', 'transactions.id')
            ->leftJoin('skus', 'transaction_items.sku_id', '=', 'skus.id')
            ->where('transactions.tenant_id', $tenant->id)
            ->whereRaw("UPPER(COALESCE(transactions.status, '')) NOT IN ('CANCELLED', 'CANCELED')")
            ->selectRaw("
                COALESCE(SUM(
                    CASE
                        WHEN UPPER(transactions.transaction_type) IN ('IN', 'INBOUND')
                        THEN (CASE WHEN COALESCE(transaction_items.good_qty, 0) > 0 THEN transaction_items.good_qty ELSE COALESCE(transaction_items.quantity, 0) END)
                           * (CASE WHEN COALESCE(transaction_items.unit_price, 0) > 0 THEN transaction_items.unit_price ELSE COALESCE(skus.base_cost, 0) END)
                        ELSE 0
                    END
                ), 0) AS inbound_dpp_value,
                COALESCE(SUM(
                    CASE
                        WHEN UPPER(transactions.transaction_type) IN ('OUT', 'OUTBOUND')
                        THEN (CASE WHEN COALESCE(transaction_items.good_qty, 0) > 0 THEN transaction_items.good_qty ELSE COALESCE(transaction_items.quantity, 0) END)
                           * (CASE WHEN COALESCE(transaction_items.unit_price, 0) > 0 THEN transaction_items.unit_price ELSE COALESCE(skus.base_cost, 0) END)
                        ELSE 0
                    END
                ), 0) AS outbound_hpp_value,
                COALESCE(SUM(
                    COALESCE(transaction_items.damaged_qty, 0)
                    * (CASE WHEN COALESCE(transaction_items.unit_price, 0) > 0 THEN transaction_items.unit_price ELSE COALESCE(skus.base_cost, 0) END)
                ), 0) AS damaged_bap_value
            ")
            ->first();

        $inboundTaxValue = (float) (clone $baseTxQuery)
            ->whereIn('transaction_type', ['IN', 'INBOUND'])
            ->whereRaw("UPPER(COALESCE(status, '')) NOT IN ('CANCELLED', 'CANCELED')")
            ->sum('tax_amount');

        $summary = [
            'total_received_units' => (float) $totalReceived,
            'total_dispatch_units' => (float) $totalDispatch,
            'open_inbound_pos'     => $openInboundPos,
            'open_outbound_pos'    => $openOutboundPos,
            'inbound_dpp_value'    => (float) ($financeAgg->inbound_dpp_value ?? 0),
            'inbound_tax_value'    => $inboundTaxValue,
            'outbound_hpp_value'   => (float) ($financeAgg->outbound_hpp_value ?? 0),
            'damaged_bap_value'    => (float) ($financeAgg->damaged_bap_value ?? 0),
        ];

        $warehouses = Warehouse::where('tenant_id', $tenant->id)->select('id', 'name')->get();
        $categories = Category::where('tenant_id', $tenant->id)->select('id', 'name')->get();

        return Inertia::render('Tenant/Reports/InboundOutbound/Index', [
            'reports'    => $reports,
            'summary'    => $summary,
            'warehouses' => $warehouses,
            'categories' => $categories,
            'filters'    => array_merge(
                $request->only(['search', 'per_page', 'warehouse_id', 'category_id', 'status', 'date_from', 'date_to']),
                ['sort_by' => $sortBy, 'sort_order' => $sortOrder]
            ),
        ]);
    }

    public function exportPdf(Request $request, string $tenant_slug): RedirectResponse
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        $log = ExportLog::create([
            'tenant_id' => $tenant->id,
            'user_id'   => auth()->id(),
            'type'      => 'pdf',
            'filename'  => 'Inbound_Outbound_' . date('Ymd_His') . '.pdf',
            'status'    => 'pending',
        ]);

        ExportInboundOutboundPdfJob::dispatch($log->id, $request->all());

        return back()->with('success', __('Export added to the queue. Check the notification or download icon in the navigation bar.'));
    }

    public function exportExcel(Request $request, string $tenant_slug): RedirectResponse
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        $log = ExportLog::create([
            'tenant_id' => $tenant->id,
            'user_id'   => auth()->id(),
            'type'      => 'excel',
            'filename'  => 'Inbound_Outbound_' . date('Ymd_His') . '.xlsx',
            'status'    => 'pending',
        ]);

        ExportInboundOutboundExcelJob::dispatch($log->id, $request->all());

        return back()->with('success', __('Export added to the queue. Check the notification or download icon in the navigation bar.'));
    }
}
