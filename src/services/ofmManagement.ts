// src/services/ofmManagement.ts
// Eleven-page management UI data layer: typed calls against the embedded
// service's /api/management surface.
//
// Auth model mirrors upstream exactly — the UI never sees a key for
// management calls. primeOfmRuntime() redeems the one-time console link into
// the WebView cookie jar (HttpOnly session, Path=/api/management), and the
// native OkHttp bridge attaches those cookies on every request (FoliaNative
// httpRequest carries the CookieManager store unless the caller passes its
// own Cookie header). On 401 (session expired) we re-redeem once and retry.
import { createAiFetch } from './aiNativeFetch';
import { ensureOfmConsoleSession, getOfmApiKey, readOfmStatus } from './ofmRuntime';

const MANAGEMENT_PREFIX = '/api/management';

let sessionRefresh: Promise<boolean> | null = null;

const redeemSessionOnce = async (): Promise<boolean> => {
    if (!sessionRefresh) {
        sessionRefresh = (async () => {
            const status = await readOfmStatus();
            if (!status?.running) return false;
            return ensureOfmConsoleSession(status);
        })().finally(() => { sessionRefresh = null; });
    }
    return sessionRefresh;
};

const managementUrl = async (path: string): Promise<string> => {
    const status = await readOfmStatus();
    if (!status?.running) throw new Error('Local free-model service is not running');
    return `${status.url}${MANAGEMENT_PREFIX}${path}`;
};

const request = async (path: string, init?: RequestInit): Promise<Response> => {
    const url = await managementUrl(path);
    const fetchFn = createAiFetch();
    let response = await fetchFn(url, init);
    if (response.status === 401) {
        const reedemed = await redeemSessionOnce();
        if (reedemed) response = await fetchFn(url, init);
    }
    return response;
};

const json = async <T>(response: Response): Promise<T> => {
    if (!response.ok) {
        let detail = `HTTP ${response.status}`;
        try {
            const body = await response.json() as { error?: { message?: string } | string };
            const message = typeof body.error === 'string' ? body.error : body.error?.message;
            if (message) detail = `${detail}: ${message}`;
        } catch { /* body was not JSON; keep the status */ }
        throw new Error(detail);
    }
    return response.json() as Promise<T>;
};

const get = <T>(path: string): Promise<T> => request(path).then(json<T>);
const post = <T>(path: string, body?: unknown): Promise<T> => request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
}).then(json<T>);

// ── Shapes (mirrored from packages/standalone/management.mjs) ──────────────

export type OfmCatalogRow = {
    id: string;
    name: string;
    channel: string;
    vision?: boolean;
    reasoning?: boolean;
    contextWindow?: number;
    maxOutput?: number;
    routable?: boolean;
    hiddenByUser?: boolean;
    hiddenByGroup?: boolean;
    availability?: string;
    availabilitySource?: string;
    lastError?: string;
};

export type OfmSummary = {
    dataDir?: string;
    version?: string;
    baseUrl?: string;
    lan?: unknown;
    channels?: Record<string, unknown> | null;
    eacAuth?: Record<string, unknown> | null;
    settings: Record<string, unknown> & { enabled?: boolean };
    catalogSyncedAt?: number;
    probedAt?: number;
    catalog: OfmCatalogRow[];
};

export type OfmStats = Record<string, unknown>;

export type OfmRoutingList = {
    combos?: unknown[];
    strategies?: string[];
    [key: string]: unknown;
};

export type OfmProviderList = {
    providers?: unknown[];
    [key: string]: unknown;
};

export type OfmEacStatus = {
    ok?: boolean;
    authorized?: boolean;
    [key: string]: unknown;
};

// ── Endpoints ──────────────────────────────────────────────────────────────

export const getOfmSummary = () => get<OfmSummary>('/summary');
export const getOfmStats = () => get<OfmStats>('/stats');

export const getOfmRouting = () => get<OfmRoutingList>('/routing');
export const saveOfmRouting = (body: unknown) => post<unknown>('/routing/save', body);
export const removeOfmRouting = (body: unknown) => post<unknown>('/routing/remove', body);
export const previewOfmRouting = (body: unknown) => post<unknown>('/routing/preview', body);

export const getOfmProviders = () => get<OfmProviderList>('/providers');
export const providerAction = (action: 'save' | 'remove' | 'test' | 'discover', body: unknown) =>
    post<unknown>(`/providers/${action}`, body);

export const ofmChannelsRpc = (body: { method: string; payload?: unknown }) =>
    post<{ ok?: boolean; value?: unknown; error?: { message?: string } }>('/channels/rpc', body);

export const getOfmSettings = async (): Promise<{ settings: Record<string, unknown>; lan: unknown }> => {
    // Management surface exposes settings through POST /settings (persist) and
    // summary; the read-only GET lives on /summary — reuse it for the form's
    // initial state.
    const summary = await getOfmSummary();
    return { settings: summary.settings ?? {}, lan: summary.lan ?? null };
};
export const saveOfmSettings = (patch: Record<string, unknown>) =>
    post<{ settings: Record<string, unknown>; lan: unknown }>('/settings', patch);

export const getOfmKey = () => get<{ key: string }>('/key');
export const rotateOfmKey = () => post<{ key: string }>('/key/rotate', { confirm: true });
export const getOfmLanKey = () => get<{ key: string }>('/lan/key');
export const rotateOfmLanKey = () => post<{ key: string }>('/lan/key/rotate', { confirm: true });

export const refreshOfmModels = (probe = false) => post<OfmSummary & { sources?: unknown }>('/models/refresh', { probe });
export const testOfmModel = (model: string) => post<unknown>('/models/test', { model });

export const getOfmEacStatus = () => get<OfmEacStatus>('/eac/status');
export const startOfmEacLogin = () => post<unknown>('/eac/login/start');
export const cancelOfmEacLogin = (link: string) => post<unknown>(`/eac/login/cancel?link=${encodeURIComponent(link)}`);
export const pollOfmEacLogin = (link: string) => get<unknown>(`/eac/login/poll?link=${encodeURIComponent(link)}`);
export const getOfmEacPool = () => get<unknown>('/eac/pool');
export const logoutOfmEac = () => post<unknown>('/eac/logout');

export const getOfmDesktopUpdate = () => get<Record<string, unknown>>('/desktop-update');
export const checkOfmDesktopUpdate = () => post<Record<string, unknown>>('/desktop-update/check');

export const getOfmDisclaimer = () => get<{ acknowledged?: boolean } & Record<string, unknown>>('/disclaimer');
export const ackOfmDisclaimer = () => post<{ acknowledged: boolean }>('/disclaimer/ack');

/** Gateway on/off + live address/model rows through the channels gateway RPC. */
export const getOfmGateway = async (): Promise<{
    enabled: boolean;
    running: boolean;
    address?: { host: string; port: number };
    apiKey?: { value?: string; path?: string };
    models?: unknown[];
}> => {
    const result = await ofmChannelsRpc({ method: 'gateway.getEnabled' });
    if (result.error) throw new Error(result.error.message ?? 'gateway.getEnabled failed');
    return (result.value ?? {}) as never;
};

export const setOfmGateway = async (enabled: boolean): Promise<void> => {
    const result = await ofmChannelsRpc({ method: 'gateway.setEnabled', payload: { enabled } });
    if (result.error) throw new Error(result.error.message ?? 'gateway.setEnabled failed');
};

/** Forward-key bearer for endpoints that live outside /api/management. */
export const getOfmBearer = () => getOfmApiKey();
