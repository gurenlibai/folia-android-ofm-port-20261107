import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestComboAnswer } from '../../src/services/ourFreeModelComboRequest';
// @ts-ignore -- upstream-compatible ESM module.
import { resetRotation } from '../../src/services/ourFreeModelCombos.mjs';

// test/unit/ourFreeModelComboRequest.test.ts

const catalog = [{ id: 'free/a' }, { id: 'free/b' }, { id: 'free/c' }];
const entry = { id: 'combo:test', combo: catalog.map(row => row.id), strategy: 'fallback' };

describe('non-streaming combo execution', () => {
    beforeEach(() => resetRotation());

    it('advances on failure or empty content and returns the first answer', async () => {
        const send = vi.fn()
            .mockRejectedValueOnce(new Error('upstream error containing sensitive input'))
            .mockResolvedValueOnce({ text: ' ', finishReason: 'length' })
            .mockResolvedValueOnce({ text: 'answer', finishReason: 'stop' });
        await expect(requestComboAnswer(entry, catalog, send)).resolves.toEqual({ model: 'free/c', answer: { text: 'answer', finishReason: 'stop' } });
        expect(send.mock.calls.map(([candidate]) => candidate.id)).toEqual(['free/a', 'free/b', 'free/c']);
    });

    it('does not leak candidate errors when all candidates fail', async () => {
        const send = vi.fn().mockRejectedValue(new Error('sensitive lyrics'));
        await expect(requestComboAnswer(entry, catalog, send)).rejects.toThrow('Combo failed to produce an answer after 3 model attempts');
        await expect(requestComboAnswer(entry, catalog, send)).rejects.not.toThrow('sensitive lyrics');
    });

    it('does not advance after cancellation', async () => {
        const send = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
        await expect(requestComboAnswer(entry, catalog, send)).rejects.toMatchObject({ name: 'AbortError' });
        expect(send).toHaveBeenCalledTimes(1);
    });

    it('rotates the first candidate across turns', async () => {
        const send = vi.fn().mockResolvedValue({ text: 'ok', finishReason: 'stop' });
        const rotating = { ...entry, strategy: 'round-robin', stickyLimit: 1 };
        const first = await requestComboAnswer(rotating, catalog, send);
        const second = await requestComboAnswer(rotating, catalog, send);
        expect([first.model, second.model]).toEqual(['free/a', 'free/b']);
    });
});
