import React, { useCallback, useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { cancelOfmEacLogin, getOfmEacStatus, logoutOfmEac, startOfmEacLogin } from '../../../../services/ofmManagement';

// EAC models page (EAC 模型): server-authorized GitHub channel authorization.
// The UI only reflects what the server reports — it never bypasses host or
// server authorization (README acceptance 3).

type EacState = {
    authorized?: boolean;
    login?: string;
    user?: string;
    [key: string]: unknown;
};

const EacModelsPage: React.FC<OfmPageProps> = ({ t }) => {
    const [state, setState] = useState<EacState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [loginLink, setLoginLink] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        try {
            setState(await getOfmEacStatus() as EacState);
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    }, []);

    useEffect(() => { void refresh(); }, [refresh]);

    // Poll while a login flow is open (server returns pending until settlement).
    useEffect(() => {
        if (!loginLink) return;
        const timer = setInterval(() => {
            void getOfmEacStatus().then(value => {
                const next = value as EacState;
                setState(next);
                if (next.authorized || next.login === undefined) setLoginLink(null);
            }).catch(() => { /* transient poll failure — next tick retries */ });
        }, 2000);
        return () => clearInterval(timer);
    }, [loginLink]);

    const start = async () => {
        setBusy(true);
        try {
            const result = await startOfmEacLogin() as { link?: string; url?: string };
            setLoginLink(result.link ?? result.url ?? '');
            await refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const cancel = async () => {
        if (!loginLink) return;
        setBusy(true);
        try {
            await cancelOfmEacLogin(loginLink);
            setLoginLink(null);
            await refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const logout = async () => {
        setBusy(true);
        try {
            await logoutOfmEac();
            await refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const authorized = state?.authorized === true;

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-eac">
            <p className="opacity-70">{t('ofm.eac.desc')}</p>
            <p data-testid="ofm-eac-status">
                {authorized ? t('ofm.eac.authorized', { user: String(state?.user ?? '') }) : t('ofm.eac.unauthorized')}
            </p>
            {error && <p style={{ color: 'var(--danger, #c0392b)' }}>{t('ofm.loadError', { message: error })}</p>}
            <div className="flex gap-2">
                {!authorized && !loginLink && (
                    <button type="button" className="px-2 py-1 rounded-lg border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                        disabled={busy} data-testid="ofm-eac-start" onClick={() => void start()}>
                        {t('ofm.eac.startLogin')}
                    </button>
                )}
                {loginLink && (
                    <button type="button" className="px-2 py-1 rounded-lg border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                        disabled={busy} data-testid="ofm-eac-cancel" onClick={() => void cancel()}>
                        {t('ofm.eac.cancelLogin')}
                    </button>
                )}
                {authorized && (
                    <button type="button" className="px-2 py-1 rounded-lg border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                        disabled={busy} data-testid="ofm-eac-logout" onClick={() => void logout()}>
                        {t('ofm.eac.logout')}
                    </button>
                )}
            </div>
            {loginLink && (
                <p className="break-all opacity-80" data-testid="ofm-eac-link">{t('ofm.eac.pending', { link: loginLink })}</p>
            )}
        </div>
    );
};

export default EacModelsPage;
