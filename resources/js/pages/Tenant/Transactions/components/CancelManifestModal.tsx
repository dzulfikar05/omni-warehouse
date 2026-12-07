import React, { useState } from 'react';
import { XCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useTranslation } from '@/context/language-context';

interface CancelManifestModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (reason: string) => void;
    manifestCode: string;
    typeLabel?: string;
}

export const CancelManifestModal: React.FC<CancelManifestModalProps> = ({
    isOpen,
    onClose,
    onConfirm,
    manifestCode,
    typeLabel = 'Manifest',
}) => {
    const { t } = useTranslation();
    const [reason, setReason] = useState('');

    if (!isOpen) return null;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        onConfirm(reason.trim() || 'Dibatalkan oleh admin');
        setReason('');
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-2xs p-4 font-sans animate-in fade-in duration-150">
            <div className="bg-card text-card-foreground border border-border rounded-xl w-full max-w-md shadow-xl overflow-hidden flex flex-col text-xs">
                <div className="p-4 border-b border-border flex items-center justify-between bg-rose-50/50 dark:bg-rose-950/20">
                    <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                        <XCircle className="w-4 h-4" />
                        <h3 className="text-xs font-bold tracking-tight">
                            {t('Batalkan')} {typeLabel} ({manifestCode})
                        </h3>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1 hover:bg-muted rounded text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-4 space-y-3.5">
                    <p className="text-xs text-muted-foreground leading-relaxed">
                        {t(
                            'Dokumen yang dibatalkan akan ditutup secara permanen tanpa mengubah stok fisik, dan riwayatnya tetap tersimpan untuk kebutuhan audit.',
                        )}
                    </p>

                    <div className="space-y-1.5">
                        <label className="font-semibold text-foreground">
                            {t('Alasan Pembatalan (Opsional)')}
                        </label>
                        <Input
                            type="text"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                            placeholder={t('Contoh: Salah input supplier / order dibatalkan pelanggan')}
                            className="h-9 text-xs bg-background rounded-lg"
                        />
                    </div>

                    <div className="pt-2 border-t border-border flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onClose}
                            className="h-8 px-3 text-xs rounded-md"
                        >
                            {t('Kembali')}
                        </Button>
                        <Button
                            type="submit"
                            className="h-8 px-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-md gap-1.5"
                        >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{t('Ya, Batalkan Manifest')}</span>
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
};

