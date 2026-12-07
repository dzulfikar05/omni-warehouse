export type InboundStatus =
    | 'DRAFT'
    | 'PENDING'
    | 'RECEIVING'
    | 'HOLD'
    | 'ON_HOLD'
    | 'COMMITTED'
    | 'CLOSED'
    | 'CANCELLED';

export interface InboundManifest {
    manifest_code: string;
    status: InboundStatus;
    supplier_name: string;
    vehicle_no: string;
    vehicle_type: string;
    driver_name: string;
    driver_phone: string;
    warehouse_id?: number;
    warehouse_name: string;
    dock_bay: string;
    operator_name: string;
    operator_initials?: string;
    total_skus: number;
    total_po_units: number;
    good_units: number;
    damaged_units: number;
    subtotal_amount?: number;
    tax_rate?: number;
    tax_amount?: number;
    grand_total?: number;
    damaged_value?: number;
    progress_percentage: number;
}

export interface InboundItem {
    id: number;
    sku_id: number;
    sku: string;
    barcode: string;
    product_name: string;
    category: string;
    batch_no: string;
    exp_date: string;
    po_qty: number;
    good_qty: number;
    damaged_qty: number;
    unit_price?: number;
    line_total?: number;
    damaged_value?: number;
    unit: string;
    target_rack: string;
    damage_note?: string;
    status: 'pending' | 'process' | 'valid' | 'issue';
    status_label: string;
}
