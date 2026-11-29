// test/unit/ofmOpenCodeLane.test.ts
// The OpenCode anonymous lane is the Android-critical free path: the app
// sandbox has no Bun, so index.cjs pins OUR_FREE_MODEL_FREE_TRANSPORT=node and
// the lane rides the legacy plain-fetch transport with opencode2api request
// shaping. A regression here silently kills the lane on device (upstream then
// answers 403/429 to mis-shaped requests), so the offline contract lives in
// the unit suite; the live turn belongs to dev/ci/android-ofm-embedded-smoke.mjs.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('OpenCode anonymous lane on Android', () => {
    it('passes the offline transport and request-shaping checks', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-opencode-lane-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 60_000,
        });
        expect(output).toContain('transport=node walks the plain fetch path');
        expect(output).toContain('canonical session');
        expect(output).toContain('v2 header set carries the pinned credential');
        expect(output).toContain('chat bodies gain include_usage');
        expect(output).toContain('OPENCODE_LANE_CHECKS_PASSED');
    }, 70_000);
});
