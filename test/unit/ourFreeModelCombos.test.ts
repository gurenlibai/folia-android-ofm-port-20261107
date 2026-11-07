import { describe, expect, it, beforeEach } from 'vitest';
// @ts-ignore Browser port of the upstream ESM implementation.
import * as actual from '../../src/services/ourFreeModelCombos.mjs';
// @ts-ignore Upstream reference is used as a test oracle, not bundled into the application.
import * as upstream from '../../upstream-reference/dsh-our-free-model/src/combos.js';

// test/unit/ourFreeModelCombos.test.ts

const models = [
    { id: 'kilo/a', channel: 'kilo', vision: true, contextWindow: 128000, maxOutput: 8000 },
    { id: 'kilo/b', channel: 'kilo', vision: false, contextWindow: 64000, maxOutput: 4000 },
    { id: 'other/c', channel: 'free', vision: true, contextWindow: 256000, maxOutput: 32000 },
];

describe('Android-compatible combo routing core', () => {
    beforeEach(() => { actual.resetRotation(); upstream.resetRotation(); });

    it('preserves upstream ASCII and Unicode identifiers and normalization', () => {
        for (const name of ['  My Fast Chain  ', '免费优先', '日本語', '🚀', 'mix 混合', '\ud800', '\udc00', '']) {
            expect(actual.comboId(name)).toBe(upstream.comboId(name));
        }
        const settings = [
            { name: '免费优先', models: ['kilo/a', 'kilo/b', 'kilo/a'], strategy: 'round-robin', stickyLimit: 2 },
            { name: 'empty', models: [] },
            { name: 'default', models: ['other/c'], strategy: 'unknown' },
        ];
        expect(actual.normalizeCombos(settings)).toEqual(upstream.normalizeCombos(settings));
    });

    it('matches nested catalog capabilities and rejects cyclic chains', () => {
        const definitions = [
            { id: 'combo:inner', name: 'inner', models: ['kilo/a', 'kilo/b'], enabled: true },
            { id: 'combo:outer', name: 'outer', models: ['combo:inner', 'other/c'], enabled: true },
            { id: 'combo:cycle-a', name: 'a', models: ['combo:cycle-b'], enabled: true },
            { id: 'combo:cycle-b', name: 'b', models: ['combo:cycle-a'], enabled: true },
        ];
        const expected = upstream.buildComboCatalog(definitions, models);
        expect(actual.buildComboCatalog(definitions, models)).toEqual(expected);
        expect(expected.find((item: { id: string }) => item.id === 'combo:outer')).toMatchObject({ vision: false, contextWindow: 64000, maxOutput: 4000 });
        expect(expected.some((item: { id: string }) => item.id.startsWith('combo:cycle'))).toBe(false);
    });

    it('matches sticky round-robin and peek behavior', () => {
        const entry = { id: 'combo:test', combo: models.map(model => model.id), strategy: 'round-robin', stickyLimit: 2 };
        for (const peek of [true, false, false, true, false, false, false, false]) {
            expect(actual.comboChain(entry, models, { peek })).toEqual(upstream.comboChain(entry, models, { peek }));
        }
    });

    it('matches quota-aware strategies and exhausted model filtering', () => {
        const entry = { id: 'combo:test', combo: models.map(model => model.id) };
        const now = Date.parse('2026-11-07T00:00:00Z');
        const quota = {
            'kilo/a': { status: 'ok', checkedAt: new Date(now).toISOString(), windows: [{ remainingPercent: 0 }] },
            'kilo/b': { status: 'available', checkedAt: new Date(now).toISOString(), windows: [{ remainingPercent: 50, kind: 'weekly', resetsAt: new Date(now + 86400000).toISOString() }] },
        };
        for (const strategy of ['smart', 'usage', 'pace', 'fallback']) {
            const options = { peek: false, now, quota, usage: { 'kilo/b': 20, 'other/c': 5 } };
            expect(actual.comboChain({ ...entry, strategy }, models, options)).toEqual(upstream.comboChain({ ...entry, strategy }, models, options));
        }
    });
});
