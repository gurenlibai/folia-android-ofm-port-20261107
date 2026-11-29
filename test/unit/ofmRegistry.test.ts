// test/unit/ofmRegistry.test.ts
// The aggregate-provider registry row is about discovery and wiring: the
// registry must resolve every wire path, discovery must distinguish an
// empty roster from a failure, and the host must actually reach the
// registry (catalog, savers, chain, Anthropic surface, routes). The
// embedded service ships upstream's registry verbatim, so the offline
// proof runs upstream's own suites; live lanes run through it in the
// emulator smoke (catalog + chat via registry-resolved models).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('third-party aggregate provider registry (embedded service)', () => {
    it('passes the registry, aggregate, wiring and offline suites', () => {
        const output = execFileSync(process.execPath, ['dev/ci/ofm-registry-check.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 300_000,
        });
        expect(output).toContain('registry-test: 76 providers, 502 model ids, every wire path resolves');
        expect(output).toContain('aggregate-test: discovery dialects, empty-vs-failure, null roster');
        expect(output).toContain('aggregate-wiring-test: catalog, savers, chain, Anthropic surface, routes agree');
        expect(output).toContain('offline-test: offline lane needs no key; managed installs self-govern');
        expect(output).toContain('REGISTRY_CHECKS_PASSED');
    }, 330_000);
});
