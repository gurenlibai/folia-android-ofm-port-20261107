// src/services/ofmGateway.ts
// Typed client for the embedded service's OpenAI-compatible gateway.
//
// Every call targets 127.0.0.1 and carries the locally generated key. Nothing
// here forwards user prompts to a third party except through the configured
// upstream lanes, which is the product's entire purpose.

import { createAiFetch } from './aiNativeFetch';
import {
    getOfmApiKey,
    readOfmStatus,
    startOfmStream,
    type OfmRuntimeStatus,
} from './ofmRuntime';
import {
    parseOfmCatalogPayload,
    parseOfmSseLine,
    textFromOfmContent,
    type OfmModelDescriptor,
} from './ofmProtocol';

export type OfmModel = OfmModelDescriptor;

export interface OfmChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface OfmChatResult {
    text: string;
    finishReason: string;
    status: number;
    textLength: number;
    model: string;
}

/** A ready service is required; callers should waitForOfmReady() first. */
const requireStatus = async (): Promise<OfmRuntimeStatus> => {
    const status = await readOfmStatus();
    if (!status?.running || !status.hasKey) throw new Error('Local free-model service is not ready');
    return status;
};

const authHeaders = async (): Promise<Record<string, string>> => ({
    authorization: `Bearer ${await getOfmApiKey()}`,
});

export const fetchOfmModelCatalog = async (): Promise<OfmModel[]> => {
    const status = await requireStatus();
    const response = await createAiFetch()(`${status.url}/v1/models`, {
        headers: { accept: 'application/json', ...(await authHeaders()) },
    });
    if (!response.ok) throw new Error(`Local model catalog returned HTTP ${response.status}`);
    return parseOfmCatalogPayload(await response.json());
};

export const requestOfmChat = async (
    model: string,
    messages: OfmChatMessage[],
    maxTokens = 8192,
    effort?: string,
): Promise<OfmChatResult> => {
    const status = await requireStatus();
    const response = await createAiFetch()(`${status.url}/v1/chat/completions`, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(await authHeaders()),
        },
        body: JSON.stringify({
            model: model.trim(),
            messages,
            stream: false,
            max_tokens: maxTokens,
            ...(effort ? { reasoning_effort: effort } : {}),
        }),
    });
    if (!response.ok) {
        // The gateway can echo prompts in an error body; never surface it.
        throw new Error(`Local gateway error (${response.status})`);
    }
    const data = await response.json();
    const choice = data?.choices?.[0];
    const text = textFromOfmContent(choice?.message?.content);
    const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : 'unknown';
    return { text, finishReason, status: response.status, textLength: text.length, model };
};

/**
 * Streaming variant. Resolves once the native stream ends; `onDelta` receives
 * incremental text so the UI can paint as tokens arrive.
 */
export const requestOfmChatStream = async (
    model: string,
    messages: OfmChatMessage[],
    maxTokens = 8192,
    effort?: string,
    onDelta?: (delta: string) => void,
    signal?: AbortSignal,
): Promise<OfmChatResult> => {
    const status = await requireStatus();
    let text = '';
    let finishReason = 'unknown';
    let terminalStatus = 0;
    let ended = false;
    let handle: { requestId: string; cancel: () => Promise<void> } | null = null;
    const headers = {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...(await authHeaders()),
    };

    const done = new Promise<void>((resolve) => {
        void startOfmStream({
            url: `${status.url}/v1/chat/completions`,
            headers,
            body: JSON.stringify({
                model: model.trim(),
                messages,
                stream: true,
                max_tokens: maxTokens,
                ...(effort ? { reasoning_effort: effort } : {}),
            }),
            onLine: (line) => {
                const frame = parseOfmSseLine(line);
                if (!frame) return;
                if (frame.delta) {
                    text += frame.delta;
                    onDelta?.(frame.delta);
                }
                if (frame.finishReason) finishReason = frame.finishReason;
            },
            onEnd: (end) => {
                terminalStatus = end.status;
                ended = true;
                resolve();
            },
        })
            .then((value) => {
                handle = value;
                if (signal?.aborted) void value.cancel();
            })
            .catch(() => resolve());
    });

    const onAbort = () => { void handle?.cancel(); };
    signal?.addEventListener('abort', onAbort, { once: true });
    await done;
    signal?.removeEventListener('abort', onAbort);
    if (!ended) throw new Error('Local gateway stream ended unexpectedly');
    if (terminalStatus >= 400) throw new Error(`Local gateway error (${terminalStatus})`);
    return { text, finishReason, status: terminalStatus || 200, textLength: text.length, model };
};
