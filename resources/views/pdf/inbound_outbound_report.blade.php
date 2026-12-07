<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <title>Inbound / Outbound Report</title>
    <style>
        @page { size: A4 landscape; margin: 12mm; }
        body { font-family: sans-serif; font-size: 9px; color: #333; line-height: 1.3; }
        .kop-table { width: 100%; border-collapse: collapse; border-bottom: 2px solid #000; margin-bottom: 12px; }
        .kop-table td { vertical-align: middle; }
        .logo { max-height: 45px; width: auto; }
        .content-table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        .content-table th, .content-table td { border: 1px solid #ccc; padding: 4px 5px; text-align: left; }
        .content-table th { background-color: #f2f2f2; font-weight: bold; }
        .summary-table { width: 100%; border-collapse: collapse; margin-top: 12px; }
        .summary-table td { border: 1px solid #ccc; padding: 6px 8px; background-color: #fafafa; }
        .text-right { text-align: right; }
        .text-center { text-align: center; }
        .footer-note { margin-top: 15px; font-size: 9px; color: #666; border-top: 1px solid #ddd; padding-top: 5px; }
    </style>
</head>
<body>

    <table class="kop-table">
        <tr>
            @if(!empty($settings['doc_show_logo']) && $settings['doc_show_logo'] == '1' && !empty($logoUrl))
                <td style="width: 15%;">
                    <img src="{{ $logoUrl }}" class="logo" alt="Logo">
                </td>
            @endif

            <td style="text-align: center;">
                {!! $settings['doc_header_html'] ?? '<h2>'.$tenant->name.'</h2>' !!}
            </td>

            @if(!empty($settings['doc_show_npwp']) && $settings['doc_show_npwp'] == '1' && $tenant->tax_number)
                <td style="width: 20%; text-align: right; font-size: 8px;">
                    <strong>NPWP / TAX ID:</strong><br>{{ $tenant->tax_number }}
                </td>
            @endif
        </tr>
    </table>

    <h3 style="text-align: center; margin-bottom: 10px;">LAPORAN RINGKASAN INBOUND &amp; OUTBOUND (DPP &amp; HPP)</h3>

    @php
        $totalInboundDpp = 0;
        $totalInboundTax = 0;
        $totalOutboundHpp = 0;
        $totalDamagedValue = 0;
        $seenInboundTxIds = [];
    @endphp

    <table class="content-table">
        <thead>
            <tr>
                <th style="width: 3%;">#</th>
                <th style="width: 9%;">Tanggal</th>
                <th style="width: 11%;">Transaction Ref</th>
                <th style="width: 7%;">Flow</th>
                <th style="width: 14%;">Kontak</th>
                <th style="width: 10%;">SKU Code</th>
                <th style="width: 15%;">Nama Produk</th>
                <th style="width: 7%;" class="text-right">Qty</th>
                <th style="width: 9%;" class="text-right">Unit Cost (DPP)</th>
                <th style="width: 9%;" class="text-right">Subtotal (Rp)</th>
                <th style="width: 6%;">Status</th>
            </tr>
        </thead>
        <tbody>
            @forelse($items as $index => $item)
                @php
                    $rawType = strtoupper($item->transaction?->transaction_type ?? 'IN');
                    $isInbound = str_contains($rawType, 'IN');
                    $contact = $item->transaction?->supplier?->name ?? $item->transaction?->customer?->name ?? '-';
                    $status = strtoupper($item->transaction?->status ?? 'COMPLETED');
                    $isCancelled = in_array($status, ['CANCELLED', 'CANCELED'], true);

                    $effectiveQty = (float) (($item->good_qty ?? 0) > 0 ? $item->good_qty : ($item->quantity ?? 0));
                    $damagedQty = (float) ($item->damaged_qty ?? 0);
                    $unitCost = (float) (($item->unit_price ?? 0) > 0 ? $item->unit_price : ($item->sku?->base_cost ?? 0));
                    $subtotal = $isCancelled ? 0 : ($effectiveQty * $unitCost);

                    if (!$isCancelled) {
                        if ($isInbound) {
                            $totalInboundDpp += $subtotal;
                            $txId = $item->transaction_id;
                            if ($txId && !isset($seenInboundTxIds[$txId])) {
                                $seenInboundTxIds[$txId] = true;
                                $totalInboundTax += (float) ($item->transaction?->tax_amount ?? 0);
                            }
                        } else {
                            $totalOutboundHpp += $subtotal;
                        }
                        if ($damagedQty > 0) {
                            $totalDamagedValue += ($damagedQty * $unitCost);
                        }
                    }
                @endphp
                <tr>
                    <td class="text-center">{{ $index + 1 }}</td>
                    <td>{{ $item->created_at?->format('Y-m-d H:i') ?? '-' }}</td>
                    <td style="font-family: monospace;">{{ $item->transaction?->local_uuid ?? '-' }}</td>
                    <td><strong>{{ $isInbound ? 'INBOUND' : 'OUTBOUND' }}</strong></td>
                    <td>{{ $contact }}</td>
                    <td style="font-family: monospace;">{{ $item->sku?->sku_code ?? '-' }}</td>
                    <td><strong>{{ $item->sku?->product?->name ?? '-' }}</strong></td>
                    <td class="text-right">
                        <strong>{{ number_format($effectiveQty, 0, ',', '.') }}</strong> {{ $item->sku?->unit?->symbol ?? '' }}
                        @if($damagedQty > 0)
                            <br><span style="color: #b91c1c; font-size: 8px;">+{{ number_format($damagedQty, 0, ',', '.') }} rusak</span>
                        @endif
                    </td>
                    <td class="text-right" style="font-family: monospace;">Rp {{ number_format($unitCost, 0, ',', '.') }}</td>
                    <td class="text-right" style="font-family: monospace; font-weight: bold;">Rp {{ number_format($subtotal, 0, ',', '.') }}</td>
                    <td>{{ $status }}</td>
                </tr>
            @empty
                <tr>
                    <td colspan="11" class="text-center" style="color: #777;">Tidak ada data transaksi inbound / outbound.</td>
                </tr>
            @endforelse
        </tbody>
    </table>

    <table class="summary-table">
        <tr>
            <td style="width: 25%;">
                <strong>Persediaan Masuk (DPP — Neraca)</strong><br>
                <span style="font-size: 11px; font-weight: bold; color: #047857;">Rp {{ number_format($totalInboundDpp, 0, ',', '.') }}</span>
            </td>
            <td style="width: 25%;">
                <strong>Biaya Pajak Masukan (PPN Terpisah)</strong><br>
                <span style="font-size: 11px; font-weight: bold; color: #b45309;">Rp {{ number_format($totalInboundTax, 0, ',', '.') }}</span>
            </td>
            <td style="width: 25%;">
                <strong>HPP Barang Keluar (COGS — Laba Rugi)</strong><br>
                <span style="font-size: 11px; font-weight: bold; color: #1d4ed8;">Rp {{ number_format($totalOutboundHpp, 0, ',', '.') }}</span>
            </td>
            <td style="width: 25%;">
                <strong>Nilai Barang Rusak / BAP (Beban)</strong><br>
                <span style="font-size: 11px; font-weight: bold; color: #be123c;">Rp {{ number_format($totalDamagedValue, 0, ',', '.') }}</span>
            </td>
        </tr>
    </table>

    @if(!empty($settings['doc_footer_html']))
        <div class="footer-note">
            {!! $settings['doc_footer_html'] !!}
        </div>
    @endif

</body>
</html>
