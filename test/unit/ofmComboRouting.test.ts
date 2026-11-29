// test/unit/ofmComboRouting.test.ts
// Combos and routing are a gap-matrix row with a precise contract: named and
// nested chains, five strategies, cycle fail-closed, and the streaming commit
// rule (never take back a visible answer, always advance past thinking and
// in-stream refusals). The embedded service ships upstream's own combo core
// verbatim, so the offline proof runs upstream's suites plus the standalone
// management wiring; the live chain dispatch rides the emulator smoke.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('combos and routing on Android (embedded service)', () => {
    it('passes the offline chain, strategy and management checks', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-combo-routing-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 180_000,
        });
        expect(output).toContain('combo advance: streaming commit rule and fail-over scenarios');
        expect(output).toContain('quota routing: strategies, nested chains, cycles and management validation');
        expect(output).toContain('management saves nested chains, fails cycles closed and guards removals');
        expect(output).toContain('preview resolves chain order and capacity');
        expect(output).toContain('COMBO_ROUTING_CHECKS_PASSED');
    }, 200_000);
});
