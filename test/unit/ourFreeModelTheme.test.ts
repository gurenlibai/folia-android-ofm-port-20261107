import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateThemeWithConfiguredAi } from '../../src/services/aiThemeClient';

// test/unit/ourFreeModelTheme.test.ts

describe('Kilo theme generation', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('uses the configured free model, retries truncation, and parses a dual theme', async () => {
        vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ provider: 'our-free-model', ofmModel: 'test/free' }) });
        const fetcher = vi.fn()
            .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: '' }, finish_reason: 'length' }] })))
            .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ light: { name: 'Day' }, dark: { name: 'Night' } }) }, finish_reason: 'stop' }] })));
        vi.stubGlobal('fetch', fetcher);
        const theme = await generateThemeWithConfiguredAi('a sample lyric');
        expect(theme.light.name).toBe('Day');
        expect(theme.dark.name).toBe('Night');
        expect(fetcher).toHaveBeenCalledTimes(2);
        const [url, init] = fetcher.mock.calls[0];
        expect(url).toBe('https://api.kilo.ai/api/gateway/chat/completions');
        expect(JSON.parse(init.body).model).toBe('test/free');
        expect(init.headers.Authorization).toBeUndefined();
    });
});
