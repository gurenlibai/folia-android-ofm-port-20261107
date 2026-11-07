// src/services/ofmProvider.ts
// Local-first routing for the "free model" provider.
//
// When the embedded service is ready, the request goes to the loopback gateway,
// which owns the complete catalog: anonymous lanes, Kilo, account channels and
// combos. If the runtime cannot start (web build, broken device, unsupported
// ABI) we fall back to the original direct-Kilo path so the feature never dies.

import type { AiSettings } from './aiSettings';
import {
    getCachedOfmApiKey,
    isOfmRuntimeSupported,
    readOfmStatus,
    waitForOfmReady,
} from './ofmRuntime';
import { requestOfmChat, type OfmChatMessage } from './ofmGateway';
import { requestFreeModelChat } from './ourFreeModelClient';
import { requestKiloRoute } from './ourFreeModelRoute';

export interface OfmAnswer {
    text: string;
    finishReason: string;
    status: number;
    textLength: number;
}

const localModels = (settings: AiSettings): string[] => (
    [...new Set([settings.ofmModel, ...settings.ofmFallbackModels].map(id => id.trim()).filter(Boolean))]
);

const shouldUseLocal = async (): Promise<boolean> => {
    if (!isOfmRuntimeSupported()) return false;
    if (getCachedOfmApiKey()) return true;
    try {
        const status = await waitForOfmReady(20_000);
        return status.running && status.hasKey;
    } catch {
        return false;
    }
};

/**
 * Try the local gateway model chain. A 4xx from one model is not fatal for the
 * chain: the next configured model gets its turn, mirroring Kilo routing.
 */
const requestLocalChain = async (
    settings: AiSettings,
    messages: OfmChatMessage[],
    maxTokens: number,
    effort?: string,
): Promise<{ model: string; answer: OfmAnswer }> => {
    const models = localModels(settings);
    if (!models.length) throw new Error('No free model selected');
    let lastError: unknown = null;
    for (const model of models) {
        try {
            const result = await requestOfmChat(model, messages, maxTokens, effort);
            if (!result.text.trim()) throw new Error(`Model returned an empty response (finish=${result.finishReason})`);
            return { model, answer: result };
        } catch (error) {
            lastError = error;
        }
    }
    throw lastError instanceof Error ? lastError : new Error('Local model chain failed');
};

export const requestOurFreeModel = async (
    settings: AiSettings,
    messages: OfmChatMessage[],
    maxTokens = 8192,
    effort?: string,
): Promise<{ model: string; answer: OfmAnswer }> => {
    if (await shouldUseLocal()) {
        try {
            return await requestLocalChain(settings, messages, maxTokens, effort);
        } catch (error) {
            // A local failure on a network lane should not strand the user:
            // fall through to the direct lane only when the service itself is up.
            const status = await readOfmStatus().catch(() => null);
            if (!status?.running) throw error;
        }
    }
    return requestKiloRoute(settings, id => requestFreeModelChat(id, messages, maxTokens));
};

/** A local-first connection test that reports which lane answered. */
export const testOurFreeModelConnection = async (
    settings: AiSettings,
): Promise<{ model: string; answer: OfmAnswer; lane: 'local' | 'kilo' }> => {
    if (await shouldUseLocal()) {
        try {
            const routed = await requestLocalChain(settings, [{ role: 'user', content: 'Reply with hello.' }], 2048);
            return { ...routed, lane: 'local' };
        } catch (error) {
            const status = await readOfmStatus().catch(() => null);
            if (!status?.running) throw error;
        }
    }
    const routed = await requestKiloRoute(settings, id => requestFreeModelChat(id, [{ role: 'user', content: 'Reply with hello.' }], 2048));
    return { model: routed.model, answer: routed.answer, lane: 'kilo' };
};
