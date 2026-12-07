import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { debounce } from 'lodash';
import { PageHeader } from '@/components/page-header';
import { DataTable, HeaderConfig } from '@/components/data-table';
import { TableCell } from '@/components/ui/table';
import { TableFilter } from '@/components/table-filter';
import { FilterDropdown } from '@/components/table-dropdown';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { DollarSign, Boxes, ShoppingCart, Calculator, FileText, FileSpreadsheet } from 'lucide-react';
import { useTranslation } from '@/context/language-context';
import { usePermission } from '@/utils/permission';

interface Warehouse {
    id: number;
    name: string;
}

interface Category {
    id: number;
    name: string;
}

interface ValuationAssetProps {
    reports: {
        data: any[];
        links: any[];
        current_page: number;
        last_page: number;
        total: number;
        from: number;
        to: number;
    };
    summary: {
        total_asset_value: number;
        total_skus: number;
        total_quantity: number;
        active_rack_count?: number;
        avg_asset_per_sku?: number;
        avg_unit_cost?: number;
    };
    warehouses: Warehouse[];
    categories: Category[];
    filters: {
        search?: string;
        per_page?: string;
        warehouse_id?: string;
        category_id?: string;
        date_from?: string;
        date_to?: string;
        sort_by?: string;
        sort_order?: 'asc' | 'desc';
    };
}

