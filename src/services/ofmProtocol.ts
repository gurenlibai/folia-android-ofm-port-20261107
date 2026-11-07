// src/services/ofmProtocol.ts
// Pure wire-format helpers for the embedded service. Kept free of Capacitor and
// DOM imports so they can be unit-tested and reused by the worker build.

export interface OfmModelDescriptor {
    id: string;
    name: string;
    contextLength: number | null;
    efforts: string[];
    defaultEffort: string;
    ownedBy: string;
}

export type OfmEffort = 'light' | 'balanced' | 'deep';

export const normalizeOfmEffort = (value: unknown): OfmEffort => (
    value === 'light' || value === 'deep' ? value : 'balanced'
);

const modelName = (id: string): string => {
    const tail = id.split('/').pop() || id;
    return tail.replace(/-free$/i, '').replace(/-/g, ' ');
};

/** Parse `GET /v1/models`; malformed rows are dropped rather than crashing the picker. */
export const parseOfmCatalogPayload = (payload: unknown): OfmModelDescriptor[] => {
    if (!payload || typeof payload !== 'object' || !('data' in payload) || !Array.isArray((payload as { data?: unknown }).data)) {
        throw new Error('Local model catalog is malformed');
    }
    return (payload as { data: unknown[] }).data.flatMap((item): OfmModelDescriptor[] => {
        if (!item || typeof item !== 'object') return [];
        const model = item as Record<string, unknown>;
        if (typeof model.id !== 'string' || !model.id.trim()) return [];
        return [{
            id: model.id,
            name: modelName(model.id),
            contextLength: typeof model.context_window === 'number' ? model.context_window : null,
            efforts: Array.isArray(model.x_ofm_efforts)
                ? model.x_ofm_efforts.filter((value): value is string => typeof value === 'string')
                : [],
            defaultEffort: typeof model.x_ofm_effort_default === 'string' && model.x_ofm_effort_default
                ? model.x_ofm_effort_default
                : 'balanced',
            ownedBy: typeof model.owned_by === 'string' ? model.owned_by : '',
        }];
    });
};

export const textFromOfmContent = (content: unknown): string => {
    if (typeof content === 'string') return content;
    if (!Array.isArray(content)) return '';
    return content
        .filter((part): part is { type?: string; text?: string } => Boolean(part) && typeof part === 'object')
        .filter((part) => part.type === 'text')
        .map((part) => part.text || '')
        .join('');
};

export interface OfmSseFrame {
    delta: string;
    finishReason: string | null;
}

/**
 * Decode one SSE line into a delta. `[DONE]`, comments and vendor-specific
 * frames return null: they are valid keep-alives, not failures.
 */
export const parseOfmSseLine = (line: string): OfmSseFrame | null => {
    if (!line.startsWith('data:')) return null;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return null;
    try {
        const event = JSON.parse(payload);
        const choice = event?.choices?.[0];
        const delta = textFromOfmContent(choice?.delta?.content);
        const finishReason = typeof choice?.finish_reason === 'string' && choice.finish_reason
            ? choice.finish_reason
            : null;
        return { delta, finishReason };
    } catch {
        return null;
    }
};
