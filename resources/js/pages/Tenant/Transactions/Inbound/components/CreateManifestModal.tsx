import React from 'react';
import { useForm, usePage } from '@inertiajs/react';
import { toast } from 'sonner';
import { FileCheck2, Plus, Trash2, X, Building2, Warehouse } from 'lucide-react';
import { useTranslation } from '@/context/language-context';
import { SearchableSelect } from '@/components/searchable-select';

interface MasterSku {
    id: number;
    sku: string;
    product_name: string;
    base_cost?: number;
    unit_symbol?: string;
}

interface SupplierOption {
    id: number;
    name: string;
}

interface WarehouseOption {
    id: number;
    name: string;
    code?: string;
}

interface CreateManifestModalProps {
    isOpen: boolean;
    onClose: () => void;
    suppliers: SupplierOption[];
    warehouses?: WarehouseOption[];
    masterSkus: MasterSku[];
}

export interface SkuRowFormItem {
    id: string;
    sku_id: number;
    po_qty: number;
    unit_price: number;
}

interface InboundManifestForm {
    supplier_id: string;
    warehouse_id: string;
    tax_rate: number;
    items: SkuRowFormItem[];
}

export const CreateManifestModal: React.FC<CreateManifestModalProps> = ({
    isOpen,
    onClose,
    suppliers = [],
    warehouses = [],
    masterSkus = [],
}) => {
    const { t } = useTranslation();
    const { current_tenant, auth } = usePage().props as any;

    const currentPathSlug = typeof window !== 'undefined' ? window.location.pathname.split('/')[1] : '';
    const tenantSlug = current_tenant?.slug || auth?.user?.tenant?.slug || currentPathSlug;

    const { data, setData, post, processing, reset, errors } = useForm<InboundManifestForm>({
        supplier_id: '',
        warehouse_id: warehouses[0]?.id ? String(warehouses[0].id) : '',
        tax_rate: 0,
        items: [],
    });

    if (!isOpen) return null;

    const formatRp = (val: number) =>
        new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            maximumFractionDigits: 0,
        }).format(val || 0);

    const poSubtotal = data.items.reduce(
        (sum, r) => sum + (Number(r.po_qty) || 0) * (Number(r.unit_price) || 0),
        0,
    );
    const poTaxAmount = Math.round(poSubtotal * ((Number(data.tax_rate) || 0) / 100));
    const poGrandTotal = poSubtotal + poTaxAmount;

    const handleAddRow = () => {
        if (!masterSkus.length) {
            toast.error(t('Tidak ada Master SKU tersedia di database!'));
            return;
        }
        const defaultSku = masterSkus[0];
        const newRow: SkuRowFormItem = {
            id: String(Date.now()),
            sku_id: defaultSku.id,
            po_qty: 10,
            unit_price: Number(defaultSku.base_cost ?? 0),
        };
        setData('items', [...data.items, newRow]);
    };

    const handleRemoveRow = (rowId: string) => {
        setData('items', data.items.filter((r) => r.id !== rowId));
    };

    const handleSkuChange = (rowId: string, skuIdStr: string) => {
        const selectedId = Number(skuIdStr);
        const skuObj = masterSkus.find((m) => m.id === selectedId);
        setData(
            'items',
            data.items.map((r) =>
                r.id === rowId
                    ? { ...r, sku_id: selectedId, unit_price: Number(skuObj?.base_cost ?? r.unit_price ?? 0) }
                    : r,
            ),
        );
    };

    const handleQtyChange = (rowId: string, qty: number) => {
        setData(
            'items',
            data.items.map((r) => (r.id === rowId ? { ...r, po_qty: qty } : r)),
        );
    };

    const handlePriceChange = (rowId: string, price: number) => {
        setData(
            'items',
            data.items.map((r) => (r.id === rowId ? { ...r, unit_price: Math.max(0, price) } : r)),
        );
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!data.supplier_id) {
            toast.error(t('Pilih supplier terlebih dahulu!'));
            return;
        }
        if (!data.warehouse_id) {
            toast.error(t('Pilih gudang tujuan penyimpanan terlebih dahulu!'));
            return;
        }
        if (!data.items.length) {
            toast.error(t('Manifest harus memiliki minimal 1 item barang!'));
            return;
        }

        post(`/${tenantSlug}/transactions/inbound`, {
            onSuccess: () => {
                reset();
                onClose();
            },
        });
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 font-sans animate-in fade-in duration-200">
            <div className="bg-card text-card-foreground border border-border rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted/40">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/80 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                            <FileCheck2 className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-foreground tracking-tight">
                                {t("Inisiasi Manifest Inbound PO Baru")}
                            </h3>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                {t("Tarik data PO resmi & registrasi kedatangan barang supplier")}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-4 text-xs overflow-y-auto">
                    {/* Grid Pemasok & Gudang Tujuan */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="flex flex-col gap-1.5">
                            <label className="font-semibold text-foreground flex items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5 text-muted-foreground" />
                                <span>{t("Pemasok / Supplier")} <span className="text-red-500">*</span></span>
                            </label>
                            <SearchableSelect
                                options={suppliers.map((sup) => ({
                                    value: String(sup.id),
                                    label: sup.name,
                                }))}
                                value={data.supplier_id}
                                onSelect={(val) => setData('supplier_id', val)}
                                placeholder={t("Pilih Supplier...")}
                                searchPlaceholder={t("Cari nama pemasok...")}
                                className="h-9 rounded-lg"
                            />
                            {errors.supplier_id && <span className="text-red-500 text-[10px]">{errors.supplier_id}</span>}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="font-semibold text-foreground flex items-center gap-1.5">
                                <Warehouse className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                <span>{t("Gudang Tujuan (Storage)")} <span className="text-red-500">*</span></span>
                            </label>
                            <SearchableSelect
                                options={warehouses.map((wh) => ({
                                    value: String(wh.id),
                                    label: wh.code ? `${wh.name} (${wh.code})` : wh.name,
                                    badge: wh.code,
                                }))}
                                value={data.warehouse_id}
                                onSelect={(val) => setData('warehouse_id', val)}
                                placeholder={t("Pilih Gudang...")}
                                searchPlaceholder={t("Cari nama atau kode gudang...")}
                                className="h-9 rounded-lg"
                            />
                            {errors.warehouse_id && <span className="text-red-500 text-[10px]">{errors.warehouse_id}</span>}
                        </div>
                    </div>

                    <div className="border border-border rounded-xl p-3 bg-muted/30 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between">
                            <div>
                                <span className="font-bold text-foreground block">{t("Daftar Barang Acuan PO")}</span>
                                <span className="text-[11px] text-muted-foreground">{t("Pilih item barang dan jumlah unit target PO")}</span>
                            </div>
                            <button
                                type="button"
                                onClick={handleAddRow}
                                className="h-7 px-2.5 bg-muted hover:bg-muted/80 text-foreground border border-input rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                                <Plus className="w-3.5 h-3.5 text-blue-600" />
                                <span>{t("+ Tambah Barang")}</span>
                            </button>
                        </div>

                        {data.items.length > 0 && (
                            <div className="grid grid-cols-12 gap-2 px-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                                <div className="col-span-6">{t("Barang / SKU")}</div>
                                <div className="col-span-2 text-center">{t("Qty PO")}</div>
                                <div className="col-span-3 text-right">{t("Harga Beli DPP (Rp)")}</div>
                                <div className="col-span-1"></div>
                            </div>
                        )}

                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                            {data.items.map((row) => {
                                const skuInfo = masterSkus.find((m) => m.id === row.sku_id);
                                return (
                                    <div key={row.id} className="grid grid-cols-12 gap-2 items-center bg-card border border-border p-2 rounded-lg shadow-2xs">
                                        <div className="col-span-6">
                                            <SearchableSelect
                                                options={masterSkus.map((m) => ({
                                                    value: String(m.id),
                                                    label: `${m.sku} - ${m.product_name}`,
                                                    sublabel: m.product_name,
                                                    badge: m.unit_symbol || m.sku,
                                                }))}
                                                value={String(row.sku_id)}
                                                onSelect={(val) => handleSkuChange(row.id, val)}
                                                placeholder={t("Pilih SKU...")}
                                                searchPlaceholder={t("Cari kode SKU atau nama barang...")}
                                                className="h-8 rounded-md text-[11px]"
                                            />
                                        </div>
                                        <div className="col-span-2">
                                            <input
                                                type="number"
                                                min={1}
                                                value={row.po_qty}
                                                onChange={(e) => handleQtyChange(row.id, parseInt(e.target.value) || 1)}
                                                placeholder={t("Qty")}
                                                title={skuInfo?.unit_symbol || 'UoM'}
                                                className="w-full h-8 px-1.5 bg-background border border-input rounded text-center font-mono font-bold text-[11px] text-foreground"
                                            />
                                        </div>
                                        <div className="col-span-3">
                                            <input
                                                type="number"
                                                min={0}
                                                value={row.unit_price}
                                                onChange={(e) => handlePriceChange(row.id, Number(e.target.value) || 0)}
                                                placeholder="0"
                                                className="w-full h-8 px-2 bg-background border border-input rounded text-right font-mono font-semibold text-[11px] text-foreground"
                                            />
                                        </div>
                                        <div className="col-span-1 flex justify-center">
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveRow(row.id)}
                                                className="text-muted-foreground hover:text-red-500 cursor-pointer p-1 transition-colors"
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Pajak PPN & Ringkasan Finansial PO (DPP vs Biaya Pajak) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-border bg-muted/20 p-3.5">
                        <div className="space-y-1.5">
                            <label className="font-semibold text-foreground block">
                                {t("Pajak Pembelian (PPN)")}
                            </label>
                            <div className="flex items-center gap-1.5">
                                {[0, 11, 12].map((rate) => (
                                    <button
                                        key={rate}
                                        type="button"
                                        onClick={() => setData('tax_rate', rate)}
                                        className={`h-8 px-3 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                            Number(data.tax_rate) === rate
                                                ? 'bg-blue-600 text-white border-blue-600'
                                                : 'bg-background text-foreground border-input hover:bg-muted'
                                        }`}
                                    >
                                        {rate === 0 ? t('Tanpa PPN (0%)') : `PPN ${rate}%`}
                                    </button>
                                ))}
                            </div>
                            <p className="text-[10px] text-muted-foreground leading-relaxed">
                                {t("*PPN dicatat sebagai Biaya Pajak terpisah — tidak ditambahkan ke Unit Cost / nilai persediaan.")}
                            </p>
                        </div>

                        <div className="space-y-1 font-mono text-[11px] border-t sm:border-t-0 sm:border-l border-border pt-2 sm:pt-0 sm:pl-4">
                            <div className="flex items-center justify-between text-muted-foreground">
                                <span>{t("Nilai Persediaan (DPP):")}</span>
                                <span className="font-semibold text-foreground">{formatRp(poSubtotal)}</span>
                            </div>
                            <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
                                <span>{t("Biaya Pajak PPN")} ({data.tax_rate}%):</span>
                                <span className="font-semibold">{formatRp(poTaxAmount)}</span>
                            </div>
                            <div className="flex items-center justify-between border-t border-border pt-1.5 text-xs font-bold text-foreground">
                                <span>{t("Total Tagihan PO:")}</span>
                                <span className="text-blue-600 dark:text-blue-400">{formatRp(poGrandTotal)}</span>
                            </div>
                        </div>
                    </div>

                    <div className="pt-3 border-t border-border flex items-center justify-end gap-2.5">
                        <button
                            type="button"
                            onClick={onClose}
                            className="h-9 px-4 rounded-xl border border-border bg-card hover:bg-muted text-foreground font-semibold cursor-pointer transition-colors"
                        >
                            {t("Batal")}
                        </button>
                        <button
                            type="submit"
                            disabled={processing}
                            className="h-9 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold shadow-md cursor-pointer transition-all"
                        >
                            {processing ? t("Menyimpan...") : t("Inisiasi Manifest PO")}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
