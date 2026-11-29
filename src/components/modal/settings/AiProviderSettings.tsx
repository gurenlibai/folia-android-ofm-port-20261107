import React, { useEffect, useRef, useState } from 'react';
import { fetchFreeModels, type FreeModel } from '../../../services/ourFreeModelClient';
import { isAiBridgeFetchAvailable } from '../../../services/aiNativeFetch';
import FreeModelRoutingSettings from './FreeModelRoutingSettings';
import OurFreeModelManager from './ourFreeModel/OurFreeModelManager';
import { fetchOfmModelCatalog } from '../../../services/ofmGateway';
import {
    isOfmRuntimeSupported,
    openOfmConsole,
    primeOfmRuntime,
    readOfmStatus,
    type OfmRuntimeStatus,
} from '../../../services/ofmRuntime';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
    readAiSettings,
    writeAiSettings,
    type AiProviderId,
} from '../../../services/aiSettings';
import {
    testConfiguredAiConnection,
    type AiConnectionTestResult,
} from '../../../services/aiThemeClient';

// src/components/modal/settings/AiProviderSettings.tsx
// 安卓/网页版没有 Electron 主进程，AI 凭据由用户自己填并保存在本机。
// 桌面版沿用主进程设置，这里不参与。

type AiProviderSettingsProps = {
    settingsCardClass: string;
    isDaylight: boolean;
};

type TestState = 'idle' | 'running' | 'done';

