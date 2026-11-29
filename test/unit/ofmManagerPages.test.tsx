// test/unit/ofmManagerPages.test.tsx
// @vitest-environment jsdom
// Render-level coverage for the eleven-page Our Free Model manager: all
// eleven tabs exist (README 十一页), data rides the ofmManagement layer
// (mocked here), and honest states (empty catalog, unauthorized EAC,
// failure log lines, GitHub-metrics-offline) surface to the user.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const summaryFixture = {
    version: '2.7.1',
    settings: { enabled: true, standaloneLanEnabled: false, standaloneLanPort: 0, streamRecovery: true },
    lan: null,
    catalog: [
        { id: 'kilo-auto/free', name: 'Kilo Free', channel: 'anonymous', availability: 'ok' },
        { id: 'deepseek-v4.1-flash-free', name: 'DeepSeek Flash', channel: 'deepseek', availability: 'rate_limit' },
    ],
} as const;

const state = {
    supported: true,
    eacStatus: { authorized: false } as Record<string, unknown>,
    stats: {
        requests: 10, requestFailures: 1, turns: 8, failedTurns: 1,
        days: [], models: [{ model: 'kilo-auto/free', name: 'Kilo Free', input: 100, output: 200, calls: 5, failed: 1, tps: 30, avgTtftMs: 400, turns: 4 }],
        savings: { percent: 12, tokens: 3456 },
    } as Record<string, unknown>,
    routing: { combos: [{ id: 'combo:a', name: 'backup', strategy: 'fallback', models: ['kilo-auto/free'] }] } as Record<string, unknown>,
    providers: { providers: [{ id: 'kilo', name: 'Kilo', configured: true, baseUrl: 'https://api.kilo.ai', models: ['a', 'b'] }] } as Record<string, unknown>,
    gateway: { enabled: true, running: true, address: { host: '127.0.0.1', port: 18900 }, apiKey: { value: 'hidden-key' }, models: [{}, {}] } as Record<string, unknown>,
    desktopUpdate: { current: '2.7.1', updateAvailable: false } as Record<string, unknown>,
    key: 'unit-test-forward-key',
};

vi.mock('../../src/services/ofmRuntime', () => ({
    isOfmRuntimeSupported: () => state.supported,
    readOfmLog: vi.fn(async () => 'ok GET /v1/models\nerror HTTP 500 upstream exploded'),
}));

vi.mock('../../src/services/aiNativeFetch', () => ({
    isAiBridgeFetchAvailable: () => false,
    createAiFetch: () => (async () => { throw new Error('offline fixture'); }) as unknown as typeof fetch,
}));

vi.mock('../../src/services/ofmManagement', () => {
    const value = {
        getOfmSummary: vi.fn(async () => summaryFixture),
        getOfmStats: vi.fn(async () => state.stats),
        getOfmRouting: vi.fn(async () => state.routing),
        getOfmProviders: vi.fn(async () => state.providers),
        getOfmGateway: vi.fn(async () => state.gateway),
        getOfmKey: vi.fn(async () => ({ key: state.key })),
        getOfmLanKey: vi.fn(async () => ({ key: 'lan-key' })),
        getOfmEacStatus: vi.fn(async () => state.eacStatus),
        getOfmDesktopUpdate: vi.fn(async () => state.desktopUpdate),
        checkOfmDesktopUpdate: vi.fn(async () => state.desktopUpdate),
        refreshOfmModels: vi.fn(async () => summaryFixture),
        testOfmModel: vi.fn(async () => ({ ok: true })),
        saveOfmSettings: vi.fn(async () => ({ settings: {}, lan: null })),
        saveOfmRouting: vi.fn(async () => ({})),
        removeOfmRouting: vi.fn(async () => ({})),
        previewOfmRouting: vi.fn(async () => ({ order: ['kilo-auto/free'] })),
        providerAction: vi.fn(async () => ({ ok: true })),
        ofmChannelsRpc: vi.fn(async () => ({ ok: true, value: { providers: [] } })),
        setOfmGateway: vi.fn(async () => undefined),
        rotateOfmKey: vi.fn(async () => ({ key: 'rotated' })),
        rotateOfmLanKey: vi.fn(async () => ({ key: 'rotated-lan' })),
        startOfmEacLogin: vi.fn(async () => ({ link: 'http://fixture/login' })),
        cancelOfmEacLogin: vi.fn(async () => ({ ok: true })),
        logoutOfmEac: vi.fn(async () => ({ ok: true })),
        pollOfmEacLogin: vi.fn(async () => ({ ok: true })),
        getOfmEacPool: vi.fn(async () => ({ pool: [] })),
        getOfmDisclaimer: vi.fn(async () => ({ acknowledged: true })),
        ackOfmDisclaimer: vi.fn(async () => ({ acknowledged: true })),
        getOfmBearer: vi.fn(async () => state.key),
    };
    return value;
});

