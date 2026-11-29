import React, { useEffect, useState } from 'react';
import type { OfmPageProps } from './FreeModelsPage';
import { createAiFetch, isAiBridgeFetchAvailable } from '../../../../services/aiNativeFetch';

// Recommended projects page (推荐项目): the three companion repositories
// (EAC-Desktop / EAC-Pack / EAC-design-world) with live GitHub star, fork
// and last-push numbers. Per README the block NEVER invents numbers: when
// GitHub cannot be reached the metrics stay hidden and only the static
// description + link remain.

type Project = { repo: string; descriptionKey: string };
const PROJECTS: Project[] = [
    { repo: 'deepseek-ai/EAC-Desktop', descriptionKey: 'ofm.recommended.eacDesktop' },
    { repo: 'deepseek-ai/EAC-Pack', descriptionKey: 'ofm.recommended.eacPack' },
    { repo: 'deepseek-ai/EAC-design-world', descriptionKey: 'ofm.recommended.eacDesign' },
];

type GithubMetrics = { stars?: number; forks?: number; pushedAt?: string };

const RecommendedPage: React.FC<OfmPageProps> = ({ t }) => {
    const [metrics, setMetrics] = useState<Record<string, GithubMetrics>>({});
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const fetchFn = createAiFetch();
                const entries = await Promise.all(PROJECTS.map(async project => {
                    const response = await fetchFn(`https://api.github.com/repos/${project.repo}`, {
                        headers: { accept: 'application/vnd.github+json' },
                    });
                    if (!response.ok) return [project.repo, {}] as const;
                    const body = await response.json() as { stargazers_count?: number; forks_count?: number; pushed_at?: string };
                    return [project.repo, {
                        stars: typeof body.stargazers_count === 'number' ? body.stargazers_count : undefined,
                        forks: typeof body.forks_count === 'number' ? body.forks_count : undefined,
                        pushedAt: typeof body.pushed_at === 'string' ? body.pushed_at : undefined,
                    }] as const;
                }));
                if (!active) return;
                const map: Record<string, GithubMetrics> = {};
                for (const [repo, value] of entries) map[repo] = value;
                setMetrics(map);
            } catch {
                if (active) setFailed(true); // offline: hide metrics, keep cards
            }
        };
        void load();
        return () => { active = false; };
    }, []);

    const openRepo = (repo: string) => {
        const url = `https://github.com/${repo}`;
        if (isAiBridgeFetchAvailable()) {
            // On Android, links leave through the system browser intent the
            // Folia shell already provides for external URLs.
            window.open(url, '_blank', 'noopener');
        } else {
            window.open(url, '_blank', 'noopener');
        }
    };

    return (
        <div className="space-y-2 text-xs" data-testid="ofm-page-recommended">
            <p className="opacity-70">{t('ofm.recommended.desc')}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {PROJECTS.map(project => {
                    const value = metrics[project.repo];
                    return (
                        <div key={project.repo} className="rounded-lg border p-2 space-y-1" style={{ borderColor: 'var(--border-color)' }}
                            data-testid={`ofm-recommended-${project.repo}`}>
                            <div className="font-medium break-all">{project.repo}</div>
                            <p className="opacity-70">{t(project.descriptionKey)}</p>
                            {/* Metrics render ONLY when GitHub answered — never invented. */}
                            {!failed && value && (value.stars !== undefined || value.pushedAt) && (
                                <p className="opacity-60" data-testid={`ofm-recommended-metrics-${project.repo}`}>
                                    {value.stars !== undefined ? t('ofm.recommended.stars', { count: value.stars.toLocaleString() }) : ''}
                                    {value.forks !== undefined ? ` · ${t('ofm.recommended.forks', { count: value.forks.toLocaleString() })}` : ''}
                                    {value.pushedAt ? ` · ${t('ofm.recommended.pushed', { date: value.pushedAt.slice(0, 10) })}` : ''}
                                </p>
                            )}
                            <button type="button" className="px-2 py-1 rounded border" style={{ borderColor: 'var(--border-color)' }}
                                onClick={() => openRepo(project.repo)}>
                                {t('ofm.recommended.open')}
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

export default RecommendedPage;
