import { createAiFetch } from './aiNativeFetch';

// src/services/ourFreeModelClient.ts
// Kilo's public catalog and non-streaming chat; model availability may change upstream.

export const KILO_GATEWAY_URL = 'https://api.kilo.ai/api/gateway';
export const KILO_DEFAULT_MODEL = 'kilo-auto/free';

export interface FreeModel {
    id: string;
    name: string;
    contextLength: number | null;
    mayTrainOnYourPrompts: boolean | null;
}

/** Load the current catalog, retaining only models explicitly marked free. */
export async function fetchFreeModels(fetcher: typeof fetch = createAiFetch()): Promise<FreeModel[]> {
    const response = await fetcher(`${KILO_GATEWAY_URL}/models`, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Kilo model catalog returned HTTP ${response.status}`);
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== 'object' || !('data' in payload) || !Array.isArray(payload.data)) {
        throw new Error('Invalid Kilo model catalog response');
    }
    return payload.data.flatMap((item: unknown): FreeModel[] => {
        if (!item || typeof item !== 'object') return [];
        const model = item as Record<string, unknown>;
        if (model.isFree !== true || typeof model.id !== 'string' || !model.id.trim()) return [];
        return [{
            id: model.id,
            name: typeof model.name === 'string' && model.name.trim() ? model.name : model.id,
            contextLength: typeof model.context_length === 'number' && Number.isFinite(model.context_length)
                ? model.context_length : null,
            mayTrainOnYourPrompts: typeof model.mayTrainOnYourPrompts === 'boolean'
                ? model.mayTrainOnYourPrompts : null,
        }];
    });
}

/** Send only text messages; never send credentials to the public gateway. */
export async function requestFreeModelChat(
    model: string,
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    maxTokens = 8192,
    fetcher: typeof fetch = createAiFetch(),
): Promise<{ text: string; finishReason: string; status: number; textLength: number }> {
    const response = await fetcher(`${KILO_GATEWAY_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ model: model.trim() || KILO_DEFAULT_MODEL, messages, stream: false, max_tokens: maxTokens }),
    });
    if (!response.ok) {
        const detail = (await response.text().catch(() => '')).slice(0, 300);
        throw new Error(`Kilo API error (${response.status})${detail ? `: ${detail}` : ''}`);
    }
    const data = await response.json();
    const choice = data?.choices?.[0];
    const content = choice?.message?.content;
    const text = typeof content === 'string' ? content : Array.isArray(content)
        ? content.filter((part: { type?: string }) => part?.type === 'text').map((part: { text?: string }) => part.text || '').join('') : '';
    const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : 'unknown';
    return { text, finishReason, status: response.status, textLength: text.length };
}
