import React, { useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { checkOfmDesktopUpdate, getOfmDesktopUpdate } from '../../../../services/ofmManagement';

// Plugin upgrade page (插件升级): version display and the upstream update
// check. On Android the shipped artifact IS the Folia APK — desktop hot
// reload and binary replacement do not apply, so the page states that
// plainly instead of pretending a desktop upgrade path exists.

const UpgradePage: React.FC<OfmPageProps> = ({ summary, t }) => {
    const [status, setStatus] = useState<Record<string, unknown> | null>(null);
    const [checkResult, setCheckResult] = useState<Record<string, unknown> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const runCheck = async (mode: 'status' | 'check') => {
        setBusy(true);
        try {
            const value = mode === 'status' ? await getOfmDesktopUpdate() : await checkOfmDesktopUpdate();
            setStatus(value);
            setCheckResult(value);
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const current = String((status as { current?: string } | null)?.current ?? summary?.version ?? '—');
    const update = checkResult as { updateAvailable?: boolean; latest?: string; note?: string } | null;

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-upgrade">
            <p className="opacity-70">{t('ofm.upgrade.desc')}</p>
            <div className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--border-color)' }}>
                <div className="flex items-center justify-between">
                    <span className="opacity-60">{t('ofm.upgrade.current')}</span>
                    <code data-testid="ofm-upgrade-current">{current}</code>
                </div>
                <div className="flex gap-2 pt-1">
                    <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                        disabled={busy} data-testid="ofm-upgrade-check" onClick={() => void runCheck('check')}>
                        {t('ofm.upgrade.check')}
                    </button>
                </div>
                {update && (
                    <p className="opacity-80" data-testid="ofm-upgrade-result">
                        {update.updateAvailable
                            ? t('ofm.upgrade.available', { latest: String(update.latest ?? '') })
                            : t('ofm.upgrade.upToDate')}
                    </p>
                )}
                {error && <p style={{ color: 'var(--danger, #c0392b)' }}>{t('ofm.loadError', { message: error })}</p>}
            </div>
            <p className="opacity-60" data-testid="ofm-upgrade-android-note">{t('ofm.upgrade.androidNote')}</p>
        </div>
    );
};

export default UpgradePage;
