// src/services/ofmRuntime.ts
// Bridge to the embedded Our Free Model service.
//
// The service is a real Node 24 process inside the app sandbox (see
// public/nodejs/index.cjs). It owns loopback HTTP, credentials and the upstream
// catalog; this module only observes its lifecycle and hands typed data to the
// rest of the app. Secrets stay in memory and are never logged.

import { registerPlugin } from '@capacitor/core';

export interface OfmRuntimeStatus {
    running: boolean;
    port: number;
    version: string;
    product: string;
    startedAt: string;
    consoleUrl: string;
    url: string;
    hasKey: boolean;
    dataDir: string;
    /** Set when the Node runtime wrote an explicit failure status. */
    failed?: boolean;
    error?: string;
}

export interface OfmProbeResult {
    healthStatus: number;
    modelCount: number;
}

export interface OfmStreamEnd {
    requestId: string;
    status: number;
    cancelled: boolean;
    error: string;
}

interface FoliaOfmBridge {
    status(): Promise<OfmRuntimeStatus>;
    key(): Promise<{ key: string }>;
    logTail(options: { lines?: number }): Promise<{ text: string }>;
    prepareConsole(options: { managementUrl: string; baseUrl: string }): Promise<{ ok: boolean; status: number }>;
    openConsole(options: { baseUrl: string }): Promise<void>;
    probe(): Promise<OfmProbeResult>;
    httpStream(options: {
        url: string;
        method: string;
        headers: Record<string, string>;
        bodyText: string;
        requestId: string;
    }): Promise<{ requestId: string }>;
    cancelStream(options: { requestId: string }): Promise<void>;
    addListener(eventName: 'ofmStreamChunk', listener: (event: { requestId: string; line: string }) => void): Promise<unknown>;
    addListener(eventName: 'ofmStreamEnd', listener: (event: OfmStreamEnd) => void): Promise<unknown>;
}

const FoliaOfm = registerPlugin<FoliaOfmBridge>('FoliaOfm');

const isNativeRuntime = (): boolean => {
    if (typeof window === 'undefined') return false;
    const capacitor = (window as unknown as {
        Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }).Capacitor;
    return capacitor?.isNativePlatform?.() === true || capacitor?.getPlatform?.() === 'android';
};

/** Whether the embedded service can exist at all on this platform. */
export const isOfmRuntimeSupported = (): boolean => isNativeRuntime();

let cachedStatus: OfmRuntimeStatus | null = null;
let cachedKey = '';
let consoleRedeemedFor = '';
let readyPromise: Promise<OfmRuntimeStatus> | null = null;
let priming: Promise<void> | null = null;

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const readOfmStatus = async (): Promise<OfmRuntimeStatus | null> => {
    if (!isNativeRuntime()) return null;
    try {
        const status = await FoliaOfm.status();
        cachedStatus = status;
        return status;
    } catch {
        return null;
    }
};

export const getCachedOfmStatus = (): OfmRuntimeStatus | null => cachedStatus;

/**
 * Wait until the Node service wrote its status file and generated its key.
 * Startup includes one catalog refresh, so this is deliberately generous.
 */
export const waitForOfmReady = async (timeoutMs = 120_000): Promise<OfmRuntimeStatus> => {
    if (readyPromise) return readyPromise;
    readyPromise = (async () => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const status = await readOfmStatus();
            if (status?.failed === true) {
                throw new Error(`Local free-model service failed: ${status.error || 'unknown error'}`);
            }
            if (status?.running === true && status.hasKey === true && status.port > 0) {
                return status;
            }
            await delay(1000);
        }
        throw new Error('Local free-model service did not become ready');
    })();
    return readyPromise;
};

/** Invalidate the memoized readiness (used by diagnostics/retry paths). */
export const resetOfmReadyProbe = (): void => {
    readyPromise = null;
};

export const getOfmApiKey = async (): Promise<string> => {
    if (!isNativeRuntime()) throw new Error('Local free-model service is unavailable on this platform');
    if (cachedKey) return cachedKey;
    const { key } = await FoliaOfm.key();
    if (!key) throw new Error('Local free-model service has no API key yet');
    cachedKey = key;
    return key;
};

/** In-memory copy for synchronous env builders; empty until priming succeeds. */
export const getCachedOfmApiKey = (): string => cachedKey;

/**
 * Warm the runtime once per launch: wait for readiness, redeem the console
 * session, and cache the key so synchronous code (lyric segmentation env) can
 * use the local gateway without turning its API async.
 */
export const primeOfmRuntime = async (): Promise<void> => {
    if (!isOfmRuntimeSupported()) return;
    if (priming) return priming;
    priming = (async () => {
        try {
            const status = await waitForOfmReady(180_000);
            await ensureOfmConsoleSession(status);
            await getOfmApiKey();
        } catch {
            readyPromise = null;
            priming = null;
        }
    })();
    return priming;
};

/**
 * Redeem the one-time console link as soon as the service is ready, so a user
 * opening the console ten minutes later still lands inside an authenticated
 * session. Safe to call repeatedly.
 */
export const ensureOfmConsoleSession = async (status: OfmRuntimeStatus): Promise<boolean> => {
    if (!status.consoleUrl || status.consoleUrl === consoleRedeemedFor) return true;
    try {
        const result = await FoliaOfm.prepareConsole({
            managementUrl: status.consoleUrl,
            baseUrl: status.url,
        });
        // Only remember a successful redeem: a transient failure must stay
        // retryable, or the one console link would be burned by a bad attempt.
        if (result.ok === true) {
            consoleRedeemedFor = status.consoleUrl;
            return true;
        }
        return false;
    } catch {
        return false;
    }
};

export const openOfmConsole = async (): Promise<void> => {
    const status = await readOfmStatus();
    if (!status?.running) throw new Error('Local free-model service is not running');
    await ensureOfmConsoleSession(status);
    await FoliaOfm.openConsole({ baseUrl: `${status.url}/` });
};

export const probeOfmService = async (): Promise<OfmProbeResult> => {
    return FoliaOfm.probe();
};

export const readOfmLog = async (lines = 120): Promise<string> => {
    try {
        const { text } = await FoliaOfm.logTail({ lines });
        return text;
    } catch {
        return '';
    }
};

export interface OfmStreamOptions {
    url: string;
    headers: Record<string, string>;
    body: string;
    onLine: (line: string) => void;
    onEnd?: (end: OfmStreamEnd) => void;
}

/** Start an SSE request and return a handle that can cancel it natively. */
export const startOfmStream = async (options: OfmStreamOptions): Promise<{ requestId: string; cancel: () => Promise<void> }> => {
    const requestId = `ofm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let chunkHandle: unknown;
    let endHandle: unknown;
    chunkHandle = await FoliaOfm.addListener('ofmStreamChunk', (event) => {
        if (event.requestId !== requestId) return;
        options.onLine(event.line);
    });
    endHandle = await FoliaOfm.addListener('ofmStreamEnd', (event) => {
        if (event.requestId !== requestId) return;
        options.onEnd?.(event);
    });
    await FoliaOfm.httpStream({
        url: options.url,
        method: 'POST',
        headers: options.headers,
        bodyText: options.body,
        requestId,
    });
    return {
        requestId,
        cancel: async () => {
            await FoliaOfm.cancelStream({ requestId });
        },
    };
};
