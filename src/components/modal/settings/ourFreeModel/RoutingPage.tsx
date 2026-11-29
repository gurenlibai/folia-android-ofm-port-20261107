import React, { useCallback, useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { getOfmRouting, previewOfmRouting, removeOfmRouting, saveOfmRouting } from '../../../../services/ofmManagement';

// Routing page (路由): the downgrade-chain editor (降级链编辑器) against the
// same management contract the offline routing suite pins — create omits
// `id` (name-derived), updates send it back, self-references and cycles are
// rejected by the server, and preview orders members by intersection.

type Combo = {
    id?: string;
    name?: string;
    strategy?: string;
    models?: string[];
    enabled?: boolean;
    [key: string]: unknown;
};

const RoutingPage: React.FC<OfmPageProps> = ({ summary, t }) => {
    const [combos, setCombos] = useState<Combo[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [draftName, setDraftName] = useState('');
    const [draftModels, setDraftModels] = useState<string[]>([]);
    const [preview, setPreview] = useState<string[] | null>(null);

    const catalogIds = (summary?.catalog ?? []).map(row => row.id);

    const refresh = useCallback(async () => {
        try {
            const list = await getOfmRouting() as { combos?: Combo[] };
            setCombos(list.combos ?? []);
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    }, []);

    useEffect(() => { void refresh(); }, [refresh]);

    const create = async () => {
        if (!draftName.trim() || draftModels.length === 0) return;
        setBusy(true);
        setNotice(null);
        try {
            // New chains omit `id`: routing derives comboId(name) — sending an
            // id on create is an update and fails with 路由组不存在.
            await saveOfmRouting({ name: draftName.trim(), strategy: 'fallback', models: draftModels, enabled: true });
            setDraftName('');
            setDraftModels([]);
            await refresh();
            setNotice(t('ofm.routing.created'));
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const remove = async (combo: Combo) => {
        if (!combo.id) return;
        setBusy(true);
        try {
            await removeOfmRouting({ id: combo.id });
            await refresh();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const previewChain = async (combo: Combo) => {
        setBusy(true);
        try {
            const result = await previewOfmRouting({ id: combo.id, models: combo.models ?? [] }) as { order?: string[]; capacity?: number };
            setPreview(result.order ?? []);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const toggleModel = (id: string, checked: boolean) => {
        setDraftModels(models => checked ? [...models, id] : models.filter(value => value !== id));
    };

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-routing">
            <p className="opacity-70">{t('ofm.routing.desc')}</p>
            {error && <p style={{ color: 'var(--danger, #c0392b)' }} data-testid="ofm-routing-error">{t('ofm.loadError', { message: error })}</p>}
            {notice && <p className="opacity-80" data-testid="ofm-routing-notice">{notice}</p>}
            {preview && (
                <p className="opacity-80" data-testid="ofm-routing-preview">{t('ofm.routing.previewOrder', { order: preview.join(' → ') })}</p>
            )}

            <div className="rounded-lg border p-2 space-y-2" style={{ borderColor: 'var(--border-color)' }}>
                <div className="font-medium">{t('ofm.routing.create')}</div>
                <input
                    className="w-full px-2 py-1 rounded border bg-transparent"
                    style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                    placeholder={t('ofm.routing.namePlaceholder')}
                    value={draftName} data-testid="ofm-routing-name"
                    onChange={event => setDraftName(event.target.value)}
                />
                <fieldset className="space-y-1">
                    <legend className="opacity-60">{t('ofm.routing.members')}</legend>
                    {catalogIds.map(id => (
                        <label key={id} className="flex items-center gap-2 py-0.5">
                            <input type="checkbox" checked={draftModels.includes(id)} data-testid={`ofm-routing-model-${id}`}
                                onChange={event => toggleModel(id, event.target.checked)} />
                            <span className="truncate">{id}</span>
                        </label>
                    ))}
                    {catalogIds.length === 0 && <span className="opacity-60">{t('ofm.free.empty')}</span>}
                </fieldset>
                <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                    disabled={busy || !draftName.trim() || draftModels.length === 0} data-testid="ofm-routing-create"
                    onClick={() => void create()}>
                    {t('ofm.routing.createAction')}
                </button>
            </div>

            <ul className="space-y-2" data-testid="ofm-routing-list">
                {combos.map(combo => (
                    <li key={combo.id ?? combo.name} className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--border-color)' }}>
                        <div className="flex items-center justify-between gap-2">
                            <span className="font-medium truncate">{combo.name || combo.id}</span>
                            <span className="opacity-60">{combo.strategy ?? 'fallback'}</span>
                        </div>
                        <p className="opacity-70 break-all">{(combo.models ?? []).join(' → ')}</p>
                        <div className="flex gap-2">
                            <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                                disabled={busy} data-testid={`ofm-routing-preview-${combo.id}`}
                                onClick={() => void previewChain(combo)}>
                                {t('ofm.routing.preview')}
                            </button>
                            <button type="button" className="px-2 py-1 rounded border disabled:opacity-40" style={{ borderColor: 'var(--border-color)' }}
                                disabled={busy} data-testid={`ofm-routing-remove-${combo.id}`}
                                onClick={() => void remove(combo)}>
                                {t('ofm.remove')}
                            </button>
                        </div>
                    </li>
                ))}
                {combos.length === 0 && <li className="opacity-60">{t('ofm.routing.empty')}</li>}
            </ul>
        </div>
    );
};

export default RoutingPage;
