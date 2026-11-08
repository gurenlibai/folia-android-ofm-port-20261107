/**
 * Fail fast when the embedded Node project is incomplete.
 *
 * A static file list cannot prove that the service will boot: the only
 * authoritative check is to load the entry module with the real Node loader,
 * which resolves every transitive relative import. This runs in the `checks`
 * CI job and before every Capacitor build, so a broken assembly is reported in
 * seconds instead of as a 180s emulator timeout.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const nodeDir = path.join(root, 'public', 'nodejs');
const entry = path.join(nodeDir, 'ofm', 'packages', 'standalone', 'service.mjs');
const required = [
    'index.cjs',
    'package.json',
    'ofm/package.json',
    'ofm/packages/standalone/service.mjs',
    'ofm/packages/standalone/management.mjs',
    'ofm/packages/standalone/channels/runtime.mjs',
    'ofm/packages/standalone/web/index.html',
    'ofm/src/core/runtime.js',
];

const isFile = (absolute) => { try { return fs.statSync(absolute).isFile(); } catch { return false; } };
const missing = required.filter(relative => !isFile(path.join(nodeDir, relative)));
if (missing.length) {
    console.error('[ofm] run `npm run ofm:prepare` first; missing files:', missing.join(', '));
    process.exit(1);
}

// Import the assembled entry in a child process. Any unresolved relative
// import, syntax error or top-level throw surfaces here with a precise path.
const probe = `
  const entry = process.argv[1];
  import(entry).then((module) => {
    if (typeof module.startStandalone !== 'function') {
      console.error('[ofm] startStandalone export is missing');
      process.exit(1);
    }
    const files = require('node:fs').readdirSync(require('node:path').dirname(entry));
    console.log('[ofm] module graph resolved; startStandalone exported; siblings=' + files.length);
  }).catch((error) => {
    console.error('[ofm] module graph failed: ' + (error && error.message ? error.message : String(error)));
    process.exit(2);
  });
`;
const result = spawnSync(process.execPath, ['--input-type=commonjs', '-e', probe, entry], {
    cwd: root,
    encoding: 'utf8',
    timeout: 60_000,
});
if (result.error) {
    console.error('[ofm] verifier could not start Node:', result.error.message);
    process.exit(1);
}
process.stdout.write(result.stdout || '');
process.stderr.write(result.stderr || '');
if (result.status !== 0) {
    console.error(`[ofm] embedded Node project is NOT loadable (exit ${result.status})`);
    process.exit(result.status || 1);
}
console.log('[ofm] embedded Node project verified');
