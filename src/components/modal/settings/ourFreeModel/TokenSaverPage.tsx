import React, { useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { getOfmStats, saveOfmSettings } from '../../../../services/ofmManagement';

// Token saver page (省 Token): compression switches, prompt-family levels
// and the five local answers' savings stats. Settings ride the same
// validated /settings contract as upstream (booleans only where the
// backend accepts them).

type TokenSettings = {
    streamRecovery?: boolean;
    exposeRegionModels?: boolean;
    [key: string]: unknown;
};

const TokenSaverPage: React.FC<OfmPageProps> = ({ summary, reload, t }) => {
    const [streamRecovery, setStreamRecovery] = useState(true);
    const [savingsPercent, setSavingsPercent] = useState<number | null>(null);
    const [savingsTokens, setSavingsTokens] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const settings = (summary?.settings ?? {}) as TokenSettings;
        setStreamRecovery(settings.streamRecovery !== false);
        void getOfmStats().then(stats => {
            const savings = (stats as { savings?: { percent?: number; tokens?: number } }).savings;
            if (typeof savings?.percent === 'number') setSavingsPercent(savings.percent);
            if (typeof savings?.tokens === 'number') setSavingsTokens(savings.tokens);
        }).catch(() => { /* stats optional for this page */ });
    }, [summary]);

    const save = async () => {
        setBusy(true);
        setNotice(null);
        try {
            await saveOfmSettings({ streamRecovery } satisfies TokenSettings);
            await reload();
            setNotice(t('ofm.saved'));
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-token">
            <p className="opacity-70">{t('ofm.token.desc')}</p>
            {error && <p style={{ color: 'var(--danger, #c0392b)' }}>{t('ofm.loadError', { message: error })}</p>}
            {notice && <p className="opacity-80" data-testid="ofm-token-notice">{notice}</p>}
            <label className="flex items-center justify-between rounded-lg border p-2" style={{ borderColor: 'var(--border-color)' }}>
                <span>{t('ofm.token.streamRecovery')}</span>
                <input type="checkbox" checked={streamRecovery} data-testid="ofm-token-recovery"
                    onChange={event => setStreamRecovery(event.target.checked)} />
            </label>
            <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border p-2" style={{ borderColor: 'var(--border-color)' }}>
                    <div className="opacity-60">{t('ofm.token.savedPercent')}</div>
                    <div className="text-sm font-semibold" data-testid="ofm-token-percent">
                        {savingsPercent === null ? '—' : `${savingsPercent}%`}
                    </div>
                </div>
                <div className="rounded-lg border p-2" style={{ borderColor: 'var(--border-color)' }}>
                    <div className="opacity-60">{t('ofm.token.savedTokens')}</div>
                    <div className="text-sm font-semibold" data-testid="ofm-token-count">
                        {savingsTokens === null ? '—' : String(savingsTokens)}
                    </div>
                </div>
            </div>
            <p className="opacity-60">{t('ofm.token.localAnswers')}</p>
            <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                disabled={busy} data-testid="ofm-token-save" onClick={() => void save()}>
                {t('ofm.save')}
            </button>
        </div>
    );
};

export default TokenSaverPage;
