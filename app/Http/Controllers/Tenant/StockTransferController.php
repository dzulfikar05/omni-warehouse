<?php

namespace App\Http\Controllers\Tenant;

use App\Contracts\StockTransferContract;
use App\Http\Controllers\Controller;
use App\Models\Location;
use App\Models\Sku;
use App\Models\Tenant;
use App\Models\Warehouse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class StockTransferController extends Controller
{
    public function __construct(private readonly StockTransferContract $stockTransferService) {}

    public function index(Request $request, string $tenant_slug): Response
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'status' => ['nullable', Rule::in(['pending', 'in_transit', 'completed', 'cancelled', 'draft'])],
            'from_warehouse_id' => [
                'nullable',
                'integer',
                Rule::exists('warehouses', 'id')->where('tenant_id', $tenant->id),
            ],
            'to_warehouse_id' => [
                'nullable',
                'integer',
                Rule::exists('warehouses', 'id')->where('tenant_id', $tenant->id),
            ],
        ]);
        $filters = array_filter($filters, fn ($value) => $value !== null && $value !== '');
        $data = $this->stockTransferService->getTransferLogsList($tenant_slug, $filters);

        $transfers = $data['transfers'];
        if ($transfers instanceof \Illuminate\Contracts\Pagination\LengthAwarePaginator) {
            $transfers->getCollection()->transform(function (array $item) {
                $item['total_skus'] = $item['total_skus'] ?? ($item['total_items'] ?? count($item['items'] ?? []));

                return $item;
            });
        }

        $warehouses = Warehouse::where('tenant_id', $tenant->id)
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'name', 'code']);

        $locations = Location::whereHas('warehouse', fn ($q) => $q->where('tenant_id', $tenant->id)->where('is_active', true))
            ->with('warehouse:id,name')
            ->where('is_active', true)
            ->orderBy('zone')
            ->orderBy('rack_code')
            ->get()
            ->map(fn ($loc) => [
                'id' => (int) $loc->id,
                'warehouse_id' => (int) $loc->warehouse_id,
                'rack_code' => $loc->rack_code,
                'zone' => $loc->zone,
                'warehouse_name' => $loc->warehouse->name ?? '-',
                'desc' => $loc->desc,
                'is_active' => (bool) $loc->is_active,
            ]);

        $skus = Sku::whereHas('product', fn ($q) => $q->where('tenant_id', $tenant->id))
            ->with([
                'product:id,name',
                'inventoryStocks' => fn ($q) => $q->where('quantity', '>', 0)
                    ->orderByRaw('expiry_date IS NULL, expiry_date ASC')
                    ->select('id', 'sku_id', 'location_id', 'quantity', 'batch_number', 'expiry_date'),
            ])
            ->where('is_active', true)
            ->orderBy('sku_code')
            ->get()
            ->map(fn ($sku) => [
                'id' => (int) $sku->id,
                'code' => $sku->sku_code,
                'name' => $sku->product->name ?? '-',
                'current_stock' => (int) $sku->inventoryStocks->sum('quantity'),
                'locations' => $sku->inventoryStocks->map(fn ($stock) => [
                    'location_id' => (int) $stock->location_id,
                    'quantity' => (int) $stock->quantity,
                    'batch_number' => $stock->batch_number,
                    'expiry_date' => $stock->expiry_date ? (string) $stock->expiry_date : null,
                ])->values()->all(),
            ]);

        $stats = $data['stats'] ?? [];
        $totalUnitsMoved = (int) DB::table('transaction_items')
            ->join('transactions', 'transaction_items.transaction_id', '=', 'transactions.id')
            ->where('transactions.tenant_id', $tenant->id)
            ->where('transactions.transaction_type', 'STOCK_TRANSFER')
            ->whereRaw("UPPER(transactions.status) != 'CANCELLED'")
            ->sum('transaction_items.quantity');

        $summary = $data['summary'] ?? [
            'total_transfers' => (int) ($stats['total'] ?? 0),
            'in_transit' => (int) ($stats['pending'] ?? 0),
            'completed' => (int) ($stats['completed'] ?? 0),
            'total_units_moved' => $totalUnitsMoved,
        ];

        $statuses = $data['statuses'] ?? ['pending', 'in_transit', 'completed', 'cancelled', 'draft'];

        return Inertia::render('Tenant/Transactions/StockTransfer/Index', [
            'tenant_slug' => $tenant_slug,
            'transfers' => $transfers,
            'warehouses' => $warehouses,
            'locations' => $locations,
            'skus' => $skus,
            'summary' => $summary,
            'statuses' => $statuses,
            'filters' => $request->only([
                'search',
                'date_from',
                'date_to',
                'status',
                'from_warehouse_id',
                'to_warehouse_id',
            ]),
        ]);
    }

    public function store(Request $request, string $tenant_slug): RedirectResponse
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.sku_id' => ['required', 'integer', Rule::exists('skus', 'id')],
            'items.*.from_location_id' => ['required', 'integer', Rule::exists('locations', 'id')],
            'items.*.to_location_id' => [
                'required',
                'integer',
                'different:items.*.from_location_id',
                Rule::exists('locations', 'id'),
            ],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $result = $this->stockTransferService->createStockTransfer(
            $tenant_slug,
            $validated,
            (int) $request->user()->id
        );

        return back()->with('success', $result['message']);
    }

    public function update(Request $request, string $tenant_slug, string $transfer_code): RedirectResponse
    {
        $tenant = Tenant::where('slug', $tenant_slug)->firstOrFail();
        $validated = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.sku_id' => ['required', 'integer', Rule::exists('skus', 'id')],
            'items.*.from_location_id' => ['required', 'integer', Rule::exists('locations', 'id')],
            'items.*.to_location_id' => [
                'required',
                'integer',
                'different:items.*.from_location_id',
                Rule::exists('locations', 'id'),
            ],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.batch_number' => ['nullable', 'string', 'max:100'],
            'items.*.expiry_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $this->stockTransferService->updateStockTransfer($tenant_slug, $transfer_code, $validated);

        return back()->with('success', __('Draft stock transfer updated successfully.'));
    }

    public function cancel(Request $request, string $tenant_slug, string $transfer_code): RedirectResponse
    {
        Tenant::where('slug', $tenant_slug)->firstOrFail();
        $this->stockTransferService->cancelStockTransfer(
            $tenant_slug,
            $transfer_code,
            (int) $request->user()->id
        );

        return back()->with('success', __('Stock transfer cancelled. Completed transfer stock was reversed.'));
    }
}
