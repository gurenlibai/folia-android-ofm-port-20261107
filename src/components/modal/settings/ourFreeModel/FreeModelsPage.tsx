import React, { useState } from 'react';
import type { TFunction } from 'i18next';
import type { OfmSummary } from '../../../../services/ofmManagement';
import { refreshOfmModels, testOfmModel } from '../../../../services/ofmManagement';

// Free models page (免费模型): live roster with availability, the fish-tank
// water level (available share), refresh and per-model test.

export type OfmPageProps = {
    summary: OfmSummary | null;
    reload: () => Promise<void>;
    settingsCardClass: string;
    isDaylight: boolean;
    t: TFunction;
};

const availabilityLabel = (value: string | undefined, t: TFunction): string => {
    if (!value) return t('ofm.availability.unknown');
    if (value === 'ok' || value === 'listed' || value === 'available') return t('ofm.availability.ok');
    if (value === 'rate_limit' || value === 'limited') return t('ofm.availability.limited');
    if (value === 'error' || value === 'down') return t('ofm.availability.error');
    return value;
};

const FreeModelsPage: React.FC<OfmPageProps> = ({ summary, reload, t }) => {
    const [busy, setBusy] = useState(false);
    const [testResult, setTestResult] = useState<string | null>(null);
    const catalog = summary?.catalog ?? [];
    const usable = catalog.filter(row => row.availability === 'ok' || row.availability === 'listed');
    const waterLevel = catalog.length === 0 ? 0 : Math.round((usable.length / catalog.length) * 100);

    const refresh = async (probe: boolean) => {
        setBusy(true);
        try {
            await refreshOfmModels(probe);
            await reload();
        } finally {
            setBusy(false);
        }
    };

    const test = async (model: string) => {
        setBusy(true);
        setTestResult(null);
        try {
            await testOfmModel(model);
            setTestResult(t('ofm.free.testOk', { model }));
        } catch (error) {
            setTestResult(t('ofm.free.testFail', { model, message: error instanceof Error ? error.message : String(error) }));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3" data-testid="ofm-page-free">
            <div className="flex items-center gap-3">
                <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface-hover)' }} role="meter"
                    aria-valuenow={waterLevel} aria-valuemin={0} aria-valuemax={100} aria-label={t('ofm.free.waterLevel')}>
                    <div className="h-full motion-safe:transition-all" style={{ width: `${waterLevel}%`, backgroundColor: 'var(--accent, #3b82f6)' }} />
                </div>
                <span className="text-xs opacity-70" data-testid="ofm-water-level">{t('ofm.free.waterLevelValue', { percent: waterLevel })}</span>
            </div>
            <div className="flex gap-2">
                <button type="button" className="text-xs px-2 py-1 rounded-lg border motion-safe:transition-opacity hover:opacity-80 disabled:opacity-40"
                    style={{ borderColor: 'var(--border-color)' }} disabled={busy} onClick={() => void refresh(false)}>
                    {t('ofm.free.refresh')}
                </button>
                <button type="button" className="text-xs px-2 py-1 rounded-lg border motion-safe:transition-opacity hover:opacity-80 disabled:opacity-40"
                    style={{ borderColor: 'var(--border-color)' }} disabled={busy} onClick={() => void refresh(true)}>
                    {t('ofm.free.refreshProbe')}
                </button>
            </div>
            {testResult && <p className="text-xs opacity-80" data-testid="ofm-test-result">{testResult}</p>}
            <ul className="space-y-1 max-h-64 overflow-y-auto" data-testid="ofm-catalog">
                {catalog.map(row => (
                    <li key={row.id} className="flex items-center gap-2 text-xs py-1 border-b" style={{ borderColor: 'var(--border-color)' }}>
                        <span className="flex-1 truncate" title={row.id}>{row.name || row.id}</span>
                        <span className="opacity-60 shrink-0" data-testid={`ofm-availability-${row.id}`}>{availabilityLabel(row.availability, t)}</span>
                        {row.channel && row.channel !== 'anonymous' && <span className="opacity-50 shrink-0">{row.channel}</span>}
                        <button type="button" className="shrink-0 px-1.5 py-0.5 rounded border opacity-80 hover:opacity-100 disabled:opacity-40"
                            style={{ borderColor: 'var(--border-color)' }} disabled={busy} onClick={() => void test(row.id)}>
                            {t('ofm.free.test')}
                        </button>
                    </li>
                ))}
                {catalog.length === 0 && <li className="text-xs opacity-60">{t('ofm.free.empty')}</li>}
            </ul>
        </div>
    );
};

export default FreeModelsPage;
