import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_SETTINGS } from '../../src/services/aiSettings';
import { requestKiloRoute } from '../../src/services/ourFreeModelRoute';
import { segmentLyricsWithAi } from '../../src/services/lyricSegmentationAi';
// @ts-ignore -- browser-compatible upstream module.
import { resetRotation } from '../../src/services/ourFreeModelCombos.mjs';

// test/unit/ourFreeModelRoute.test.ts

describe('Kilo routing integration', () => {
    beforeEach(() => resetRotation());
    afterEach(() => vi.unstubAllGlobals());

    it('retains the original error for the default single-model path', async () => {
        await expect(requestKiloRoute(DEFAULT_AI_SETTINGS, async () => { throw new Error('HTTP 429'); })).rejects.toThrow('HTTP 429');
    });

    it('falls back and rotates based on settings', async () => {
        const settings = { ...DEFAULT_AI_SETTINGS, ofmModel: 'free/a', ofmFallbackModels: ['free/b'], ofmRoutingStrategy: 'round-robin' as const };
        const send = vi.fn(async (model: string) => ({ text: model, finishReason: 'stop' }));
        expect((await requestKiloRoute(settings, send)).model).toBe('free/a');
        expect((await requestKiloRoute(settings, send)).model).toBe('free/b');
        const fallback = vi.fn(async (model: string) => { if (model === 'free/a') throw new Error('429'); return { text: 'ok', finishReason: 'stop' }; });
        expect((await requestKiloRoute({ ...settings, ofmRoutingStrategy: 'fallback' }, fallback)).model).toBe('free/b');
    });

    it('routes segmentation through the native bridge to a backup model after failure', async () => {
        const settings = { ...DEFAULT_AI_SETTINGS, provider: 'our-free-model', ofmModel: 'free/a', ofmFallbackModels: ['free/b'] };
        const storage = { getItem: (key: string) => key === 'foliaAiProviderSettings' ? JSON.stringify(settings) : null };
        const httpRequest = vi.fn(async (options: { bodyText: string }) => {
            const model = JSON.parse(options.bodyText).model;
            const body = model === 'free/a' ? 'rate limited' : JSON.stringify({ choices: [{ message: { content: JSON.stringify({ lines: [['hello', ' world']] }) }, finish_reason: 'stop' }] });
            return { status: model === 'free/a' ? 429 : 200, headers: [{ name: 'content-type', value: 'application/json' }], bodyBase64: Buffer.from(body).toString('base64') };
        });
        vi.stubGlobal('localStorage', storage);
        vi.stubGlobal('window', { localStorage: storage, Capacitor: { getPlatform: () => 'android', Plugins: { FoliaNative: { httpRequest } } } });
        const result = await segmentLyricsWithAi(['hello world']);
        expect(result.boundaries).toEqual([['hello', ' world']]);
        expect(httpRequest.mock.calls.map(([options]) => JSON.parse(options.bodyText).model)).toEqual(['free/a', 'free/b']);
    });
});
