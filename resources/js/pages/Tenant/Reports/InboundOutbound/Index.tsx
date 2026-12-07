import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Head, router, usePage } from '@inertiajs/react';
import { debounce } from 'lodash';
import { PageHeader } from '@/components/page-header';
import { DataTable, HeaderConfig } from '@/components/data-table';
import { TableCell } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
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
import { ArrowDownRight, ArrowUpRight, Clock, FileText, FileSpreadsheet, PackageCheck, Landmark, Receipt, TrendingDown, AlertTriangle } from 'lucide-react';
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

interface InboundOutboundProps {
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
        total_received_units: number;
        total_dispatch_units: number;
        open_inbound_pos: number;
        open_outbound_pos: number;
        inbound_dpp_value: number;
        inbound_tax_value: number;
        outbound_hpp_value: number;
        damaged_bap_value: number;
    };
    warehouses: Warehouse[];
    categories: Category[];
    filters: {
        search?: string;
        per_page?: string;
        warehouse_id?: string;
        category_id?: string;
        status?: string;
        date_from?: string;
        date_to?: string;
        sort_by?: string;
        sort_order?: 'asc' | 'desc';
    };
}

export default function Index({ reports, summary, warehouses, categories, filters }: InboundOutboundProps) {
    const { t } = useTranslation();
    const { flash, current_tenant, auth } = usePage().props as any;
    const { can } = usePermission();

    const [search, setSearch] = useState(filters.search || '');
    const [perPage, setPerPage] = useState(filters.per_page || '10');
    const [tempWarehouse, setTempWarehouse] = useState(filters.warehouse_id || 'all');
    const [tempCategory, setTempCategory] = useState(filters.category_id || 'all');
    const [tempStatus, setTempStatus] = useState(filters.status || 'all');
    const [tempDateFrom, setTempDateFrom] = useState(filters.date_from || '');
    const [tempDateTo, setTempDateTo] = useState(filters.date_to || '');
    const [sortBy, setSortBy] = useState(filters.sort_by || 'created_at');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(
        (filters.sort_order as 'asc' | 'desc') || 'desc'
    );

    const currentPathSlug = typeof window !== 'undefined' ? window.location.pathname.split('/')[1] : '';
    const tenantSlug = current_tenant?.slug || auth?.user?.tenant?.slug || currentPathSlug;

    const lastFlashRef = useRef<any>(null);

    useEffect(() => {
        if (!flash || lastFlashRef.current === flash) return;
        lastFlashRef.current = flash;
        if (flash.success) {
            toast.success(flash.success);
        }
    }, [flash]);

    const formatRp = (val: number) => {
        const num = Number(val || 0);
        return `Rp ${Math.round(num).toLocaleString('id-ID')}`;
    };

    const applyFilters = useCallback(
        (
            newSearch: string,
            newPerPage: string,
            warehouse: string,
            category: string,
            status: string,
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
                    status: status !== 'all' ? status : undefined,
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
                (q: string, p: string, w: string, c: string, s: string, df: string, dt: string) =>
                    applyFilters(q, p, w, c, s, df, dt),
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
        debouncedSearch(value, perPage, tempWarehouse, tempCategory, tempStatus, tempDateFrom, tempDateTo);
    };

    const onPerPageChange = (value: string) => {
        setPerPage(value);
        applyFilters(search, value, tempWarehouse, tempCategory, tempStatus, tempDateFrom, tempDateTo);
    };

    const handleSortChange = (field: string, direction: 'asc' | 'desc') => {
        setSortBy(field);
        setSortOrder(direction);
        applyFilters(
            search,
            perPage,
            tempWarehouse,
            tempCategory,
            tempStatus,
            tempDateFrom,
            tempDateTo,
            field,
            direction
        );
    };

    const handleApplyFilter = () => {
        applyFilters(search, perPage, tempWarehouse, tempCategory, tempStatus, tempDateFrom, tempDateTo);
    };

    const handleResetFilter = () => {
        setTempWarehouse('all');
        setTempCategory('all');
        setTempStatus('all');
        setTempDateFrom('');
        setTempDateTo('');
        setSortBy('created_at');
        setSortOrder('desc');
        applyFilters(search, perPage, 'all', 'all', 'all', '', '', 'created_at', 'desc');
    };

    const getFilterPayload = () => ({
        search: search || undefined,
        warehouse_id: tempWarehouse !== 'all' ? tempWarehouse : undefined,
        category_id: tempCategory !== 'all' ? tempCategory : undefined,
        status: tempStatus !== 'all' ? tempStatus : undefined,
        date_from: tempDateFrom || undefined,
        date_to: tempDateTo || undefined,
        sort_by: sortBy,
        sort_order: sortOrder,
    });

    const handleExportPdf = () => {
        router.post(`/${tenantSlug}/reports/inbound-outbound/export/pdf`, getFilterPayload());
    };

    const handleExportExcel = () => {
        router.post(`/${tenantSlug}/reports/inbound-outbound/export/excel`, getFilterPayload());
    };

    const canExport = can('tenant.inbound_outbound.export') || can('inbound_outbound.export');

    const tableHeaders: Array<string | HeaderConfig> = [
        { label: "DATE", sortField: 'created_at' },
        { label: "TRANSACTION REF", sortField: 'transaction_id' },
        { label: "FLOW TYPE", sortField: 'transaction_type' },
        'CONTACT',
        { label: "SKU CODE", sortField: 'sku_id' },
        { label: "PRODUCT NAME", sortField: 'product_name' },
        { label: "QTY", sortField: 'quantity' },
        'UNIT COST (DPP)',
        'SUBTOTAL (RP)',
        { label: "STATUS", sortField: 'status' },
    ];

    return (
        <>
            <Head title={t("Inbound / Outbound Summary")} />

            <div className="space-y-6 p-4 sm:p-6">
                <PageHeader
                    title={t("Inbound / Outbound Report")}
                    description={t("Real-time transaction flow tracking received goods and outbound fulfillment.")}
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
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">{t("Total Received Units")}</p>
                            <h3 className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                                {summary.total_received_units.toLocaleString()}
                            </h3>
                        </div>
                        <div className="rounded-xl bg-emerald-50 p-3 text-emerald-600 dark:bg-emerald-950/50">
                            <ArrowDownRight size={22} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">{t("Total Dispatch Units")}</p>
                            <h3 className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
                                {summary.total_dispatch_units.toLocaleString()}
                            </h3>
                        </div>
                        <div className="rounded-xl bg-rose-50 p-3 text-rose-600 dark:bg-rose-950/50">
                            <ArrowUpRight size={22} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">{t("Open Inbound POs")}</p>
                            <h3 className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
                                {summary.open_inbound_pos}
                            </h3>
                        </div>
                        <div className="rounded-xl bg-amber-50 p-3 text-amber-600 dark:bg-amber-950/50">
                            <Clock size={22} />
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 shadow-sm">
                        <div>
                            <p className="text-xs font-medium text-muted-foreground">{t("Open Outbound Orders")}</p>
                            <h3 className="mt-1 text-2xl font-bold text-blue-600 dark:text-blue-400">
                                {summary.open_outbound_pos}
                            </h3>
                        </div>
                        <div className="rounded-xl bg-blue-50 p-3 text-blue-600 dark:bg-blue-950/50">
                            <PackageCheck size={22} />
                        </div>
                    </div>
                </div>

                {/* 4 Finance Journal Reference Cards (PSAK 14 & PPN Terpisah) */}
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Referensi Jurnal Persediaan &amp; Pajak (Finance)
                        </p>
                        <span className="text-[11px] text-muted-foreground">
                            PPN dicatat terpisah sebagai Biaya Pajak, tidak masuk harga pokok persediaan
                        </span>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
                        <div className="flex items-center justify-between rounded-2xl border border-emerald-200/70 bg-card p-4 shadow-sm dark:border-emerald-900/50">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-medium text-muted-foreground">Persediaan Masuk (DPP)</p>
                                    <Badge variant="outline" className="h-4 border-emerald-300 px-1.5 text-[9px] text-emerald-700 dark:border-emerald-800 dark:text-emerald-400">
                                        Neraca
                                    </Badge>
                                </div>
                                <h3 className="mt-1 truncate text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                                    {formatRp(summary.inbound_dpp_value)}
                                </h3>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">Nilai barang masuk tanpa PPN</p>
                            </div>
                            <div className="shrink-0 rounded-xl bg-emerald-50 p-2.5 text-emerald-600 dark:bg-emerald-950/50">
                                <Landmark size={18} />
                            </div>
                        </div>

                        <div className="flex items-center justify-between rounded-2xl border border-amber-200/70 bg-card p-4 shadow-sm dark:border-amber-900/50">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-medium text-muted-foreground">Biaya Pajak (PPN)</p>
                                    <Badge variant="outline" className="h-4 border-amber-300 px-1.5 text-[9px] text-amber-700 dark:border-amber-800 dark:text-amber-400">
                                        Terpisah
                                    </Badge>
                                </div>
                                <h3 className="mt-1 truncate text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                                    {formatRp(summary.inbound_tax_value)}
                                </h3>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">Pajak masukan, bukan nilai aset</p>
                            </div>
                            <div className="shrink-0 rounded-xl bg-amber-50 p-2.5 text-amber-600 dark:bg-amber-950/50">
                                <Receipt size={18} />
                            </div>
                        </div>

                        <div className="flex items-center justify-between rounded-2xl border border-blue-200/70 bg-card p-4 shadow-sm dark:border-blue-900/50">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-medium text-muted-foreground">HPP Barang Keluar</p>
                                    <Badge variant="outline" className="h-4 border-blue-300 px-1.5 text-[9px] text-blue-700 dark:border-blue-800 dark:text-blue-400">
                                        Laba Rugi
                                    </Badge>
                                </div>
                                <h3 className="mt-1 truncate text-lg font-bold tabular-nums text-blue-600 dark:text-blue-400">
                                    {formatRp(summary.outbound_hpp_value)}
                                </h3>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">Snapshot HPP saat commit keluar</p>
                            </div>
                            <div className="shrink-0 rounded-xl bg-blue-50 p-2.5 text-blue-600 dark:bg-blue-950/50">
                                <TrendingDown size={18} />
                            </div>
                        </div>

                        <div className="flex items-center justify-between rounded-2xl border border-rose-200/70 bg-card p-4 shadow-sm dark:border-rose-900/50">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <p className="text-xs font-medium text-muted-foreground">Nilai Rusak / BAP</p>
                                    <Badge variant="outline" className="h-4 border-rose-300 px-1.5 text-[9px] text-rose-700 dark:border-rose-800 dark:text-rose-400">
                                        Beban
                                    </Badge>
                                </div>
                                <h3 className="mt-1 truncate text-lg font-bold tabular-nums text-rose-600 dark:text-rose-400">
                                    {formatRp(summary.damaged_bap_value)}
                                </h3>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">Kerugian barang rusak inspeksi</p>
                            </div>
                            <div className="shrink-0 rounded-xl bg-rose-50 p-2.5 text-rose-600 dark:bg-rose-950/50">
                                <AlertTriangle size={18} />
                            </div>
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

                            <div className="space-y-2">
                                <Label className="text-xs font-semibold">{t("Transaction Status")}</Label>
                                <Select value={tempStatus} onValueChange={setTempStatus}>
                                    <SelectTrigger className="h-9 text-xs"><SelectValue placeholder={t("All Status")} /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">{t("All Status")}</SelectItem>
                                        <SelectItem value="completed">{t("Completed")}</SelectItem>
                                        <SelectItem value="pending">{t("Pending")}</SelectItem>
                                        <SelectItem value="canceled">{t("Canceled")}</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <Label className="text-xs font-semibold">{t("Date From")}</Label>
                                    <Input
                                        type="date"
                                        value={tempDateFrom}
                                        onChange={(e) => setTempDateFrom(e.target.value)}
                                        className="h-9 text-xs"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs font-semibold">{t("Date To")}</Label>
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
                        const rawType = item.transaction?.transaction_type?.toUpperCase() || 'IN';
                        const isInbound = rawType.includes('IN');
                        const contact = item.transaction?.supplier?.name || item.transaction?.customer?.name || '-';

                        const rawStatus = (item.transaction?.status || 'completed').toLowerCase();
                        const isCancelled = rawStatus === 'canceled' || rawStatus === 'cancelled';
                        let statusBadge = <Badge className="bg-blue-600 text-white hover:bg-blue-700">{t("Completed")}</Badge>;

                        if (rawStatus === 'committed') {
                            statusBadge = <Badge className="bg-emerald-600 text-white hover:bg-emerald-700">Committed</Badge>;
                        } else if (['pending', 'draft', 'receiving', 'picking', 'on_hold', 'hold'].includes(rawStatus)) {
                            statusBadge = <Badge className="bg-amber-500 text-white hover:bg-amber-600">{rawStatus.toUpperCase()}</Badge>;
                        } else if (isCancelled) {
                            statusBadge = <Badge className="bg-rose-600 text-white hover:bg-rose-700">{t("Canceled")}</Badge>;
                        }

                        const goodQty = Number(item.good_qty || 0);
                        const damagedQty = Number(item.damaged_qty || 0);
                        const effectiveQty = goodQty > 0 ? goodQty : Number(item.quantity || 0);
                        const unitCost = Number(item.unit_price || 0) > 0
                            ? Number(item.unit_price)
                            : Number(item.sku?.base_cost || 0);
                        const subtotal = isCancelled ? 0 : effectiveQty * unitCost;

                        return (
                            <>
                                <TableCell className="font-mono text-xs text-muted-foreground">
                                    {item.created_at ? new Date(item.created_at).toLocaleDateString('id-ID') : '-'}
                                </TableCell>
                                <TableCell className="font-mono text-xs font-semibold">{item.transaction?.local_uuid || '-'}</TableCell>
                                <TableCell>
                                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${isInbound ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                        {isInbound ? <ArrowDownRight className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                                        {isInbound ? t("Inbound") : t("Outbound")}
                                    </span>
                                </TableCell>
                                <TableCell className="text-xs text-muted-foreground">{contact}</TableCell>
                                <TableCell className="font-mono text-xs font-semibold">{item.sku?.sku_code || '-'}</TableCell>
                                <TableCell className="text-xs font-bold text-foreground">{item.sku?.product?.name || '-'}</TableCell>
                                <TableCell className="text-xs font-bold text-foreground">
                                    <div>
                                        {effectiveQty.toLocaleString('id-ID')} <span className="font-normal text-muted-foreground">{item.sku?.unit?.symbol || ''}</span>
                                    </div>
                                    {damagedQty > 0 && (
                                        <div className="text-[10px] font-normal text-rose-600 dark:text-rose-400">
                                            + {damagedQty.toLocaleString('id-ID')} rusak
                                        </div>
                                    )}
                                </TableCell>
                                <TableCell className="font-mono text-xs tabular-nums text-muted-foreground">
                                    {formatRp(unitCost)}
                                </TableCell>
                                <TableCell className={`font-mono text-xs font-bold tabular-nums ${isCancelled ? 'text-muted-foreground line-through' : (isInbound ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400')}`}>
                                    {formatRp(subtotal)}
                                </TableCell>
                                <TableCell>{statusBadge}</TableCell>
                            </>
                        );
                    }}
                />
            </div>
        </>
    );
}

Index.layout = {
    breadcrumbs: [
        { title: "Reports", href: '#' },
        { title: "Inbound / Outbound", href: '#' },
    ],
};
