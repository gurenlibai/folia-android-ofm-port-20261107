import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isOfmRuntimeSupported, readOfmLog } from '../../../../services/ofmRuntime';
import { getOfmSummary, type OfmSummary } from '../../../../services/ofmManagement';
import FreeModelsPage from './FreeModelsPage';
import EacModelsPage from './EacModelsPage';
import ChannelsPage from './ChannelsPage';
import DashboardPage from './DashboardPage';
import RequestLogPage from './RequestLogPage';
import GatewayPage from './GatewayPage';
import AggregatePage from './AggregatePage';
import TokenSaverPage from './TokenSaverPage';
import RoutingPage from './RoutingPage';
import UpgradePage from './UpgradePage';
import RecommendedPage from './RecommendedPage';

// src/components/modal/settings/ourFreeModel/OurFreeModelManager.tsx
// The eleven-page Our Free Model management UI (README 十一页毛玻璃界面),
// rendered natively inside Folia's settings instead of the desktop host's
// web shell. Every page talks to the embedded service through
// ofmManagement (session cookie stays in the native jar); the UI never
// holds keys and never fakes server-side authorization.

export type OfmManagerTab =
    | 'free' | 'eac' | 'channels' | 'dashboard' | 'log'
    | 'gateway' | 'aggregate' | 'token' | 'routing'
    | 'upgrade' | 'recommended';

export const OFM_MANAGER_TABS: OfmManagerTab[] = [
    'free', 'eac', 'channels', 'dashboard', 'log',
    'gateway', 'aggregate', 'token', 'routing',
    'upgrade', 'recommended',
];

type Props = {
    settingsCardClass: string;
    isDaylight: boolean;
};

const OurFreeModelManager: React.FC<Props> = ({ settingsCardClass, isDaylight }) => {
    const { t } = useTranslation();
    const [tab, setTab] = useState<OfmManagerTab>('free');
    const [summary, setSummary] = useState<OfmSummary | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [logText, setLogText] = useState('');

    const reload = useCallback(async () => {
        setLoading(true);
        try {
            const value = await getOfmSummary();
            setSummary(value);
            setLoadError(null);
        } catch (error) {
            setLoadError(error instanceof Error ? error.message : String(error));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!isOfmRuntimeSupported()) return;
        void reload();
        void readOfmLog(160).then(setLogText).catch(() => setLogText(''));
    }, [reload]);

    if (!isOfmRuntimeSupported()) return null;

    const pageProps = { summary, reload, settingsCardClass, isDaylight, t };

    const renderPage = () => {
        switch (tab) {
            case 'free': return <FreeModelsPage {...pageProps} />;
            case 'eac': return <EacModelsPage {...pageProps} />;
            case 'channels': return <ChannelsPage {...pageProps} />;
            case 'dashboard': return <DashboardPage {...pageProps} />;
            case 'log': return <RequestLogPage {...pageProps} logText={logText} onReloadLog={async () => setLogText(await readOfmLog(160))} />;
            case 'gateway': return <GatewayPage {...pageProps} />;
            case 'aggregate': return <AggregatePage {...pageProps} />;
            case 'token': return <TokenSaverPage {...pageProps} />;
            case 'routing': return <RoutingPage {...pageProps} />;
            case 'upgrade': return <UpgradePage {...pageProps} />;
            case 'recommended': return <RecommendedPage {...pageProps} />;
        }
    };

    return (
        <div className="rounded-xl border p-3 space-y-3" style={{ borderColor: 'var(--border-color)' }} data-testid="ofm-manager">
            <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {t('ofm.managerTitle')}
                </span>
                <button
                    type="button"
                    className="text-xs px-2 py-1 rounded-lg opacity-70 hover:opacity-100 motion-safe:transition-opacity"
                    onClick={() => void reload()}
                    disabled={loading}
                >
                    {loading ? t('ofm.loading') : t('ofm.refresh')}
                </button>
            </div>
            <div className="flex flex-wrap gap-1" role="tablist" aria-label={t('ofm.managerTitle')}>
                {OFM_MANAGER_TABS.map(id => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={tab === id}
                        data-testid={`ofm-tab-${id}`}
                        className={`px-2 py-1.5 rounded-lg text-xs motion-safe:transition-colors ${tab === id ? 'font-semibold' : 'opacity-60 hover:opacity-90'}`}
                        style={tab === id ? { backgroundColor: 'var(--surface-hover)', color: 'var(--text-primary)' } : { color: 'var(--text-secondary)' }}
                        onClick={() => setTab(id)}
                    >
                        {t(`ofm.tab.${id}`)}
                    </button>
                ))}
            </div>
            <div role="tabpanel" aria-label={t(`ofm.tab.${tab}`)} data-testid="ofm-tabpanel">
                {loadError ? (
                    <p className="text-xs" style={{ color: 'var(--danger, #c0392b)' }} data-testid="ofm-load-error">
                        {t('ofm.loadError', { message: loadError })}
                    </p>
                ) : loading && !summary ? (
                    <p className="text-xs opacity-60">{t('ofm.loading')}</p>
                ) : renderPage()}
            </div>
        </div>
    );
};

export default OurFreeModelManager;
