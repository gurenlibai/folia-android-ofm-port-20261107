import type { AiSettings } from './aiSettings';
import { requestComboAnswer, type ComboAnswer } from './ourFreeModelComboRequest';

// src/services/ourFreeModelRoute.ts
// Kilo-only non-streaming model chain; default settings preserve the single-model path.

/** Route a request through the selected Kilo models, without leaking failures or prompt text. */
export async function requestKiloRoute<T extends ComboAnswer>(
    settings: AiSettings,
    request: (model: string) => Promise<T>,
): Promise<{ model: string; answer: T }> {
    const models = [...new Set([settings.ofmModel, ...settings.ofmFallbackModels].map(id => id.trim()).filter(Boolean))];
    if (!models.length) throw new Error('No Kilo model selected');
    if (models.length === 1) return { model: models[0], answer: await request(models[0]) };
    const entry = { id: 'combo:folia-kilo', combo: models, strategy: settings.ofmRoutingStrategy, stickyLimit: 1 };
    return requestComboAnswer(entry, models.map(id => ({ id })), candidate => request(candidate.id));
}
