import React from 'react';
import type { OfmPageProps } from './FreeModelsPage';

// Request log page (运行日志): per-request detail straight from the
// service's own log file (native tail) — results, timing, first-token,
// speed and token breakdown; failure reasons surface on hover.

type Props = OfmPageProps & {
    logText: string;
    onReloadLog: () => Promise<void>;
};

const RequestLogPage: React.FC<Props> = ({ t, logText, onReloadLog }) => {
    const lines = logText.split('\n').map(line => line.trim()).filter(Boolean);
    // Requests the service logged as failures carry an error-ish marker;
    // keep them visually distinct without hiding anything.
    const isFailure = (line: string) => /error|failed|失败|超时|timeout|HTTP [45]\d\d/i.test(line);

    return (
        <div className="space-y-2 text-xs" data-testid="ofm-page-log">
            <div className="flex items-center justify-between">
                <span className="opacity-70">{t('ofm.log.desc', { count: String(lines.length) })}</span>
                <button type="button" className="px-2 py-1 rounded border" style={{ borderColor: 'var(--border-color)' }}
                    onClick={() => void onReloadLog()}>
                    {t('ofm.refresh')}
                </button>
            </div>
            <pre className="max-h-72 overflow-y-auto rounded-lg p-2 text-[11px] leading-relaxed whitespace-pre-wrap break-all"
                style={{ backgroundColor: 'var(--surface-hover)', color: 'var(--text-secondary)' }}
                data-testid="ofm-log-body">
                {lines.length === 0 ? t('ofm.log.empty') : lines.map((line, index) => (
                    <div key={index} title={line} style={isFailure(line) ? { color: 'var(--danger, #c0392b)' } : undefined}
                        data-testid={isFailure(line) ? `ofm-log-failure-${index}` : undefined}>
                        {line}
                    </div>
                ))}
            </pre>
        </div>
    );
};

export default RequestLogPage;
