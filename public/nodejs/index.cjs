/**
 * Embedded Our Free Model runtime entry point.
 *
 * Runs inside the Node.js-for-Mobile runtime bundled by @capawesome/capacitor-nodejs.
 * It starts the upstream standalone service unchanged, pins it to loopback, and
 * reports readiness (or a precise failure) to the Capacitor half through files
 * in the app-private data directory.
 */
const fs = require('node:fs');
const path = require('node:path');
const { app, channel } = require('bridge');

const DEFAULT_PORT = 18900;
const STATUS_FILE = 'ofm-status.json';

function readPort() {
    const raw = process.env.OFM_PORT;
    const value = Number(raw);
    return Number.isInteger(value) && value >= 0 && value <= 65535 ? value : DEFAULT_PORT;
}

function writeStatus(dataDir, status) {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dataDir, STATUS_FILE), `${JSON.stringify(status, null, 2)}\n`, { mode: 0o600 });
}

function post(eventName, payload) {
    try {
        channel.post(eventName, payload);
    } catch {
        // A missing Capacitor half must not stop the service.
    }
}

async function main() {
    const dataDir = path.join(app.datadir(), 'ofm');
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    // Android reaches app storage through the /data/user/0 -> /data/data
    // symlink. The upstream managed-storage guard (library.mjs inspect)
    // lstat-walks every path ancestor and refuses symlinks, which killed the
    // service at startup with "Symlinks are not allowed in managed storage".
    // Hand the service the canonical path; both paths address the same files,
    // so the Capacitor half keeps finding the status file either way.
    let canonicalDataDir = dataDir;
    try {
        canonicalDataDir = fs.realpathSync(dataDir);
    } catch {
        // Keep the raw path so the service still reports the real failure.
    }
    const logFile = path.join(canonicalDataDir, 'ofm.log');

    // Node's stdout is forwarded to logcat by the runtime, but logcat rotates and
    // users cannot read it. Keep an app-private tail for the diagnostics panel.
    const append = line => {
        try {
            fs.appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`, { mode: 0o600 });
            const stat = fs.statSync(logFile);
            if (stat.size > 512 * 1024) {
                const kept = fs.readFileSync(logFile, 'utf8').split('\n').slice(-800).join('\n');
                fs.writeFileSync(logFile, `${kept}\n`, { mode: 0o600 });
            }
        } catch {}
    };
    const rawWrite = process.stdout.write.bind(process.stdout);
    const rawError = process.stderr.write.bind(process.stderr);
    process.stdout.write = (chunk, ...rest) => { append(String(chunk).trimEnd()); return rawWrite(chunk, ...rest); };
    process.stderr.write = (chunk, ...rest) => { append(String(chunk).trimEnd()); return rawError(chunk, ...rest); };

    // Android ships no Bun executable. The upstream anonymous OpenCode lane has
    // a native-Node transport, so select it explicitly instead of failing the
    // first catalog refresh with "requires a local Bun executable".
    if (!process.env.OUR_FREE_MODEL_FREE_TRANSPORT) {
        process.env.OUR_FREE_MODEL_FREE_TRANSPORT = 'node';
    }

    const port = readPort();
    const logger = {
        info: message => process.stdout.write(`[ofm] ${message}\n`),
        warn: message => process.stderr.write(`[ofm] ${message}\n`),
        error: message => process.stderr.write(`[ofm] ${message}\n`),
    };

    // Stale-lock reclaim for the Android single-process model: force-stop and
    // OOM kills leave service.lock behind, and the upstream reclaim path
    // refuses to touch it when the recorded pid cannot be proven dead
    // (pid reuse by a foreign process answers EPERM, and a non-linux
    // process.platform would skip the guard entirely). The data dir is
    // app-private, the app has no process splits, and force-stop has already
    // killed every process in it — so a leftover lock at our cold start is
    // always stale. Remove it before the upstream lock logic runs; the
    // upstream guard remains the authority for any concurrent instance.
    try {
        const staleLock = path.join(canonicalDataDir, 'service.lock');
        const owner = JSON.parse(fs.readFileSync(staleLock, 'utf8'));
        if (owner && owner.pid !== process.pid) fs.unlinkSync(staleLock);
    } catch (error) {
        if (error.code === 'ENOENT') {
            // No leftover lock — the normal first-boot path.
        } else if (error instanceof SyntaxError) {
            // Unparseable lock can only be leftover garbage from a killed run.
            try { fs.unlinkSync(path.join(canonicalDataDir, 'service.lock')); } catch {}
        } else {
            logger.warn('stale service.lock probe failed: ' + (error && error.message ? error.message : String(error)));
        }
    }

    const { startStandalone } = await import('./ofm/packages/standalone/service.mjs');
    const service = await startStandalone({ dataDir: canonicalDataDir, host: '127.0.0.1', port, refresh: true, logger });
    // The listener is up: publish status immediately. `startStandalone` returns
    // `port`/`url`/`managementUrl` on the service object; there is no `listener`
    // property. Reading the wrong field used to throw here and leave the app
    // waiting forever for a status file that was never written.
    const status = {
        product: service.product,
        version: service.version,
        port: service.port,
        url: service.url,
        managementUrl: service.managementUrl,
        startedAt: new Date().toISOString(),
        failed: false,
        error: '',
    };
    writeStatus(canonicalDataDir, status);
    process.stdout.write(`OFM_READY ${JSON.stringify({ port: status.port, version: status.version })}\n`);
    post('ofm-ready', status);

    // Catalog refresh / channel readiness can outlive the listener. Keep it in
    // the background so a slow upstream never delays local readiness.
    void Promise.resolve(service.ready).catch(error => {
        logger.warn(`background catalog refresh failed: ${error && error.message ? error.message : String(error)}`);
    });

    let stopping = false;
    const shutdown = async () => {
        if (stopping) return;
        stopping = true;
        try {
            await service.close();
        } finally {
            process.exit(0);
        }
    };
    channel.on('ofm-shutdown', () => { void shutdown(); });
    process.once('SIGTERM', () => { void shutdown(); });
    process.once('SIGINT', () => { void shutdown(); });

    // Keep the runtime alive without a busy loop; the service owns the sockets.
    setInterval(() => {}, 60_000);
}

app.on('pause', lock => {
    // Android pauses the WebView, not the local service: keep the service reachable.
    try { lock.release(); } catch {}
});

main().catch(error => {
    const message = error && error.message ? error.message : String(error);
    process.stderr.write(`OFM_FAILED ${message}\n`);
    try {
        // A failure status file lets the native half fail fast with the real
        // error instead of polling for 180 seconds against a dead runtime.
        writeStatus(path.join(app.datadir(), 'ofm'), {
            product: '', version: '', port: 0, url: '', managementUrl: '',
            startedAt: new Date().toISOString(), failed: true, error: message,
        });
    } catch {}
    post('ofm-failed', { message });
    process.exitCode = 1;
});
