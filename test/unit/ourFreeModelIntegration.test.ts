import { describe, expect, it, vi } from 'vitest';
import { buildAiEnv, DEFAULT_AI_SETTINGS, isAiConfigured } from '../../src/services/aiSettings';
import { requestFreeModelChat } from '../../src/services/ourFreeModelClient';
// @ts-ignore Shared JavaScript module has no declaration file.
import { segmentLyricLines } from '../../shared/lyricSegmentationService.mjs';

// test/unit/ourFreeModelIntegration.test.ts

describe('Kilo provider integration', () => {
    it('does not pass saved provider credentials to Kilo', () => {
        const env = buildAiEnv({ ...DEFAULT_AI_SETTINGS, provider: 'our-free-model', geminiApiKey: 'secret-g', openaiApiKey: 'secret-o' });
        expect(env.GEMINI_API_KEY).toBeUndefined();
        expect(env.OPENAI_API_KEY).toBeUndefined();
        expect(isAiConfigured({ ...DEFAULT_AI_SETTINGS, provider: 'our-free-model' })).toBe(true);
    });

    it('reports truncation and preserves empty content without using reasoning as an answer', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: '', reasoning: 'private' }, finish_reason: 'length' }] })));
        const result = await requestFreeModelChat('test/free', [{ role: 'user', content: 'hi' }], 64, fetcher);
        expect(result).toMatchObject({ text: '', finishReason: 'length' });
        expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();
    });

    it('does not expose an upstream error body that could echo a prompt', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response('private lyric fragment', { status: 429 }));
        await expect(requestFreeModelChat('test/free', [{ role: 'user', content: 'private lyric fragment' }], 64, fetcher))
            .rejects.toThrow('Kilo API error (429)');
        await expect(segmentLyricLines(['private lyric fragment'], { AI_PROVIDER: 'our-free-model', OPENAI_API_MODEL: 'test/free' }, fetcher))
            .rejects.not.toThrow('private lyric fragment');
    });

    it('segments through the fixed public endpoint without authorization', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ lines: [['hello', ' world']] }) }, finish_reason: 'stop' }] })));
        const result = await segmentLyricLines(['hello world'], {
            AI_PROVIDER: 'our-free-model', OPENAI_API_URL: 'https://evil.invalid', OPENAI_API_KEY: 'secret', OPENAI_API_MODEL: 'test/free',
        }, fetcher);
        expect(result).toEqual([['hello', ' world']]);
        expect(fetcher.mock.calls[0][0]).toBe('https://api.kilo.ai/api/gateway/chat/completions');
        expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();
    });
});
