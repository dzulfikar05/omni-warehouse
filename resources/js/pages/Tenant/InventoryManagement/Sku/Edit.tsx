import React, { FormEvent } from 'react';
import { Head, useForm, usePage, Link } from '@inertiajs/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SearchableSelect } from '@/components/searchable-select';
import { useTranslation } from '@/context/language-context';

import { ArrowLeftCircleIcon, Save } from 'lucide-react';
import { SkuItem } from './Index';

interface Product {
    id: number;
    name: string;
}

interface Unit {
    id: number;
    name: string;
    symbol: string;
}

interface EditProps {
    sku: SkuItem;
    products: Product[];
    units: Unit[];
}

export default function SkuEdit({ sku, products, units }: EditProps) {
    const { t } = useTranslation();
    const { current_tenant, auth } = usePage().props as any;
    const currentPathSlug = typeof window !== 'undefined' ? window.location.pathname.split('/')[1] : '';
    const tenantSlug = current_tenant?.slug || auth?.user?.tenant?.slug || currentPathSlug;

    const { data, setData, put, processing, errors } = useForm({
        product_id: String(sku.product_id || ''),
        unit_id: String(sku.unit_id || ''),
        pack_qty: String(sku.pack_qty ?? 1),
        inner_unit_id: sku.inner_unit_id ? String(sku.inner_unit_id) : '',
        sku_code: sku.sku_code || '',
        barcode: sku.barcode || '',
        base_cost: String(sku.base_cost || 0),
        current_stock: String(sku.current_stock || 0),
        min_stock: String(sku.min_stock ?? 5),
    });

    const productOptions = products.map((p) => ({
        value: String(p.id),
        label: p.name,
    }));

    const uomOptions = units.map((u) => ({
        value: String(u.id),
        label: `${u.name} (${u.symbol})`,
        badge: u.symbol,
    }));

    const innerUomOptions = [
        { value: '', label: t('Tanpa Rincian Isi (Satuan Tunggal)') },
        ...uomOptions,
    ];

    const selectedMainUnit = units.find((u) => String(u.id) === data.unit_id);
    const selectedInnerUnit = units.find((u) => String(u.id) === data.inner_unit_id);
    const packQtyNum = Math.max(1, Number(data.pack_qty) || 1);
    const baseCostNum = Math.max(0, Number(data.base_cost) || 0);

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        put(`/${tenantSlug}/inventory/skus/${sku.id}`);
    };

    return (
        <>
            <Head title={`Edit SKU - ${sku.sku_code}`} />

            <div className="space-y-6 p-4 sm:p-6 font-sans">
                {/* Header Card */}
                <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-6 shadow-sm text-card-foreground">
                    <div>
                        <h2 className="text-xl font-bold tracking-tight">
                            {t("Edit SKU:")}{' '}<span className="text-blue-600">{sku.sku_code}</span>
                        </h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                            {t("Perbarui detail varian barang, harga modal, dan ambang stok.")}</p>
                    </div>
                    <Button asChild variant="outline" className="rounded-xl border-border">
                        <Link href={`/${tenantSlug}/inventory/skus`}>
                            <ArrowLeftCircleIcon className="mr-2 h-4 w-4 text-blue-600" /> {t("Back")}</Link>
                    </Button>
                </div>

                {/* Form Card */}
                <div className="rounded-2xl border border-border bg-card p-6 shadow-sm text-card-foreground">
                    <form onSubmit={handleSubmit} className="max-w-2xl space-y-5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* Product Select */}
                            <div className="space-y-1.5">
                                <Label htmlFor="product_id" className="text-xs font-semibold">
                                    {t("Produk Induk")}{' '}<span className="text-red-500">{t("*")}</span>
                                </Label>
                                <SearchableSelect
                                    options={productOptions}
                                    value={data.product_id}
                                    onSelect={(val) => setData('product_id', val)}
                                    placeholder={t("Pilih Produk")}
                                    searchPlaceholder={t("Cari nama produk...")}
                                    className="h-10"
                                />
                                {errors.product_id && (
                                    <span className="text-xs text-destructive">{errors.product_id}</span>
                                )}
                            </div>

                            {/* UoM Select */}
                            <div className="space-y-1.5">
                                <Label htmlFor="unit_id" className="text-xs font-semibold">
                                    {t("UoM Utama (Unit of Measure)")}{' '}<span className="text-red-500">{t("*")}</span>
                                </Label>
                                <SearchableSelect
                                    options={uomOptions}
                                    value={data.unit_id}
                                    onSelect={(val) => setData('unit_id', val)}
                                    placeholder={t("Pilih UoM (misal: Dus, Kg, Pcs)")}
                                    searchPlaceholder={t("Cari UoM / simbol...")}
                                    className="h-10"
                                />
                                {errors.unit_id && (
                                    <span className="text-xs text-destructive">{errors.unit_id}</span>
                                )}
                            </div>
                        </div>

                        {/* Spesifikasi Isi Kemasan (Pack / Dus -> Rim / Roll / Pcs) */}
                        <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-3">
                            <div>
                                <p className="text-xs font-semibold text-foreground">
                                    {t("Rincian Isi Kemasan (Opsional)")}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                    {t("Isi jika UoM utama berupa kemasan gabungan (contoh: 1 Dus Kertas berisi 5 Rim atau 1 Pack berisi 12 Roll).")}
                                </p>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                    <Label htmlFor="pack_qty" className="text-xs font-semibold">
                                        {t("Jumlah Isi per 1")} {selectedMainUnit?.symbol || t("UoM")}
                                    </Label>
                                    <Input
                                        id="pack_qty"
                                        type="number"
                                        min="1"
                                        value={data.pack_qty}
                                        onChange={(e) => setData('pack_qty', e.target.value)}
                                        className="h-10 text-xs border-border bg-background rounded-xl font-mono"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-semibold">
                                        {t("UoM Satuan Isi (Inner UoM)")}
                                    </Label>
                                    <SearchableSelect
                                        options={innerUomOptions}
                                        value={data.inner_unit_id}
                                        onSelect={(val) => setData('inner_unit_id', val)}
                                        placeholder={t("Pilih UoM isi (misal: Rim, Roll, Pcs)")}
                                        searchPlaceholder={t("Cari UoM isi...")}
                                        className="h-10"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* SKU Code */}
                            <div className="space-y-1.5">
                                <Label htmlFor="sku_code" className="text-xs font-semibold">
                                    {t("Kode SKU")}{' '}<span className="text-red-500">{t("*")}</span>
                                </Label>
                                <Input
                                    id="sku_code"
                                    value={data.sku_code}
                                    onChange={(e) => setData('sku_code', e.target.value)}
                                    required
                                    className="h-10 text-xs border-border bg-background rounded-xl font-mono"
                                />
                                {errors.sku_code && (
                                    <span className="text-xs text-destructive">{errors.sku_code}</span>
                                )}
                            </div>

                            {/* Barcode */}
                            <div className="space-y-1.5">
                                <Label htmlFor="barcode" className="text-xs font-semibold">
                                    {t("Barcode / EAN-13")}</Label>
                                <Input
                                    id="barcode"
                                    value={data.barcode}
                                    onChange={(e) => setData('barcode', e.target.value)}
                                    className="h-10 text-xs border-border bg-background rounded-xl font-mono"
                                />
                                {errors.barcode && (
                                    <span className="text-xs text-destructive">{errors.barcode}</span>
                                )}
                            </div>
                        </div>

                        {/* Base Cost */}
                        <div className="space-y-1.5">
                            <Label htmlFor="base_cost" className="text-xs font-semibold">
                                {t("Unit Cost / Harga Pokok per")} {selectedMainUnit?.symbol || t("UoM")} {t("(Rp, DPP Tanpa PPN)")}{' '}<span className="text-red-500">{t("*")}</span>
                            </Label>
                            <Input
                                id="base_cost"
                                type="number"
                                min="0"
                                value={data.base_cost}
                                onChange={(e) => setData('base_cost', e.target.value)}
                                required
                                className="h-10 text-xs border-border bg-background rounded-xl font-mono"
                            />
                            {packQtyNum > 1 && selectedInnerUnit && baseCostNum > 0 && (
                                <p className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                                    1 {selectedMainUnit?.symbol || 'UoM'} = {packQtyNum} {selectedInnerUnit.symbol} • {t("Estimasi Unit Cost isi:")}{' '}
                                    Rp {new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(baseCostNum / packQtyNum)} / {selectedInnerUnit.symbol}
                                </p>
                            )}
                            {errors.base_cost && (
                                <span className="text-xs text-destructive">{errors.base_cost}</span>
                            )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* Current Stock (Read-Only WMS Ledger) */}
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <Label htmlFor="current_stock" className="text-xs font-semibold">
                                        {t("Stok Saat Ini")}
                                    </Label>
                                    <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
                                        {t("Otomatis")}
                                    </span>
                                </div>
                                <Input
                                    id="current_stock"
                                    type="number"
                                    min="0"
                                    value={data.current_stock}
                                    disabled
                                    className="h-10 text-xs border-border bg-muted/60 text-foreground font-bold rounded-xl font-mono cursor-not-allowed select-none"
                                />
                                <p className="text-[10px] text-muted-foreground">
                                    {t("*Stok dihitung otomatis dari mutasi fisik (Inbound, Outbound, dan Stock Opname).")}
                                </p>
                            </div>

                            {/* Min Stock */}
                            <div className="space-y-1.5">
                                <Label htmlFor="min_stock" className="text-xs font-semibold">
                                    {t("Stok Minimum")}</Label>
                                <Input
                                    id="min_stock"
                                    type="number"
                                    min="0"
                                    value={data.min_stock}
                                    onChange={(e) => setData('min_stock', e.target.value)}
                                    className="h-10 text-xs border-border bg-background rounded-xl font-mono"
                                />
                                {errors.min_stock && (
                                    <span className="text-xs text-destructive">{errors.min_stock}</span>
                                )}
                            </div>
                        </div>

                        {/* Actions Footer */}
                        <div className="flex items-center gap-3 pt-4 border-t border-border">
                            <Button
                                type="submit"
                                disabled={processing}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-6 py-2.5 rounded-xl shadow-md shadow-blue-600/20 flex items-center gap-2"
                            >
                                <Save className="h-4 w-4" />
                                {processing ? t("Updating...") : t("Update")}
                            </Button>
                            <Button asChild variant="ghost" className="rounded-xl text-xs">
                                <Link href={`/${tenantSlug}/inventory/skus`}>{t("Cancel")}</Link>
                            </Button>
                        </div>
                    </form>
                </div>
            </div>
        </>
    );
}

SkuEdit.layout = {
    breadcrumbs: [
        { title: "Inventory Management", href: '#' },
        { title: "Master SKU", href: '#' },
        { title: "Edit SKU", href: '#' },
    ],
};
