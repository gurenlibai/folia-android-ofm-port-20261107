/**
 * Assemble the embedded Our Free Model service into `public/nodejs/ofm`.
 *
 * The upstream repository is the single source of truth: we copy its runtime
 * trees verbatim (MIT), never re-implement them here. Copying whole trees
 * instead of a hand-picked file list is deliberate: the standalone modules
 * import each other transitively (management -> login-terminal -> workbench ->
 * client-terminal), and a missing leaf makes the Node runtime die at import
 * time, which on Android looks like "service did not start".
 *
 * `dev/ci/verify-ofm-node-project.mjs` loads the assembled entry through the
 * real Node module loader so this class of regression fails the build instead
 * of waiting for an emulator timeout.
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

// Build-only inputs: UI toolchain, lockfiles, editor config and the desktop CLI
// are not part of the runtime graph. Everything else is copied, including the
// desktop-host helpers that are statically imported even on Android.
const EXCLUDED_NAMES = new Set([
    'node_modules', 'dist', '.vite', 'package-lock.json', 'tsconfig.json',
    'vite.config.mjs', 'components.json', 'cli.mjs', 'README.md',
    // React sources for the management UI; only the built `web/` tree is used.
    'frontend',
]);

function copyTree(sourceRelative, targetRelative) {
    const source = path.join(upstream, sourceRelative);
    const destination = path.join(target, targetRelative);
    if (!fs.existsSync(source)) throw new Error(`[ofm] missing upstream path: ${sourceRelative}`);
    const stat = fs.statSync(source);
    if (stat.isFile()) {
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(source, destination);
        return;
    }
    const walk = (from, to) => {
        fs.mkdirSync(to, { recursive: true });
        for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
            if (EXCLUDED_NAMES.has(entry.name)) continue;
            const nextFrom = path.join(from, entry.name);
            const nextTo = path.join(to, entry.name);
            if (entry.isDirectory()) walk(nextFrom, nextTo);
            else if (entry.isFile()) fs.copyFileSync(nextFrom, nextTo);
            else if (entry.isSymbolicLink()) fs.cpSync(nextFrom, nextTo, { dereference: true });
        }
    };
    walk(source, destination);
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });

// Runtime halves: the plugin's src/ and the complete standalone tree.
copyTree('src', 'src');
copyTree('packages/standalone', 'packages/standalone');
copyTree('locale', 'locale');
copyTree('vendor/channel-pack', 'vendor/channel-pack');
copyTree('vendor/magpie', 'vendor/magpie');
copyTree('icon.svg', 'icon.svg');
copyTree('LICENSE', 'LICENSE');

// Windows-only engine binaries are unusable inside a Capacitor WebView and are
// not part of the module graph; drop them explicitly if the upstream tree has them.
const engineDir = path.join(target, 'vendor', 'magpie', 'bin');
fs.rmSync(engineDir, { recursive: true, force: true });
const engineParts = path.join(target, 'src', 'engine-parts');
fs.rmSync(engineParts, { recursive: true, force: true });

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