export default function Index({ reports, summary, warehouses, categories, filters }: ValuationAssetProps) {
    const { t } = useTranslation();
    const { flash, current_tenant, auth } = usePage().props as any;
    const { can } = usePermission();

    const [search, setSearch] = useState(filters.search || '');
    const [perPage, setPerPage] = useState(filters.per_page || '10');
    const [tempWarehouse, setTempWarehouse] = useState(filters.warehouse_id || 'all');
    const [tempCategory, setTempCategory] = useState(filters.category_id || 'all');
    const [tempDateFrom, setTempDateFrom] = useState(filters.date_from || '');
    const [tempDateTo, setTempDateTo] = useState(filters.date_to || '');
    const [sortBy, setSortBy] = useState(filters.sort_by || 'updated_at');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(
        (filters.sort_order as 'asc' | 'desc') || 'desc'
    );

    const currentPathSlug = typeof window !== 'undefined' ? window.location.pathname.split('/')[1] : '';
    const tenantSlug = current_tenant?.slug || auth?.user?.tenant?.slug || currentPathSlug;

    const lastShownFlash = useRef<string | null>(null);

    useEffect(() => {
        if (flash?.success && lastShownFlash.current !== flash.success) {
            toast.success(flash.success);
            lastShownFlash.current = flash.success;
        }
    }, [flash?.success]);

    const formatRp = (val: number) => {
        if (!val || isNaN(val)) return 'Rp 0';
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            maximumFractionDigits: 0,
        }).format(val);
    };

    const applyFilters = useCallback(
        (
            newSearch: string,
            newPerPage: string,
            warehouse: string,
            category: string,
            dateFrom: string,
            dateTo: string,
            newSortBy: string = sortBy,
            newSortOrder: 'asc' | 'desc' = sortOrder
        ) => {
            router.get(
                window.location.pathname,
                {
                    search: newSearch,
                    per_page: newPerPage,
                    warehouse_id: warehouse !== 'all' ? warehouse : undefined,
                    category_id: category !== 'all' ? category : undefined,
                    date_from: dateFrom || undefined,
                    date_to: dateTo || undefined,
                    sort_by: newSortBy,
                    sort_order: newSortOrder,
                },
                { preserveState: true, replace: true, preserveScroll: true }
            );
        },
        [sortBy, sortOrder]
    );

    const debouncedSearch = useMemo(
        () =>
            debounce(
                (q: string, p: string, w: string, c: string, df: string, dt: string) =>
                    applyFilters(q, p, w, c, df, dt),
                500
            ),
        [applyFilters]
    );

    useEffect(() => {
        return () => debouncedSearch.cancel();
    }, [debouncedSearch]);

    const onSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setSearch(value);
        debouncedSearch(value, perPage, tempWarehouse, tempCategory, tempDateFrom, tempDateTo);
    };

    const onPerPageChange = (value: string) => {
        setPerPage(value);
        applyFilters(search, value, tempWarehouse, tempCategory, tempDateFrom, tempDateTo);
    };

    const handleSortChange = (field: string, direction: 'asc' | 'desc') => {
        setSortBy(field);
        setSortOrder(direction);
        applyFilters(
            search,
            perPage,
            tempWarehouse,
            tempCategory,
            tempDateFrom,
            tempDateTo,
            field,
            direction
        );
    };

    const handleApplyFilter = () => {
        applyFilters(search, perPage, tempWarehouse, tempCategory, tempDateFrom, tempDateTo);
    };

    const handleResetFilter = () => {
        setTempWarehouse('all');
        setTempCategory('all');
        setTempDateFrom('');
        setTempDateTo('');
        setSortBy('updated_at');
        setSortOrder('desc');
        applyFilters(search, perPage, 'all', 'all', '', '', 'updated_at', 'desc');
    };

    const getFilterPayload = () => ({
        search: search || undefined,
        warehouse_id: tempWarehouse !== 'all' ? tempWarehouse : undefined,
        category_id: tempCategory !== 'all' ? tempCategory : undefined,
        date_from: tempDateFrom || undefined,
        date_to: tempDateTo || undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
    });

    const handleExportPdf = () => {
        router.post(`/${tenantSlug}/reports/valuation-asset/export/pdf`, getFilterPayload());
    };

    const handleExportExcel = () => {
        router.post(`/${tenantSlug}/reports/valuation-asset/export/excel`, getFilterPayload());
    };

    const canExport = can('tenant.valuation_asset.export') || can('valuation_asset.export');

    const tableHeaders: Array<string | HeaderConfig> = [
        { label: "SKU CODE", sortField: 'sku_id' },
        { label: "PRODUCT NAME", sortField: 'product_name' },
        'GUDANG & RAK / BATCH',
        'CATEGORY',
        { label: "QTY ON HAND", sortField: 'quantity' },
        { label: "UNIT COST / UOM", sortField: 'base_cost' },
        { label: "TOTAL ASSET VALUE", sortField: 'total_value' },
    ];

    const pageSubtotalValue = (reports.data || []).reduce(
        (acc: number, item: any) => acc + Number(item.quantity || 0) * Number(item.sku?.base_cost || 0),
        0,
    );

    return (
        <>
            <Head title={t("Valuation & Asset Report")} />

            <div className="space-y-6 p-4 sm:p-6">
                <PageHeader
                    title={t("Valuation & Asset Report")}
                    description={t("Financial valuation of inventory stocks categorized by location and item base costs.")}
                    renderAction={
                        <div className="flex items-center gap-2">
                            {canExport && (
                                <>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={handleExportPdf}
                                        className="h-9 gap-1.5 border-red-200 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                                    >
                                        <FileText size={15} /> {t("Export PDF")}</Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={handleExportExcel}
                                        className="h-9 gap-1.5 border-emerald-200 text-xs text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                    >
                                        <FileSpreadsheet size={15} /> {t("Export Excel")}</Button>
                                </>
                            )}
                        </div>
                    }
                />

                {/* 4 Stat Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
                    <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div className="min-w-0">
                            <p className="text-xs font-medium text-muted-foreground">{t("Total Nilai Aset Persediaan (DPP)")}</p>
                            <h3 className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                                {formatRp(summary.total_asset_value)}
                            </h3>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">{t("Posisi Neraca • Tanpa PPN")}</p>
                        </div>
                        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600 dark:bg-emerald-950/50 shrink-0">
                            <DollarSign size={22} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">{t("Total Active SKUs")}</p>
                            <h3 className="mt-1 text-2xl font-bold text-foreground">
                                {summary.total_skus.toLocaleString()}
                            </h3>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">{t("SKU Bernilai Aset (> 0)")}</p>
                        </div>
                        <div className="rounded-xl bg-blue-50 p-3 text-blue-600 dark:bg-blue-950/50">
                            <Boxes size={22} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">{t("Titik Rak Terisi")}</p>
                            <h3 className="mt-1 text-2xl font-bold text-foreground">
                                {(summary.active_rack_count ?? 0).toLocaleString()}
                            </h3>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">
                                {summary.total_quantity.toLocaleString()} {t("Total Qty Lintas UoM")}
                            </p>
                        </div>
                        <div className="rounded-xl bg-purple-50 p-3 text-purple-600 dark:bg-purple-950/50">
                            <ShoppingCart size={22} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div className="min-w-0">
                            <p className="text-xs font-medium text-muted-foreground">{t("Rata-Rata Aset per SKU")}</p>
                            <h3 className="mt-1 font-mono text-lg font-bold text-foreground">
                                {formatRp(summary.avg_asset_per_sku ?? 0)}
                            </h3>
                            <p className="mt-0.5 text-[10px] text-muted-foreground">{t("Metode: Moving Weighted Avg")}</p>
                        </div>
                        <div className="rounded-xl bg-amber-50 p-3 text-amber-600 dark:bg-amber-950/50 shrink-0">
                            <Calculator size={22} />
                        </div>
                    </div>
                </div>

                <TableFilter
                    search={search}
                    onSearchChange={onSearchChange}
                    perPage={perPage}
                    onPerPageChange={onPerPageChange}
                >
                    <FilterDropdown onApply={handleApplyFilter} onReset={handleResetFilter}>
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label className="text-xs font-semibold">{t("Warehouse")}</Label>
                                <Select value={tempWarehouse} onValueChange={setTempWarehouse}>
                                    <SelectTrigger className="h-9 text-xs"><SelectValue placeholder={t("All Warehouse")} /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">{t("All Warehouse")}</SelectItem>
                                        {warehouses?.map((w) => (
                                            <SelectItem key={w.id} value={w.id.toString()}>{w.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label className="text-xs font-semibold">{t("Category")}</Label>
                                <Select value={tempCategory} onValueChange={setTempCategory}>
                                    <SelectTrigger className="h-9 text-xs"><SelectValue placeholder={t("All Category")} /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">{t("All Category")}</SelectItem>
                                        {categories?.map((c) => (
                                            <SelectItem key={c.id} value={c.id.toString()}>{c.name}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <Label className="text-xs font-semibold">{t("Updated From")}</Label>
                                    <Input
                                        type="date"
                                        value={tempDateFrom}
                                        onChange={(e) => setTempDateFrom(e.target.value)}
                                        className="h-9 text-xs"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs font-semibold">{t("Updated To")}</Label>
                                    <Input
                                        type="date"
                                        value={tempDateTo}
                                        onChange={(e) => setTempDateTo(e.target.value)}
                                        className="h-9 text-xs"
                                    />
                                </div>
                            </div>
                        </div>
                    </FilterDropdown>
                </TableFilter>

                <DataTable
                    headers={tableHeaders}
                    data={reports.data}
                    pagination={reports}
                    sortBy={sortBy}
                    sortDirection={sortOrder}
                    onSortChange={handleSortChange}
                    renderRow={(item: any) => {
                        const cost = Number(item.sku?.base_cost || 0);
                        const qty = Number(item.quantity || 0);
                        const totalValue = qty * cost;
                        const sharePct =
                            summary.total_asset_value > 0
                                ? ((totalValue / summary.total_asset_value) * 100).toFixed(2)
                                : '0.00';
                        const uomSymbol = item.sku?.unit?.symbol || 'UoM';
                        const packQty = Number(item.sku?.pack_qty || 1);
                        const innerUnit = item.sku?.inner_unit;

                        return (
                            <>
                                <TableCell className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                                    {item.sku?.sku_code || '-'}
                                </TableCell>
                                <TableCell className="text-xs font-bold text-foreground">
                                    <div>{item.sku?.product?.name || '-'}</div>
                                    {packQty > 1 && innerUnit && (
                                        <div className="text-[10px] font-normal font-mono text-blue-600 dark:text-blue-400 mt-0.5">
                                            1 {uomSymbol} = {packQty} {innerUnit.symbol}
                                        </div>
                                    )}
                                </TableCell>
                                <TableCell className="text-xs">
                                    <div className="font-medium text-foreground">
                                        {item.location?.warehouse?.name || '-'}
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-muted-foreground">
                                        <span className="rounded border border-border bg-muted px-1.5 py-0.5 font-semibold text-foreground">
                                            {item.location?.rack_code || '-'}
                                        </span>
                                        {item.batch_number && (
                                            <span>Batch: {item.batch_number}</span>
                                        )}
                                    </div>
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">
                                    {item.sku?.product?.category?.name || '-'}
                                </TableCell>
                                <TableCell className="font-mono text-xs font-bold text-foreground">
                                    {qty.toLocaleString()}{' '}
                                    <span className="font-normal text-muted-foreground">{uomSymbol}</span>
                                </TableCell>
                                <TableCell className="font-mono text-xs text-muted-foreground">
                                    <div className="font-semibold text-foreground">
                                        {formatRp(cost)}
                                        <span className="text-[10px] font-normal text-muted-foreground"> / {uomSymbol}</span>
                                    </div>
                                    {packQty > 1 && innerUnit && cost > 0 && (
                                        <div className="text-[10px] text-muted-foreground mt-0.5">
                                            ≈ {formatRp(cost / packQty)} / {innerUnit.symbol}
                                        </div>
                                    )}
                                </TableCell>
                                <TableCell className="font-mono text-xs">
                                    <div className="font-bold text-emerald-600 dark:text-emerald-400">
                                        {formatRp(totalValue)}
                                    </div>
                                    <div className="text-[10px] text-muted-foreground mt-0.5">
                                        {sharePct}% {t("dari total aset")}
                                    </div>
                                </TableCell>
                            </>
                        );
                    }}
                />

                {/* Rekonsiliasi Grand Total Bar */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 px-5 py-3.5 font-mono text-xs">
                    <div className="text-muted-foreground">
                        {t("Subtotal Halaman Ini:")}{' '}
                        <strong className="text-foreground">{formatRp(pageSubtotalValue)}</strong>
                    </div>
                    <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                        {t("GRAND TOTAL ASET PERSEDIAAN:")} {formatRp(summary.total_asset_value)}
                    </div>
                </div>
            </div>
        </>
    );
}

Index.layout = {
    breadcrumbs: [
        { title: "Reports", href: '#' },
        { title: "Valuation & Asset", href: '#' },
    ],
};
