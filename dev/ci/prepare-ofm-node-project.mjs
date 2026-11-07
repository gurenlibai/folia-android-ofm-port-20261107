/**
 * Assemble the embedded Our Free Model service into `public/nodejs/ofm`.
 *
 * The upstream repository is the single source of truth: we copy its runtime
 * sources verbatim (MIT), never re-implement them here. Windows-only engine
 * binaries and development-only frontend sources are excluded because they are
 * unusable inside a Capacitor Android WebView.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const upstream = path.join(root, 'upstream-reference', 'dsh-our-free-model');
const target = path.join(root, 'public', 'nodejs', 'ofm');

if (!fs.existsSync(path.join(upstream, 'packages', 'standalone', 'service.mjs'))) {
    console.error('[ofm] upstream reference is missing; cannot assemble the embedded service');
    process.exit(1);
}

const copy = (relative) => {
    const source = path.join(upstream, relative);
    if (!fs.existsSync(source)) throw new Error(`[ofm] missing upstream file: ${relative}`);
    fs.cpSync(source, path.join(target, relative), { recursive: true, dereference: true });
};

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

// Runtime halves: the plugin's src/ and the standalone entry points.
copy('src');
copy('packages/standalone/service.mjs');
copy('packages/standalone/management.mjs');
copy('packages/standalone/eac.mjs');
copy('packages/standalone/library.mjs');
copy('packages/standalone/providers.mjs');
copy('packages/standalone/routing.mjs');
copy('packages/standalone/desktop-update.mjs');
copy('packages/standalone/open-external.mjs');
copy('packages/standalone/channels');
copy('packages/standalone/web');
copy('packages/standalone/package.json');
copy('locale');
copy('icon.svg');
copy('LICENSE');
copy('vendor/channel-pack/pack.js');
copy('vendor/channel-pack/qoder-auth-wasm.wasm');
copy('vendor/channel-pack/package.json');
copy('vendor/channel-pack/LICENSE');
copy('vendor/channel-pack/NOTICE.md');
copy('vendor/channel-pack/locale');
copy('vendor/magpie/engine.json');
copy('vendor/magpie/LICENSE');
copy('vendor/magpie/NOTICE.md');

// The upstream package reads its own manifest for the reported version.
const rootPackage = JSON.parse(fs.readFileSync(path.join(upstream, 'package.json'), 'utf8'));
fs.writeFileSync(
    path.join(target, 'package.json'),
    `${JSON.stringify({
        name: 'folia-ofm-embedded',
        version: rootPackage.version,
        private: true,
        type: 'module',
        license: 'MIT',
        upstream: 'https://github.com/Ebony-Vinyl/dsh-our-free-model',
    }, null, 2)}\n`,
);

const size = (directory) => {
    let bytes = 0;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        const value = path.join(directory, entry.name);
        bytes += entry.isDirectory() ? size(value) : fs.statSync(value).size;
    }
    return bytes;
};
console.log(`[ofm] embedded service assembled: ${(size(target) / 1024 / 1024).toFixed(1)} MiB at public/nodejs/ofm`);