// Locale files are big; a key-faithful fake translator is enough here —
// assertions key off stable keys and data-testids, not copy text.
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: Record<string, unknown>) =>
            options ? `${key}:${Object.values(options).join('|')}` : key,
    }),
}));

import OurFreeModelManager, { OFM_MANAGER_TABS } from '../../src/components/modal/settings/ourFreeModel/OurFreeModelManager';

let root: Root | null = null;
let container: HTMLDivElement | null = null;
const globalAny = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };

const render = async (node: React.ReactElement) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => { root!.render(node); });
};

const click = async (element: Element | null) => {
    expect(element).toBeTruthy();
    await act(async () => {
        (element as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
};

const byTestId = (id: string) => container?.querySelector(`[data-testid="${id}"]`) ?? null;

beforeEach(() => {
    globalAny.IS_REACT_ACT_ENVIRONMENT = true;
    state.supported = true;
    state.eacStatus = { authorized: false };
});

afterEach(async () => {
    await act(async () => { root?.unmount(); });
    container?.remove();
    root = null;
    container = null;
    vi.clearAllMocks();
});

describe('OurFreeModelManager eleven-page UI', () => {
    it('renders exactly the eleven README tabs and lands on the free-models page', async () => {
        await render(<OurFreeModelManager settingsCardClass="" isDaylight />);
        expect(OFM_MANAGER_TABS).toHaveLength(11);
        for (const id of OFM_MANAGER_TABS) {
            expect(byTestId(`ofm-tab-${id}`), `tab ${id} missing`).toBeTruthy();
        }
        expect(byTestId('ofm-page-free')).toBeTruthy();
        expect(byTestId('ofm-catalog')?.textContent).toContain('Kilo Free');
        // Model ids ride the title attribute so long ids stay hoverable.
        expect(container?.querySelector('[title="kilo-auto/free"]')).toBeTruthy();
        expect(container?.querySelector('[title="deepseek-v4.1-flash-free"]')).toBeTruthy();
        // Fish-tank water level: 1 of 2 rows usable → 50%.
        expect(byTestId('ofm-water-level')?.textContent).toContain('50');
    });

    it('keeps the panel hidden when the native runtime is absent (web build)', async () => {
        state.supported = false;
        await render(<OurFreeModelManager settingsCardClass="" isDaylight />);
        expect(byTestId('ofm-manager')).toBeNull();
    });

    it('switches to the dashboard tab and renders local stats', async () => {
        await render(<OurFreeModelManager settingsCardClass="" isDaylight />);
        await click(byTestId('ofm-tab-dashboard'));
        expect(byTestId('ofm-page-dashboard')).toBeTruthy();
        expect(byTestId('ofm-metric-success')?.textContent).toBe('90%');
        expect(byTestId('ofm-metric-savings')?.textContent).toBe('12%');
        expect(byTestId('ofm-dashboard-table')?.textContent).toContain('Kilo Free');
    });

    it('marks failure lines in the request log', async () => {
        await render(<OurFreeModelManager settingsCardClass="" isDaylight />);
        await click(byTestId('ofm-tab-log'));
        expect(byTestId('ofm-page-log')).toBeTruthy();
        expect(container?.querySelector('[data-testid^="ofm-log-failure-"]')?.textContent).toContain('HTTP 500');
    });

    it('reports EAC honestly as unauthorized without fabricating state', async () => {
        await render(<OurFreeModelManager settingsCardClass="" isDaylight />);
        await click(byTestId('ofm-tab-eac'));
        expect(byTestId('ofm-page-eac')).toBeTruthy();
        expect(byTestId('ofm-eac-status')?.textContent).toBe('ofm.eac.unauthorized');
        expect(byTestId('ofm-eac-start')).toBeTruthy();
    });

    it('shows the routing chain from management with its members', async () => {
        await render(<OurFreeModelManager settingsCardClass="" isDaylight />);
        await click(byTestId('ofm-tab-routing'));
        expect(byTestId('ofm-page-routing')).toBeTruthy();
        expect(byTestId('ofm-routing-list')?.textContent).toContain('backup');
        expect(byTestId('ofm-routing-list')?.textContent).toContain('kilo-auto/free');
    });

    it('hides GitHub metrics when GitHub is unreachable (numbers never invented)', async () => {
        await render(<OurFreeModelManager settingsCardClass="" isDaylight />);
        await click(byTestId('ofm-tab-recommended'));
        expect(byTestId('ofm-page-recommended')).toBeTruthy();
        expect(byTestId('ofm-recommended-deepseek-ai/EAC-Desktop')).toBeTruthy();
        expect(container?.querySelector('[data-testid^="ofm-recommended-metrics-"]')).toBeNull();
    });
});
