import { describe, expect, it } from 'vitest';
import {
    normalizeOfmEffort,
    parseOfmCatalogPayload,
    parseOfmSseLine,
    textFromOfmContent,
} from '../../src/services/ofmProtocol';

// test/unit/ofmProtocol.test.ts

describe('embedded OFM catalog parsing', () => {
    it('keeps valid rows, drops junk, and preserves effort menus', () => {
        const models = parseOfmCatalogPayload({ data: [
            {
                id: 'mimo-v2.6-flash-free',
                context_window: 1048576,
                x_ofm_efforts: ['light', 'balanced', 'deep'],
                x_ofm_effort_default: 'balanced',
                owned_by: 'our-free-model',
            },
            { id: 'combo:recommended-free', x_ofm_efforts: [] },
            { id: '' },
            { id: 42 },
            null,
        ] });
        expect(models).toHaveLength(2);
        expect(models[0]).toMatchObject({
            id: 'mimo-v2.6-flash-free',
            name: 'mimo v2.6 flash',
            contextLength: 1048576,
            efforts: ['light', 'balanced', 'deep'],
            defaultEffort: 'balanced',
        });
        expect(models[1]).toMatchObject({ id: 'combo:recommended-free', contextLength: null, defaultEffort: 'balanced' });
    });

    it('rejects a payload without a data array', () => {
        expect(() => parseOfmCatalogPayload({})).toThrow(/malformed/i);
        expect(() => parseOfmCatalogPayload(null)).toThrow(/malformed/i);
    });
});

describe('embedded OFM SSE parsing', () => {
    it('extracts text deltas and finish reasons', () => {
        expect(parseOfmSseLine('data: {"choices":[{"delta":{"content":"OK"},"finish_reason":null}]}')).toEqual({
            delta: 'OK',
            finishReason: null,
        });
        expect(parseOfmSseLine('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}')).toEqual({
            delta: '',
            finishReason: 'stop',
        });
    });

    it('ignores done markers, comments and vendor frames', () => {
        expect(parseOfmSseLine('data: [DONE]')).toBeNull();
        expect(parseOfmSseLine(': keep-alive')).toBeNull();
        expect(parseOfmSseLine('event: ping')).toBeNull();
        expect(parseOfmSseLine('data: not-json')).toBeNull();
    });

    it('joins text parts and ignores non-text parts', () => {
        expect(textFromOfmContent([{ type: 'text', text: 'a' }, { type: 'image' }, { type: 'text', text: 'b' }])).toBe('ab');
        expect(textFromOfmContent('plain')).toBe('plain');
        expect(textFromOfmContent(undefined)).toBe('');
    });
});

describe('embedded OFM effort normalisation', () => {
    it('accepts the three declared levels and falls back to balanced', () => {
        expect(normalizeOfmEffort('light')).toBe('light');
        expect(normalizeOfmEffort('deep')).toBe('deep');
        expect(normalizeOfmEffort('balanced')).toBe('balanced');
        expect(normalizeOfmEffort('xhigh')).toBe('balanced');
        expect(normalizeOfmEffort(undefined)).toBe('balanced');
    });
});
