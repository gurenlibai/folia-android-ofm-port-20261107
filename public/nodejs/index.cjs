/**
 * Embedded Our Free Model runtime entry point.
 *
 * Runs inside the Node.js-for-Mobile runtime bundled by @capawesome/capacitor-nodejs.
 * It starts the upstream standalone service unchanged, pins it to loopback, and
 * reports readiness to the Capacitor half through the plugin's `bridge` module.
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
    const logFile = path.join(dataDir, 'ofm.log');
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });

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

    const port = readPort();
    const logger = {
        info: message => process.stdout.write(`[ofm] ${message}\n`),
        warn: message => process.stderr.write(`[ofm] ${message}\n`),
        error: message => process.stderr.write(`[ofm] ${message}\n`),
    };

    const { startStandalone } = await import('./ofm/packages/standalone/service.mjs');
    const service = await startStandalone({ dataDir, host: '127.0.0.1', port, refresh: true, logger });
    const status = {
        product: service.product,
        version: service.version,
        port: service.listener.port,
        url: service.url,
        managementUrl: service.managementUrl,
        startedAt: new Date().toISOString(),
    };
    writeStatus(dataDir, status);
    process.stdout.write(`OFM_READY ${JSON.stringify({ port: status.port, version: status.version })}\n`);
    post('ofm-ready', status);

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
    post('ofm-failed', { message });
    process.exitCode = 1;
});
