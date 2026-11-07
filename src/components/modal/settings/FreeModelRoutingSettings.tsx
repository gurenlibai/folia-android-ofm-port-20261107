import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AiSettings } from '../../../services/aiSettings';
import type { FreeModel } from '../../../services/ourFreeModelClient';

// src/components/modal/settings/FreeModelRoutingSettings.tsx
// Kilo-only model routing controls; account channels and streaming are not included.

type Props = {
    settings: AiSettings;
    models: FreeModel[];
    fieldClass: string;
    update: (patch: Partial<AiSettings>) => void;
};

const FreeModelRoutingSettings: React.FC<Props> = ({ settings, models, fieldClass, update }) => {
    const { t } = useTranslation();
    const known = new Set(models.map(model => model.id));
    const entries = [
        ...models.map(model => ({ id: model.id, name: model.name })),
        ...settings.ofmFallbackModels.filter(id => !known.has(id)).map(id => ({ id, name: id })),
    ].filter(model => model.id !== settings.ofmModel);

    const toggle = (id: string, checked: boolean) => {
        const previous = settings.ofmFallbackModels;
        update({ ofmFallbackModels: checked ? [...previous.filter(value => value !== id), id].slice(0, 10) : previous.filter(value => value !== id) });
    };

    return (
        <details className="text-left text-xs">
            <summary className="cursor-pointer font-semibold">{t('options.freeModelRouting')}</summary>
            <p className="my-2 opacity-70">{t('options.freeModelRoutingDesc')}</p>
            <label className="block space-y-1">
                <span>{t('options.freeModelRoutingStrategy')}</span>
                <select className={fieldClass} value={settings.ofmRoutingStrategy} onChange={event => update({ ofmRoutingStrategy: event.target.value === 'round-robin' ? 'round-robin' : 'fallback' })}>
                    <option value="fallback">{t('options.freeModelFallback')}</option>
                    <option value="round-robin">{t('options.freeModelRoundRobin')}</option>
                </select>
            </label>
            <fieldset className="mt-2 space-y-1">
                <legend className="opacity-70">{t('options.freeModelFallbackList')}</legend>
                {entries.map(model => {
                    const index = settings.ofmFallbackModels.indexOf(model.id);
                    return <label key={model.id} className="flex items-center gap-2 py-1">
                        <input type="checkbox" checked={index !== -1} disabled={index === -1 && settings.ofmFallbackModels.length >= 10} onChange={event => toggle(model.id, event.target.checked)} />
                        <span>{index !== -1 ? `${index + 1}. ` : ''}{model.name}</span>
                    </label>;
                })}
            </fieldset>
        </details>
    );
};

export default FreeModelRoutingSettings;