const AiProviderSettings: React.FC<AiProviderSettingsProps> = ({ settingsCardClass, isDaylight }) => {
    const { t } = useTranslation();
    const [settings, setSettings] = useState(() => readAiSettings());
    const [models, setModels] = useState<FreeModel[]>([]);
    const [modelError, setModelError] = useState(false);
    const [ofmStatus, setOfmStatus] = useState<OfmRuntimeStatus | null>(null);
    const [ofmState, setOfmState] = useState<'unsupported' | 'starting' | 'running' | 'failed'>('unsupported');
    useEffect(() => {
        if (settings.provider !== 'our-free-model') return;
        let active = true;
        setModelError(false);
        const loadKilo = () => {
            fetchFreeModels().then(value => { if (active) setModels(value); }).catch(() => { if (active) setModelError(true); });
        };
        if (!isOfmRuntimeSupported()) { loadKilo(); return () => { active = false; }; }
        setOfmState('starting');
        // Local service first: it owns the full catalog (anonymous, Kilo, channels, combos).
        primeOfmRuntime()
            .then(async () => {
                const status = await readOfmStatus();
                if (!active) return;
                if (!status?.running) { setOfmState('failed'); loadKilo(); return; }
                setOfmStatus(status);
                setOfmState('running');
                try {
                    const local = await fetchOfmModelCatalog();
                    if (!active) return;
                    setModels(local.map(model => ({
                        id: model.id,
                        name: model.name,
                        contextLength: model.contextLength,
                        mayTrainOnYourPrompts: null,
                    })));
                } catch {
                    if (active) { setModelError(true); loadKilo(); }
                }
            })
            .catch(() => { if (active) { setOfmState('failed'); loadKilo(); } });
        return () => { active = false; };
    }, [settings.provider]);
    const testSequence = useRef(0);
    useEffect(() => () => { testSequence.current += 1; }, []);
    const [testState, setTestState] = useState<TestState>('idle');
    const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null);

    // 即改即存：没有「保存」按钮，避免用户填完忘了提交。
    const update = (patch: Parameters<typeof writeAiSettings>[0]) => {
        setSettings(writeAiSettings(patch));
        testSequence.current += 1;
        setTestState('idle');
        setTestResult(null);
    };

    const runTest = async () => {
        if (testState === 'running') return;
        const sequence = ++testSequence.current;
        setTestState('running');
        setTestResult(null);
        const result = await testConfiguredAiConnection();
        if (testSequence.current !== sequence) return;
        setTestResult(result);
        setTestState('done');
    };

    const fieldClass = 'w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm focus:outline-none focus:border-white/30 transition-colors';
    const ghostButtonClass = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-default';
    const rowDividerClass = isDaylight ? 'border-black/5' : 'border-white/5';

    const renderProviderOption = (id: AiProviderId, label: string) => {
        const selected = settings.provider === id;
        return (
            <button
                key={id}
                type="button"
                aria-pressed={selected}
                onClick={() => update({ provider: id })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${selected
                    ? 'bg-white/15 text-[var(--text-primary)]'
                    : 'opacity-55 hover:opacity-85 text-[var(--text-primary)]'}`}
            >
                {label}
            </button>
        );
    };

    return (
        <div className={`rounded-xl border overflow-hidden ${settingsCardClass}`}>
            <div className={`flex flex-wrap items-center justify-between gap-4 p-4 border-b ${rowDividerClass}`}>
                <div className="space-y-1 text-left min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                        <Sparkles size={15} className="opacity-70" aria-hidden="true" />
                        {t('ui.aiTheme')}
                    </div>
                    <div className="text-xs opacity-50 max-w-[420px]" style={{ color: 'var(--text-secondary)' }}>
                        {t('options.aiThemeDesc')}
                    </div>
                </div>
                <div className={`flex rounded-xl border p-1 shrink-0 ${isDaylight ? 'bg-black/[0.05] border-black/10' : 'bg-white/5 border-white/5'}`}>
                    {renderProviderOption('gemini', 'Google Gemini')}
                    {renderProviderOption('openai', t('options.otherCompatibleApi'))}
                    {isAiBridgeFetchAvailable() && renderProviderOption('our-free-model', t('options.freeModelProvider'))}
                </div>
            </div>

            <div className={`p-4 space-y-3 border-b ${rowDividerClass}`}>
                {settings.provider === 'gemini' ? (
                    <label className="block space-y-1 text-left">
                        <span className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }}>
                            {t('options.geminiApiKey')}
                        </span>
                        <input
                            type="password"
                            autoComplete="off"
                            spellCheck={false}
                            value={settings.geminiApiKey}
                            onChange={(event) => update({ geminiApiKey: event.target.value })}
                            placeholder="AIza..."
                            className={fieldClass}
                            style={{ color: 'var(--text-primary)' }}
                        />
                    </label>
                ) : settings.provider === 'our-free-model' ? (
                    <div className="space-y-2 text-left">
                        <label className="block space-y-1">
                            <span className="text-xs opacity-60">{t('options.freeModelSelect')}</span>
                            <select className={fieldClass} style={{ color: 'var(--text-primary)' }} value={settings.ofmModel} onChange={event => update({ ofmModel: event.target.value, ofmFallbackModels: settings.ofmFallbackModels.filter(id => id !== event.target.value) })}>
                                {!models.some(model => model.id === settings.ofmModel) && <option value={settings.ofmModel}>{settings.ofmModel}</option>}
                                {models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
                            </select>
                        </label>
                        {modelError && <p className="text-xs" role="alert">{t('options.freeModelCatalogFailed')}</p>}
                        {ofmState !== 'unsupported' && (
                            <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 space-y-2">
                                <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                    <span className="opacity-70">{t('options.ofmService')}</span>
                                    <span className="opacity-40">·</span>
                                    <span>
                                        {ofmState === 'starting' && t('options.ofmServiceStarting')}
                                        {ofmState === 'running' && ofmStatus && t('options.ofmServiceRunning', { version: ofmStatus.version, port: ofmStatus.port, count: models.length })}
                                        {ofmState === 'failed' && t('options.ofmServiceFailed')}
                                    </span>
                                    {ofmState === 'running' && (
                                        <button
                                            type="button"
                                            onClick={() => { void openOfmConsole().catch(() => setOfmState('failed')); }}
                                            className={ghostButtonClass}
                                            style={{ color: 'var(--text-primary)' }}
                                        >
                                            {t('options.ofmOpenConsole')}
                                        </button>
                                    )}
                                </div>
                                {ofmState === 'running' && (
                                    <p className="text-[10px] opacity-45">{t('options.ofmConsoleHint')}</p>
                                )}
                            </div>
                        )}
                        {settings.provider === 'our-free-model' && (
                            <label className="block space-y-1">
                                <span className="text-xs opacity-60">{t('options.ofmEffort')}</span>
                                <select
                                    className={fieldClass}
                                    style={{ color: 'var(--text-primary)' }}
                                    value={settings.ofmEffort}
                                    onChange={event => update({ ofmEffort: event.target.value as 'light' | 'balanced' | 'deep' })}
                                >
                                    <option value="light">{t('options.ofmEffortLight')}</option>
                                    <option value="balanced">{t('options.ofmEffortBalanced')}</option>
                                    <option value="deep">{t('options.ofmEffortDeep')}</option>
                                </select>
                            </label>
                        )}
                        <p className="text-xs opacity-70">{t('options.freeModelPrivacy')}</p>
                        <FreeModelRoutingSettings settings={settings} models={models} fieldClass={fieldClass} update={update} />
                    </div>
                ) : (
                    <>
                        <label className="block space-y-1 text-left">
                            <span className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }}>
                                {t('options.openaiApiUrl')}
                            </span>
                            <input
                                type="text"
                                autoComplete="off"
                                spellCheck={false}
                                value={settings.openaiApiUrl}
                                onChange={(event) => update({ openaiApiUrl: event.target.value })}
                                placeholder="https://api.openai.com/v1 or https://api.deepseek.com"
                                className={fieldClass}
                                style={{ color: 'var(--text-primary)' }}
                            />
                        </label>
                        <label className="block space-y-1 text-left">
                            <span className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }}>
                                {t('options.openaiApiModel')}
                            </span>
                            <input
                                type="text"
                                autoComplete="off"
                                spellCheck={false}
                                value={settings.openaiApiModel}
                                onChange={(event) => update({ openaiApiModel: event.target.value })}
                                placeholder="gpt-5.6-luna / deepseek-v4-flash"
                                className={fieldClass}
                                style={{ color: 'var(--text-primary)' }}
                            />
                            <span className="block text-[10px] opacity-45" style={{ color: 'var(--text-secondary)' }}>
                                {t('options.openaiApiModelDesc')}
                            </span>
                        </label>
                        <label className="block space-y-1 text-left">
                            <span className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }}>
                                {t('options.openaiApiTemperature')}
                            </span>
                            <input
                                type="number"
                                min="0"
                                max="2"
                                step="0.1"
                                value={settings.openaiApiTemperature}
                                onChange={(event) => update({ openaiApiTemperature: event.target.value })}
                                placeholder="0.7"
                                className={fieldClass}
                                style={{ color: 'var(--text-primary)' }}
                            />
                        </label>
                        <label className="block space-y-1 text-left">
                            <span className="text-xs opacity-60" style={{ color: 'var(--text-secondary)' }}>
                                {t('options.openaiApiKey')}
                            </span>
                            <input
                                type="password"
                                autoComplete="off"
                                spellCheck={false}
                                value={settings.openaiApiKey}
                                onChange={(event) => update({ openaiApiKey: event.target.value })}
                                placeholder="sk-..."
                                className={fieldClass}
                                style={{ color: 'var(--text-primary)' }}
                            />
                        </label>
                    </>
                )}

                <div className="flex flex-wrap items-center gap-3 text-left">
                    <button
                        type="button"
                        onClick={() => void runTest()}
                        disabled={testState === 'running'}
                        className={ghostButtonClass}
                        style={{ color: 'var(--text-primary)' }}
                    >
                        {testState === 'running'
                            ? <Loader2 size={13} className="animate-spin" />
                            : <Sparkles size={13} />}
                        {testState === 'running' ? t('options.aiTestRunning') : t('options.aiTestConnection')}
                    </button>
                    {testState === 'done' && testResult && (
                        <span className="inline-flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {testResult.ok
                                ? <Check size={12} className="text-green-400" />
                                : <X size={12} className="text-red-400" />}
                            {testResult.ok
                                ? `${t('options.aiTestSuccess')} · ${t('options.aiTestDuration')} ${testResult.durationMs} ms`
                                    + `${testResult.model ? ` · ${t('options.aiTestModel')} ${testResult.model}` : ''}`
                                : `${t('options.aiTestFailed')}${testResult.error ? `: ${testResult.error}` : ''}`}
                        </span>
                    )}
                </div>
                {testState === 'done' && testResult?.ok && testResult.reply && (
                    <div className="text-[11px] opacity-55 break-words text-left" style={{ color: 'var(--text-secondary)' }}>
                        {testResult.reply}
                    </div>
                )}

                <div className="text-[10px] opacity-45 text-left" style={{ color: 'var(--text-secondary)' }}>
                    {settings.provider === 'our-free-model' ? t('options.freeModelNoKey') : t('options.aiKeyStoredLocally')}
                </div>
            </div>

            {/* Eleven-page Our Free Model management UI (self-gates to the
                native runtime; the desktop host keeps its own web shell). */}
            <div className="mt-3">
                <OurFreeModelManager settingsCardClass={settingsCardClass} isDaylight={isDaylight} />
            </div>
        </div>
    );
};

export default AiProviderSettings;
