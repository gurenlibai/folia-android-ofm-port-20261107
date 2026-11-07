import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildAiEnv, DEFAULT_AI_SETTINGS, readAiSettings, writeAiSettings } from '../../src/services/aiSettings';

// test/unit/ourFreeModelSettings.test.ts

describe('free-model settings persistence', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('migrates old settings and preserves other providers when selecting the free model', () => {
        const store = new Map<string, string>([['foliaAiProviderSettings', JSON.stringify({ provider: 'openai', openaiApiKey: 'saved-key' })]]);
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => store.get(key) ?? null,
            setItem: (key: string, value: string) => store.set(key, value),
        });
        expect(readAiSettings().ofmModel).toBe(DEFAULT_AI_SETTINGS.ofmModel);
        writeAiSettings({ provider: 'our-free-model', ofmModel: 'liquid/test:free' });
        const settings = readAiSettings();
        expect(settings.provider).toBe('our-free-model');
        expect(settings.openaiApiKey).toBe('saved-key');
        expect(buildAiEnv(settings).OPENAI_API_KEY).toBeUndefined();
        writeAiSettings({ provider: 'openai' });
        expect(readAiSettings().openaiApiKey).toBe('saved-key');
    });

    it('safely falls back for malformed storage', () => {
        vi.stubGlobal('localStorage', { getItem: () => '{invalid' });
        expect(readAiSettings()).toEqual(DEFAULT_AI_SETTINGS);
    });
});
