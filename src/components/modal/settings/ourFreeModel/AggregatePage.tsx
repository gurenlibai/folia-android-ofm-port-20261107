import React, { useCallback, useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { getOfmProviders, providerAction } from '../../../../services/ofmManagement';

// Aggregate channels page (聚合渠道): provider registry rows with key
// entry, connection test and model discovery — the registry this row's
// offline suite pins (76 providers, 502 model ids).

type ProviderRow = {
    id?: string;
    name?: string;
    configured?: boolean;
    baseUrl?: string;
    models?: string[];
    [key: string]: unknown;
};

type ProviderList = { providers?: ProviderRow[] } & Record<string, unknown>;

const AggregatePage: React.FC<OfmPageProps> = ({ t }) => {
    const [providers, setProviders] = useState<ProviderRow[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});

    const refresh = useCallback(async () => {
        try {
            const list = await getOfmProviders() as ProviderList;
            setProviders(list.providers ?? []);
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    }, []);

    useEffect(() => { void refresh(); }, [refresh]);

    const act = async (action: 'save' | 'test' | 'discover', body: Record<string, unknown>, successKey: string) => {
        setBusy(true);
        setNotice(null);
        try {
            const result = await providerAction(action, body) as Record<string, unknown>;
            setNotice(t(successKey, { detail: JSON.stringify(result).slice(0, 160) }));
            setError(null);
            if (action !== 'test') await refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-aggregate">
            <p className="opacity-70">{t('ofm.aggregate.desc')}</p>
            {error && <p style={{ color: 'var(--danger, #c0392b)' }} data-testid="ofm-aggregate-error">{t('ofm.loadError', { message: error })}</p>}
            {notice && <p className="opacity-80 break-all" data-testid="ofm-aggregate-notice">{notice}</p>}
            <div className="space-y-2 max-h-72 overflow-y-auto" data-testid="ofm-provider-list">
                {providers.map(row => {
                    const id = row.id ?? row.name ?? '';
                    return (
                        <div key={id} className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--border-color)' }} data-testid={`ofm-provider-${id}`}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-medium truncate">{row.name || id}</span>
                                <span className="opacity-60">{row.configured ? t('ofm.aggregate.configured') : t('ofm.aggregate.unconfigured')}</span>
                            </div>
                            {row.baseUrl && <p className="opacity-60 break-all">{row.baseUrl}</p>}
                            {Array.isArray(row.models) && row.models.length > 0 && (
                                <p className="opacity-60">{t('ofm.aggregate.modelCount', { count: String(row.models.length) })}</p>
                            )}
                            <div className="flex flex-wrap gap-2">
                                <input
                                    type="password"
                                    className="flex-1 min-w-[8rem] px-1 py-0.5 rounded border bg-transparent"
                                    style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                                    placeholder={t('ofm.aggregate.keyPlaceholder')}
                                    value={keyDrafts[id] ?? ''}
                                    data-testid={`ofm-provider-key-${id}`}
                                    onChange={event => setKeyDrafts(drafts => ({ ...drafts, [id]: event.target.value }))}
                                />
                                <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                                    disabled={busy || !(keyDrafts[id] ?? '').trim()}
                                    onClick={() => void act('save', { id, key: keyDrafts[id].trim() }, 'ofm.aggregate.saved')}>
                                    {t('ofm.save')}
                                </button>
                                <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                                    disabled={busy} data-testid={`ofm-provider-test-${id}`}
                                    onClick={() => void act('test', { id }, 'ofm.aggregate.tested')}>
                                    {t('ofm.aggregate.test')}
                                </button>
                                <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                                    disabled={busy} data-testid={`ofm-provider-discover-${id}`}
                                    onClick={() => void act('discover', { id }, 'ofm.aggregate.discovered')}>
                                    {t('ofm.aggregate.discover')}
                                </button>
                            </div>
                        </div>
                    );
                })}
                {providers.length === 0 && !error && <p className="opacity-60">{t('ofm.aggregate.empty')}</p>}
            </div>
        </div>
    );
};

export default AggregatePage;
