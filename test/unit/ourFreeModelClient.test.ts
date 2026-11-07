import { describe, expect, it, vi } from 'vitest';
import { fetchFreeModels, KILO_GATEWAY_URL } from '../../src/services/ourFreeModelClient';

// test/unit/ourFreeModelClient.test.ts

describe('Kilo free model catalog', () => {
    it('only returns explicitly free models and preserves unknown privacy information', async () => {
        const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [
            { id: 'free', name: 'Free', isFree: true, context_length: 1024, mayTrainOnYourPrompts: true },
            { id: 'unknown-privacy', isFree: true },
            { id: 'paid', isFree: false },
            { id: 'unspecified' },
            { id: '', isFree: true }, null,
        ] }), { status: 200 }));
        await expect(fetchFreeModels(fetcher)).resolves.toEqual([
            { id: 'free', name: 'Free', contextLength: 1024, mayTrainOnYourPrompts: true },
            { id: 'unknown-privacy', name: 'unknown-privacy', contextLength: null, mayTrainOnYourPrompts: null },
        ]);
        expect(fetcher).toHaveBeenCalledWith(`${KILO_GATEWAY_URL}/models`, { headers: { accept: 'application/json' } });
    });

    it('reports HTTP and malformed catalog errors', async () => {
        await expect(fetchFreeModels(vi.fn().mockResolvedValue(new Response('', { status: 429 })))).rejects.toThrow('HTTP 429');
        await expect(fetchFreeModels(vi.fn().mockResolvedValue(new Response('{}')))).rejects.toThrow('Invalid Kilo model catalog');
    });
});
