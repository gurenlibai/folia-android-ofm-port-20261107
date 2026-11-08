// test/unit/ofmNodeProject.test.ts
// The embedded Node runtime must be a complete module graph before Capacitor
// copies it into the APK. A missing transitive import used to make the service
// die on boot, which only showed up as a 180s emulator timeout.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

describe('embedded Our Free Model Node project', () => {
    it('assembles from upstream reference into a loadable module graph', () => {
        execFileSync(process.execPath, ['dev/ci/prepare-ofm-node-project.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 120_000,
        });
        const output = execFileSync(process.execPath, ['dev/ci/verify-ofm-node-project.mjs'], {
            cwd: root,
            encoding: 'utf8',
            timeout: 120_000,
        });
        expect(output).toContain('module graph resolved');
        expect(output).toContain('embedded Node project verified');
    }, 180_000);
});
