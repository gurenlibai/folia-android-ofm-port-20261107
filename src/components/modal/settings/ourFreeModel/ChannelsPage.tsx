import React, { useCallback, useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { ofmChannelsRpc } from '../../../../services/ofmManagement';

// Free channels page (白嫖模型接入): the ten account-channel cards with
// enable state, account counts and the claim-credits action, driven through
// the service's channels RPC (credentials never leave the service).

type ChannelsState = {
    providers?: Array<{
        id?: string;
        name?: string;
        enabled?: boolean;
        accounts?: number;
        claimable?: boolean;
        [key: string]: unknown;
    }>;
    [key: string]: unknown;
};

const ChannelsPage: React.FC<OfmPageProps> = ({ t }) => {
    const [state, setState] = useState<ChannelsState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const rpc = useCallback(async (method: string, payload?: unknown) => {
        setBusy(true);
        try {
            const result = await ofmChannelsRpc({ method, payload });
            if (result.error) throw new Error(result.error.message ?? method + ' failed');
            setError(null);
            return result.value;
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
            return undefined;
        } finally {
            setBusy(false);
        }
    }, []);

    const refresh = useCallback(async () => {
        const value = await rpc('channel.list');
        if (value) setState(value as ChannelsState);
    }, [rpc]);

    useEffect(() => { void refresh(); }, [refresh]);

    const toggle = async (id: string, enabled: boolean) => {
        setNotice(null);
        const value = await rpc('channel.setEnabled', { id, enabled });
        if (value !== undefined) {
            setNotice(t('ofm.channels.toggled', { id, state: enabled ? t('ofm.on') : t('ofm.off') }));
            await refresh();
        }
    };

    const claim = async (id: string) => {
        setNotice(null);
        const value = await rpc('channel.claimCredits', { id }) as { claimed?: number } | undefined;
        if (value) setNotice(t('ofm.channels.claimed', { id, count: String(value.claimed ?? 0) }));
        await refresh();
    };

    const providers = state?.providers ?? [];

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-channels">
            <p className="opacity-70">{t('ofm.channels.desc')}</p>
            {error && <p style={{ color: 'var(--danger, #c0392b)' }} data-testid="ofm-channels-error">{t('ofm.loadError', { message: error })}</p>}
            {notice && <p className="opacity-80" data-testid="ofm-channels-notice">{notice}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {providers.map(provider => {
                    const id = provider.id ?? provider.name ?? '';
                    return (
                        <div key={id} className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--border-color)' }} data-testid={`ofm-channel-${id}`}>
                            <div className="flex items-center justify-between gap-2">
                                <span className="font-medium truncate">{provider.name || id}</span>
                                <span className="opacity-60">{t('ofm.channels.accounts', { count: String(provider.accounts ?? 0) })}</span>
                            </div>
                            <div className="flex gap-2">
                                <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                                    disabled={busy} data-testid={`ofm-channel-toggle-${id}`}
                                    onClick={() => void toggle(id, provider.enabled !== true)}>
                                    {provider.enabled === true ? t('ofm.channels.disable') : t('ofm.channels.enable')}
                                </button>
                                <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                                    disabled={busy} data-testid={`ofm-channel-claim-${id}`}
                                    onClick={() => void claim(id)}>
                                    {t('ofm.channels.claim')}
                                </button>
                            </div>
                        </div>
                    );
                })}
                {providers.length === 0 && <p className="opacity-60">{t('ofm.channels.empty')}</p>}
            </div>
        </div>
    );
};

export default ChannelsPage;
