// @ts-ignore -- browser-compatible port of an upstream plain ESM module.
import { comboChain } from './ourFreeModelCombos.mjs';

// src/services/ourFreeModelComboRequest.ts
// Non-streaming combo execution building block. It is not yet wired into the provider UI.

export interface ComboCandidate {
    id: string;
    [key: string]: unknown;
}

export interface ComboAnswer {
    text: string;
    finishReason: string;
}

/** Try candidates in the upstream order; an empty answer is not a committed response. */
export async function requestComboAnswer<T extends ComboAnswer>(
    entry: ComboCandidate,
    catalog: ComboCandidate[],
    request: (candidate: ComboCandidate) => Promise<T>,
    options: Record<string, unknown> = {},
): Promise<{ model: string; answer: T }> {
    const candidates = comboChain(entry, catalog, options) as ComboCandidate[];
    if (candidates.length === 0) throw new Error('Combo has no available model');
    let attempted = 0;
    for (const candidate of candidates) {
        attempted += 1;
        try {
            const answer = await request(candidate);
            if (typeof answer.text === 'string' && answer.text.trim()) return { model: candidate.id, answer };
        } catch (error) {
            if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') throw error;
            // Try the next model. Upstream error text is deliberately not logged or copied.
        }
    }
    throw new Error(`Combo failed to produce an answer after ${attempted} model attempts`);
}
