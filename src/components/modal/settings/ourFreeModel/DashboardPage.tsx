import React, { useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { getOfmStats } from '../../../../services/ofmManagement';

// Dashboard page (数据看板): today/all token consumption, average speed,
// cache hit share and success rate from /api/management/stats — privacy
// stays local (the stats file never leaves the device).

type StatsShape = {
    requests?: number;
    requestFailures?: number;
    requestFailuresEstimated?: boolean;
    turns?: number;
    failedTurns?: number;
    recoveredTurns?: number;
    days?: Array<{ day: string; total: number; models: Array<Record<string, unknown> & { model: string }> }>;
    savings?: { tokens?: number; percent?: number; [key: string]: unknown };
    models?: Array<{
        model: string;
        name?: string;
        input?: number;
        output?: number;
        cacheRead?: number;
        calls?: number;
        failed?: number;
        tps?: number | null;
        avgTtftMs?: number | null;
        turns?: number;
    }>;
    [key: string]: unknown;
};

const formatTokens = (value: number): string => {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
    return String(value);
};

const DashboardPage: React.FC<OfmPageProps> = ({ t }) => {
    const [stats, setStats] = useState<StatsShape | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getOfmStats()
            .then(value => { setStats(value); setError(null); })
            .catch(err => setError(err instanceof Error ? err.message : String(err)));
    }, []);

    const today = stats?.days?.length ? stats.days[stats.days.length - 1] : null;
    const todayTokens = today ? today.models.reduce((sum, row) => sum + Number(row.output ?? 0) + Number(row.input ?? 0), 0) : 0;
    const allTokens = (stats?.models ?? []).reduce((sum, row) => sum + Number(row.output ?? 0) + Number(row.input ?? 0), 0);
    const calls = Number(stats?.requests ?? 0);
    const failures = Number(stats?.requestFailures ?? 0);
    const successRate = calls > 0 ? Math.max(0, Math.round(((calls - failures) / calls) * 100)) : null;
    const tpsRows = (stats?.models ?? []).filter(row => typeof row.tps === 'number');
    const avgTps = tpsRows.length > 0 ? Math.round(tpsRows.reduce((sum, row) => sum + Number(row.tps), 0) / tpsRows.length) : null;
    const savingsPercent = typeof stats?.savings?.percent === 'number' ? stats.savings.percent : null;

    const metrics: Array<{ label: string; value: string; testid: string }> = [
        { label: t('ofm.dashboard.todayTokens'), value: formatTokens(todayTokens), testid: 'ofm-metric-today' },
        { label: t('ofm.dashboard.allTokens'), value: formatTokens(allTokens), testid: 'ofm-metric-all' },
        { label: t('ofm.dashboard.avgSpeed'), value: avgTps === null ? '—' : t('ofm.dashboard.tps', { value: avgTps }), testid: 'ofm-metric-tps' },
        { label: t('ofm.dashboard.successRate'), value: successRate === null ? '—' : `${successRate}%`, testid: 'ofm-metric-success' },
        { label: t('ofm.dashboard.savings'), value: savingsPercent === null ? '—' : `${savingsPercent}%`, testid: 'ofm-metric-savings' },
        { label: t('ofm.dashboard.turns'), value: String(stats?.turns ?? 0), testid: 'ofm-metric-turns' },
    ];

    return (
        <div className="space-y-3 text-xs" data-testid="ofm-page-dashboard">
            {error && <p style={{ color: 'var(--danger, #c0392b)' }}>{t('ofm.loadError', { message: error })}</p>}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {metrics.map(metric => (
                    <div key={metric.testid} className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--border-color)' }}>
                        <div className="opacity-60">{metric.label}</div>
                        <div className="text-sm font-semibold" data-testid={metric.testid}>{metric.value}</div>
                    </div>
                ))}
            </div>
            <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left">
                    <thead>
                        <tr className="opacity-60">
                            <th className="py-1 pr-2">{t('ofm.dashboard.model')}</th>
                            <th className="py-1 pr-2">{t('ofm.dashboard.calls')}</th>
                            <th className="py-1 pr-2">{t('ofm.dashboard.tpsShort')}</th>
                            <th className="py-1">{t('ofm.dashboard.ttft')}</th>
                        </tr>
                    </thead>
                    <tbody data-testid="ofm-dashboard-table">
                        {(stats?.models ?? []).slice(0, 30).map(row => (
                            <tr key={row.model} className="border-t" style={{ borderColor: 'var(--border-color)' }}>
                                <td className="py-1 pr-2 truncate max-w-[10rem]" title={row.model}>{row.name || row.model}</td>
                                <td className="py-1 pr-2">{String(row.turns ?? row.calls ?? 0)}</td>
                                <td className="py-1 pr-2">{row.tps == null ? '—' : String(row.tps)}</td>
                                <td className="py-1">{row.avgTtftMs == null ? '—' : `${row.avgTtftMs}ms`}</td>
                            </tr>
                        ))}
                        {(stats?.models ?? []).length === 0 && (
                            <tr><td className="py-2 opacity-60" colSpan={4}>{t('ofm.dashboard.empty')}</td></tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default DashboardPage;
