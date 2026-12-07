<?php

namespace App\Http\Controllers\Tenant;

use App\Http\Controllers\Controller;
use App\Jobs\ExportValuationAssetExcelJob;
use App\Jobs\ExportValuationAssetPdfJob;
use App\Models\Category;
use App\Models\ExportLog;
use App\Models\InventoryStock;
use App\Models\Tenant;
use App\Models\Warehouse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class ValuationAssetReportController extends Controller
{
    public function index(Request $request, string $tenant_slug): Response
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        $sortBy    = $request->input('sort_by', 'updated_at');
        $sortOrder = strtolower($request->input('sort_order', 'desc')) === 'asc' ? 'asc' : 'desc';

        $query = InventoryStock::query()
            ->select('inventory_stocks.*')
            ->join('skus', 'inventory_stocks.sku_id', '=', 'skus.id')
            ->join('products', 'skus.product_id', '=', 'products.id')
            ->where('products.tenant_id', $tenant->id)
            ->where('inventory_stocks.quantity', '>', 0)
            ->with(['sku.product.category', 'sku.unit', 'sku.innerUnit', 'location.warehouse']);

        if ($search = $request->input('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('inventory_stocks.batch_number', 'like', "%{$search}%")
                  ->orWhere('skus.sku_code', 'like', "%{$search}%")
                  ->orWhere('skus.barcode', 'like', "%{$search}%")
                  ->orWhere('products.name', 'like', "%{$search}%");
            });
        }

        if ($warehouseId = $request->input('warehouse_id')) {
            if ($warehouseId !== 'all') {
                $query->whereHas('location', function ($q) use ($warehouseId) {
                    $q->where('warehouse_id', $warehouseId);
                });
            }
        }

        if ($categoryId = $request->input('category_id')) {
            if ($categoryId !== 'all') {
                $query->where('products.category_id', $categoryId);
            }
        }

        if ($dateFrom = $request->input('date_from')) {
            $query->whereDate('inventory_stocks.updated_at', '>=', $dateFrom);
        }

        if ($dateTo = $request->input('date_to')) {
            $query->whereDate('inventory_stocks.updated_at', '<=', $dateTo);
        }

        // Apply Click-to-Sort Sorting
        match ($sortBy) {
            'quantity' => $query->orderBy('inventory_stocks.quantity', $sortOrder),
            'sku_id' => $query->orderBy('skus.sku_code', $sortOrder),
            'product_name' => $query->orderBy('products.name', $sortOrder),
            'base_cost' => $query->orderBy('skus.base_cost', $sortOrder),
            'total_value' => $query->orderBy(DB::raw('inventory_stocks.quantity * COALESCE(skus.base_cost, 0)'), $sortOrder),
            default => $query->orderBy('inventory_stocks.updated_at', $sortOrder),
        };

        $perPage = (int) $request->input('per_page', 10);
        $reports = $query->paginate($perPage)->withQueryString();

        // Hitung Kumpulan Statistik Riil Valuation Asset (hanya stok aktif > 0)
        $tenantStockQuery = InventoryStock::where('inventory_stocks.quantity', '>', 0)
            ->whereHas('sku.product', fn($q) => $q->where('tenant_id', $tenant->id));

        $totalAssetValue = (clone $tenantStockQuery)
            ->join('skus', 'inventory_stocks.sku_id', '=', 'skus.id')
            ->sum(DB::raw('inventory_stocks.quantity * COALESCE(skus.base_cost, 0)'));

        $totalSKUs = (clone $tenantStockQuery)->distinct('sku_id')->count('sku_id');
        $totalQuantity = (float) (clone $tenantStockQuery)->sum('quantity');
        $activeRackCount = (clone $tenantStockQuery)->distinct('location_id')->count('location_id');
        $avgAssetPerSku = $totalSKUs > 0 ? ($totalAssetValue / $totalSKUs) : 0;

        $summary = [
            'total_asset_value' => (float) $totalAssetValue,
            'total_skus'        => $totalSKUs,
            'total_quantity'    => $totalQuantity,
            'active_rack_count' => $activeRackCount,
            'avg_asset_per_sku' => (float) $avgAssetPerSku,
        ];

        $warehouses = Warehouse::where('tenant_id', $tenant->id)->select('id', 'name')->get();
        $categories = Category::where('tenant_id', $tenant->id)->select('id', 'name')->get();

        return Inertia::render('Tenant/Reports/ValuationAsset/Index', [
            'reports'    => $reports,
            'summary'    => $summary,
            'warehouses' => $warehouses,
            'categories' => $categories,
            'filters'    => array_merge(
                $request->only(['search', 'per_page', 'warehouse_id', 'category_id', 'date_from', 'date_to']),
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
            'filename'  => 'Valuation_Asset_' . date('Ymd_His') . '.pdf',
            'status'    => 'pending',
        ]);

        ExportValuationAssetPdfJob::dispatch($log->id, $request->all());

        return back()->with('success', __('Export added to the queue. Check the notification or download icon in the navigation bar.'));
    }

    public function exportExcel(Request $request, string $tenant_slug): RedirectResponse
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();

        $log = ExportLog::create([
            'tenant_id' => $tenant->id,
            'user_id'   => auth()->id(),
            'type'      => 'excel',
            'filename'  => 'Valuation_Asset_' . date('Ymd_His') . '.xlsx',
            'status'    => 'pending',
        ]);

        ExportValuationAssetExcelJob::dispatch($log->id, $request->all());

        return back()->with('success', __('Export added to the queue. Check the notification or download icon in the navigation bar.'));
    }
}
