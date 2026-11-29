// test/unit/ofmManagement.test.ts
// The eleven-page management UI rides one data layer: session redemption on
// 401, JSON contract errors surfacing, and exact /api/management paths.
// The native bridge (cookies, OkHttp) is stubbed — cookie attachment itself
// is asserted in FoliaNativePlugin via the Java unit on CI build, while the
// emulator smoke proves the session path end-to-end.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type ScriptedResponse = { status: number; body: unknown; headers?: { name: string; value: string }[] };

let scripts: ScriptedResponse[] = [];
let requests: { url: string; method: string; headers: Record<string, string>; bodyText?: string }[] = [];

const encodeBody = (body: unknown): string => Buffer.from(JSON.stringify(body ?? {})).toString('base64');

beforeEach(() => {
    scripts = [];
    requests = [];
    vi.resetModules();
    vi.doMock('../../src/services/ofmRuntime', () => ({
        readOfmStatus: vi.fn(async () => ({ running: true, url: 'http://127.0.0.1:18900', version: '2.7.1' })),
        ensureOfmConsoleSession: vi.fn(async () => true),
        getOfmApiKey: vi.fn(async () => 'test-forward-key'),
    }));
    (globalThis as { window?: unknown }).window = {
        Capacitor: {
            isNativePlatform: () => true,
            getPlatform: () => 'android',
            Plugins: {
                FoliaNative: {
                    httpRequest: vi.fn(async (options: { url: string; method: string; headers: Record<string, string>; bodyText?: string }) => {
                        requests.push({ url: options.url, method: options.method, headers: options.headers, bodyText: options.bodyText });
                        const next = scripts.shift();
                        if (!next) throw new Error('no scripted response for ' + options.url);
                        return { status: next.status, headers: next.headers ?? [], bodyBase64: encodeBody(next.body) };
                    }),
                },
            },
        },
    };
});

afterEach(() => {
    vi.doUnmock('../../src/services/ofmRuntime');
    delete (globalThis as { window?: unknown }).window;
});

describe('ofmManagement data layer', () => {
    it('GETs summary from /api/management/summary without injecting a key or cookie', async () => {
        scripts.push({ status: 200, body: { catalog: [], settings: { enabled: true } } });
        const { getOfmSummary } = await import('../../src/services/ofmManagement');
        const summary = await getOfmSummary();
        expect(summary.catalog).toEqual([]);
        expect(requests).toHaveLength(1);
        expect(requests[0].url).toBe('http://127.0.0.1:18900/api/management/summary');
        expect(requests[0].method).toBe('GET');
        // Cookie attachment is the native bridge's job (CookieManager store);
        // the UI must not carry keys or cookies itself.
        expect(requests[0].headers.cookie).toBeUndefined();
        expect(JSON.stringify(requests[0].headers)).not.toContain('Bearer');
    });

    it('re-redeems the console session once on 401 and retries the request', async () => {
        scripts.push({ status: 401, body: { error: '请先登录管理页面' } });
        scripts.push({ status: 200, body: { catalog: [{ id: 'a' }] } });
        const { ensureOfmConsoleSession } = await import('../../src/services/ofmRuntime');
        const { getOfmSummary } = await import('../../src/services/ofmManagement');
        const summary = await getOfmSummary();
        expect(summary.catalog).toHaveLength(1);
        expect(ensureOfmConsoleSession).toHaveBeenCalledTimes(1);
        expect(requests).toHaveLength(2);
        expect(requests[1].url).toBe(requests[0].url);
    });

    it('throws a readable error when the retry still fails', async () => {
        scripts.push({ status: 401, body: { error: '请先登录管理页面' } });
        scripts.push({ status: 401, body: { error: '请先登录管理页面' } });
        const { getOfmSummary } = await import('../../src/services/ofmManagement');
        await expect(getOfmSummary()).rejects.toThrow(/HTTP 401/);
    });

    it('POSTs settings patches as JSON to /api/management/settings', async () => {
        scripts.push({ status: 200, body: { settings: { enabled: false }, lan: null } });
        const { saveOfmSettings } = await import('../../src/services/ofmManagement');
        const result = await saveOfmSettings({ enabled: false });
        expect(result.settings.enabled).toBe(false);
        expect(requests[0].url).toBe('http://127.0.0.1:18900/api/management/settings');
        expect(requests[0].method).toBe('POST');
        expect(requests[0].headers['content-type']).toContain('application/json');
        expect(JSON.parse(requests[0].bodyText ?? '{}')).toEqual({ enabled: false });
    });

    it('surfaces backend error messages from non-JSON-safe failures', async () => {
        scripts.push({ status: 400, body: { error: { message: '路由组不能引用自身' } } });
        const { saveOfmRouting } = await import('../../src/services/ofmManagement');
        await expect(saveOfmRouting({ name: 'x' })).rejects.toThrow(/路由组不能引用自身/);
    });

    it('routes channel gateway toggles through /channels/rpc', async () => {
        scripts.push({ status: 200, body: { ok: true, value: { enabled: true, running: true } } });
        const { getOfmGateway } = await import('../../src/services/ofmManagement');
        const gateway = await getOfmGateway();
        expect(gateway.enabled).toBe(true);
        expect(requests[0].url).toBe('http://127.0.0.1:18900/api/management/channels/rpc');
        expect(JSON.parse(requests[0].bodyText ?? '{}')).toEqual({ method: 'gateway.getEnabled' });
    });

    it('keeps EAC login endpoints on the management surface (server-authorized only)', async () => {
        scripts.push({ status: 200, body: { ok: true, authorized: false } });
        const { getOfmEacStatus } = await import('../../src/services/ofmManagement');
        const status = await getOfmEacStatus();
        expect(status.authorized).toBe(false);
        expect(requests[0].url).toBe('http://127.0.0.1:18900/api/management/eac/status');
        // The UI never fakes authorization: it only reads what the server says.
        expect(JSON.stringify(requests[0].headers)).not.toContain('test-forward-key');
    });
});
