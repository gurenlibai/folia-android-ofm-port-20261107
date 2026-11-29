import React, { useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import {
    getOfmGateway,
    getOfmKey,
    getOfmLanKey,
    rotateOfmKey,
    rotateOfmLanKey,
    saveOfmSettings,
    setOfmGateway,
} from '../../../../services/ofmManagement';

// Gateway page (网关设置): gateway switch, endpoint/key view with rotation,
// LAN relay controls and the 接入客户端 section (how other clients connect
// to this device's OpenAI-compatible endpoint). Keys are shown only on
// explicit reveal and rotation asks for confirmation.

type GatewayInfo = { enabled?: boolean; running?: boolean; address?: { host: string; port: number }; apiKey?: { value?: string; path?: string }; models?: unknown[] };
type SettingsPatch = { standaloneLanEnabled?: boolean; standaloneLanPort?: number; enabled?: boolean; [key: string]: unknown };

const GatewayPage: React.FC<OfmPageProps> = ({ summary, reload, t }) => {
    const [gateway, setGateway] = useState<GatewayInfo | null>(null);
    const [keyVisible, setKeyVisible] = useState(false);
    const [keyValue, setKeyValue] = useState('');
    const [lanKey, setLanKey] = useState('');
    const [lanEnabled, setLanEnabled] = useState(false);
    const [lanPort, setLanPort] = useState('0');
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        void getOfmGateway().then(value => { setGateway(value); setError(null); }).catch(err => setError(String(err)));
        void getOfmKey().then(value => setKeyValue(value.key)).catch(() => setKeyValue(''));
        void getOfmLanKey().then(value => setLanKey(value.key)).catch(() => setLanKey(''));
        const settings = summary?.settings ?? {};
        setLanEnabled(settings.standaloneLanEnabled === true);
        setLanPort(String(settings.standaloneLanPort ?? 0));
    }, [summary]);

    const toggleGateway = async () => {
        setBusy(true);
        setNotice(null);
        try {
            await setOfmGateway(!(gateway?.enabled === true));
            setGateway(await getOfmGateway());
            await reload();
            setNotice(t('ofm.gateway.saved'));
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const saveLan = async () => {
        setBusy(true);
        setNotice(null);
        try {
            const port = Number(lanPort);
            await saveOfmSettings({ standaloneLanEnabled: lanEnabled, standaloneLanPort: Number.isInteger(port) && port >= 0 && port <= 65535 ? port : 0 } satisfies SettingsPatch);
            await reload();
            setNotice(t('ofm.gateway.saved'));
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const rotate = async (kind: 'api' | 'lan') => {
        if (!window.confirm(t(kind === 'api' ? 'ofm.gateway.confirmRotate' : 'ofm.gateway.confirmRotateLan'))) return;
        setBusy(true);
        try {
            const result = kind === 'api' ? await rotateOfmKey() : await rotateOfmLanKey();
            if (kind === 'api') { setKeyValue(result.key); setKeyVisible(true); }
            else setLanKey(result.key);
            setNotice(t('ofm.gateway.rotated'));
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const endpoint = gateway?.address ? `http://${gateway.address.host}:${gateway.address.port}` : '';

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-gateway">
            {error && <p style={{ color: 'var(--danger, #c0392b)' }} data-testid="ofm-gateway-error">{t('ofm.loadError', { message: error })}</p>}
            {notice && <p className="opacity-80" data-testid="ofm-gateway-notice">{notice}</p>}

            <div className="rounded-lg border p-2 space-y-2" style={{ borderColor: 'var(--border-color)' }}>
                <div className="flex items-center justify-between">
                    <span>{t('ofm.gateway.switch')}</span>
                    <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                        disabled={busy} data-testid="ofm-gateway-toggle" onClick={() => void toggleGateway()}>
                        {gateway?.enabled === true ? t('ofm.on') : t('ofm.off')}
                    </button>
                </div>
                {endpoint && <p className="opacity-70 break-all" data-testid="ofm-gateway-endpoint">{t('ofm.gateway.endpoint', { endpoint })}</p>}
                <div className="flex items-center gap-2">
                    <span className="opacity-70">{t('ofm.gateway.apiKey')}</span>
                    <code className="break-all flex-1" data-testid="ofm-gateway-key">
                        {keyVisible ? keyValue : '••••••••'}
                    </code>
                    <button type="button" className="px-2 py-1 rounded border" style={{ borderColor: 'var(--border-color)' }}
                        onClick={() => setKeyVisible(value => !value)}>
                        {keyVisible ? t('ofm.hide') : t('ofm.reveal')}
                    </button>
                    <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                        disabled={busy} data-testid="ofm-gateway-rotate" onClick={() => void rotate('api')}>
                        {t('ofm.gateway.rotate')}
                    </button>
                </div>
            </div>

            <div className="rounded-lg border p-2 space-y-2" style={{ borderColor: 'var(--border-color)' }}>
                <div className="font-medium">{t('ofm.gateway.lan')}</div>
                <label className="flex items-center gap-2">
                    <input type="checkbox" checked={lanEnabled} data-testid="ofm-lan-enabled"
                        onChange={event => setLanEnabled(event.target.checked)} />
                    {t('ofm.gateway.lanEnable')}
                </label>
                <label className="flex items-center gap-2">
                    {t('ofm.gateway.lanPort')}
                    <input type="number" min={0} max={65535} value={lanPort} data-testid="ofm-lan-port"
                        className="w-24 px-1 py-0.5 rounded border bg-transparent" style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                        onChange={event => setLanPort(event.target.value)} />
                </label>
                <div className="flex items-center gap-2">
                    <span className="opacity-70">{t('ofm.gateway.lanKey')}</span>
                    <code className="break-all flex-1">{lanKey || '—'}</code>
                    <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                        disabled={busy} data-testid="ofm-lan-rotate" onClick={() => void rotate('lan')}>
                        {t('ofm.gateway.rotate')}
                    </button>
                </div>
                <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                    disabled={busy} data-testid="ofm-lan-save" onClick={() => void saveLan()}>
                    {t('ofm.save')}
                </button>
            </div>

            <div className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--border-color)' }}>
                <div className="font-medium">{t('ofm.gateway.clients')}</div>
                <p className="opacity-70 break-all" data-testid="ofm-gateway-clients">
                    {t('ofm.gateway.clientsDesc', { endpoint: endpoint || '—' })}
                </p>
                <p className="opacity-60">{t('ofm.gateway.modelsCount', { count: String(gateway?.models?.length ?? 0) })}</p>
            </div>
        </div>
    );
};

export default GatewayPage;
