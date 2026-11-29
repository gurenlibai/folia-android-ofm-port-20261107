// test/unit/ofmDashboard.test.ts
// Statistics are a privacy row: counters and charts must live in local,
// permission-tight storage, usage records must be sanitized, and the speed
// panel must not be gameable by damaged data. The embedded service ships
// upstream's statistics stack verbatim, so the offline proof runs
// upstream's own suites; chart rendering rides the plugin-UI matrix row.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('statistics, logs and dashboard (embedded service)', () => {
    it('passes the heatmap, speed-stat, bucket, sanitize and permission suites', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-dashboard-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 300_000,
        });
        expect(output).toContain('heatmap-test: 40 usage-heatmap checks (local aggregation)');
        expect(output).toContain('speed-stat-test: latency panel integrity, damaged-byte write/read');
        expect(output).toContain('stat-bucket-ui-test: stat bucket aggregation and summary scope');
        expect(output).toContain('usage-sanitize-test: privacy sanitization, non-target usage preserved');
        expect(output).toContain('private-file-permissions-test: 5/5 private local-storage permissions');
        expect(output).toContain('DASHBOARD_CHECKS_PASSED');
    }, 330_000);
});
