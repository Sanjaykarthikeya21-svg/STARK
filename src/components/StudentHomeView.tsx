import { useState } from 'react';
import {
  Atom,
  Award,
  BookOpen,
  Code2,
  Compass,
  Contrast,
  FlaskConical,
  KeyRound,
  Leaf,
  LogOut,
  Play,
  Sparkles,
  Upload,
  UserCircle2,
  X,
} from 'lucide-react';
import { Button } from './ui/button';
import { CreateQuestModal } from './CreateQuestModal';
import { PWAInstallButton } from './PWAInstallButton';
import { buildM0Questions, detectBranchFromText } from '../data/m0Lesson';
import { useAuthStore } from '../state/authStore';
import { useQuestStore } from '../state/questStore';
import { TIER_BUDGETS, type QualityTier } from '../3d/utils/gpuDetect';
import type { Decoration, Quest } from '../schemas/domain';

function BranchIcon({ icon }: { icon: string }) {
  if (icon === 'leaf') return <Leaf className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (icon === 'flask') return <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (icon === 'atom') return <Atom className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (icon === 'book') return <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />;
  if (icon === 'compass') return <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />;
  return <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

export function StudentHomeView() {
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.studentProfile);
  const branches = useAuthStore((s) => s.branches);
  const quests = useAuthStore((s) => s.quests);
  const progress = useAuthStore((s) => s.progress);
  const awards = useAuthStore((s) => s.awards);
  const decorations = useAuthStore((s) => s.decorations);
  const logout = useAuthStore((s) => s.logout);
  const dispatchAppEvent = useAuthStore((s) => s.dispatchAppEvent);
  const addOfflineQuestInBranch = useAuthStore((s) => s.addOfflineQuestInBranch);

  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const highContrast = useQuestStore((s) => s.highContrast);
  const qualityTier = useQuestStore((s) => s.qualityTier);
  const setReducedMotion = useQuestStore((s) => s.setReducedMotion);
  const setHighContrast = useQuestStore((s) => s.setHighContrast);
  const setQualityTier = useQuestStore((s) => s.setQualityTier);
  const loadQuest = useQuestStore((s) => s.loadQuest);
  const setSourceText = useQuestStore((s) => s.setSourceText);

  const [activeBranchId, setActiveBranchId] = useState<string>('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const selectedBranchId = branches.some((b) => b.id === activeBranchId)
    ? activeBranchId
    : (branches[0]?.id ?? '');
  const selectedBranch = branches.find((b) => b.id === selectedBranchId);
  const filteredQuests = selectedBranchId
    ? quests.filter((q) => q.branchId === selectedBranchId)
    : [];

  const handleOpenQuest = (quest: Quest, explicitDecoration?: Decoration | null) => {
    const deco =
      explicitDecoration ??
      decorations.find((d) => d.id === quest.decorationId) ??
      useAuthStore.getState().decorations.find((d) => d.id === quest.decorationId) ??
      null;
    loadQuest(quest, deco);
    dispatchAppEvent({ type: 'ENTER_QUEST' });
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between overflow-y-auto p-5 sm:p-8">
      {/* Top header with always-visible accessible Profile button */}
      <header className="pointer-events-auto flex items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <span className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            STARK 2K89
          </span>
          <span className="hidden text-sm text-ivory sm:inline whitespace-nowrap shrink-0">
            Quest Library
          </span>
        </div>

        <div className="flex items-center gap-3">
          <PWAInstallButton />
          <button
            type="button"
            aria-label="Open student profile"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((v) => !v)}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-lavender/70 bg-plum/95 px-4 py-2 text-base font-medium text-white hover:border-sand"
          >
            <UserCircle2 className="h-5 w-5 text-sand" aria-hidden="true" />
            <span className="whitespace-nowrap shrink-0">
              {profile?.name ?? user?.name ?? 'Profile'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Quest Library Panel */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center py-6">
        <section className="stark-glass-panel pointer-events-auto rounded-2xl p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-semibold text-white">
                Welcome back, {profile?.name?.split(' ')[0] ?? 'learner'}
              </h1>
              <p className="mt-1 text-base text-ivory">
                Class {profile?.className ?? '—'} · Section {profile?.section ?? '—'} · Roll{' '}
                <span className="font-mono tabular-nums">{profile?.rollNumber ?? '—'}</span>
                <span aria-hidden="true" className="mx-2 text-lavender">·</span>
                {awards.length} decoration{awards.length === 1 ? '' : 's'} earned
              </p>
            </div>
            <Button
              variant="primary"
              onClick={() => setCreateOpen(true)}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Create quest (text, PDF, image)</span>
            </Button>
          </div>

          {/* Branch tabs (one specific branch active at a time — never lumped together) */}
          <div
            role="tablist"
            aria-label="Choose a subject branch"
            className="mt-6 flex flex-wrap items-center gap-2 border-b border-lavender/35 pb-4"
          >
            {branches.map((branch) => {
              const selected = selectedBranchId === branch.id;
              const count = quests.filter((q) => q.branchId === branch.id).length;
              return (
                <button
                  key={branch.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveBranchId(branch.id)}
                  className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-4 py-2 text-base font-medium whitespace-nowrap shrink-0 ${
                    selected
                      ? 'border-sand bg-lavender/25 text-white'
                      : 'border-lavender/45 bg-plum text-ivory hover:border-ivory/70'
                  }`}
                >
                  <BranchIcon icon={branch.icon} />
                  <span>{branch.name}</span>
                  <span className="font-mono text-sm tabular-nums text-sand">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedBranch && (
            <p className="mt-4 text-sm text-ivory">
              Showing quests in <span className="font-semibold text-white">{selectedBranch.name}</span>
            </p>
          )}

          {/* Quest Cards */}
          {filteredQuests.length === 0 ? (
            <p className="mt-8 text-center text-base text-ivory">
              No quests are published in this branch yet.
            </p>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredQuests.map((quest) => {
                const branch = branches.find((b) => b.id === quest.branchId);
                const qp = progress.find((p) => p.questId === quest.id);
                const earned = qp?.keysEarned ?? 0;
                const deco = decorations.find((d) => d.id === quest.decorationId);
                return (
                  <article
                    key={quest.id}
                    className="flex flex-col justify-between rounded-xl border border-lavender/50 bg-plum/90 p-5"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm text-ivory">
                        <BranchIcon icon={branch?.icon ?? 'code'} />
                        <span>{branch?.name ?? 'General'}</span>
                        <span aria-hidden="true" className="text-lavender">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <KeyRound className="h-3.5 w-3.5 text-sand" aria-hidden="true" />
                          {earned} / {quest.keysRequired} keys
                        </span>
                      </div>
                      <h2 className="mt-2 font-display text-xl font-semibold text-white">
                        {quest.title}
                      </h2>
                      <p className="mt-1 text-base text-ivory">
                        Reward: {deco?.name ?? 'Topic Decoration'}
                        {qp?.decorationAwarded ? ' (Earned)' : ' (Locked)'}
                      </p>
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <Button variant="primary" size="compact" onClick={() => handleOpenQuest(quest)}>
                        <Play className="h-4 w-4" aria-hidden="true" />
                        <span>{qp?.completedAt ? 'Replay quest' : 'Open quest'}</span>
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Slide-over accessible Profile Drawer */}
      {profileOpen && (
        <aside
          role="dialog"
          aria-modal="false"
          aria-label="Student profile"
          className="stark-glass-panel pointer-events-auto fixed right-5 top-20 z-40 w-[min(360px,calc(100vw-2.5rem))] rounded-2xl p-6 text-ivory"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-white">
              Student profile
            </h2>
            <button
              type="button"
              aria-label="Close profile panel"
              onClick={() => setProfileOpen(false)}
              className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-lavender/50 bg-plum text-ivory hover:border-sand hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 border-b border-lavender/35 pb-4 text-base">
            <div>
              <dt className="text-sm text-ivory">Name</dt>
              <dd className="font-medium text-white">{profile?.name ?? user?.name}</dd>
            </div>
            <div>
              <dt className="text-sm text-ivory">Roll number</dt>
              <dd className="font-mono font-medium tabular-nums text-white">
                {profile?.rollNumber ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ivory">Class</dt>
              <dd className="font-medium text-white">{profile?.className ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-sm text-ivory">Section</dt>
              <dd className="font-medium text-white">{profile?.section ?? '—'}</dd>
            </div>
          </dl>

          <div className="mt-4 border-b border-lavender/35 pb-4">
            <h3 className="flex items-center gap-2 text-base font-medium text-white">
              <Award className="h-4 w-4 text-sand" aria-hidden="true" />
              <span>Earned decorations ({awards.length})</span>
            </h3>
            {awards.length === 0 ? (
              <p className="mt-1.5 text-sm text-ivory">
                Complete a quest to unlock your first decoration.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-sm text-ivory">
                {awards.map((a) => {
                  const deco = decorations.find((d) => d.id === a.decorationId);
                  return (
                    <li key={a.id} className="text-white">
                      {deco?.name ?? a.decorationId}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="mt-4 space-y-2.5">
            <Button
              variant={reducedMotion ? 'toggleActive' : 'toggle'}
              className="w-full justify-start"
              aria-pressed={reducedMotion}
              onClick={() => setReducedMotion(!reducedMotion)}
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Reduced motion: {reducedMotion ? 'On' : 'Off'}</span>
            </Button>
            <Button
              variant={highContrast ? 'toggleActive' : 'toggle'}
              className="w-full justify-start"
              aria-pressed={highContrast}
              onClick={() => setHighContrast(!highContrast)}
            >
              <Contrast className="h-4 w-4" aria-hidden="true" />
              <span>High contrast: {highContrast ? 'On' : 'Off'}</span>
            </Button>
            <div className="flex items-center justify-between gap-2 pt-1">
              <label htmlFor="profile-tier" className="text-sm text-ivory">
                Quality tier
              </label>
              <select
                id="profile-tier"
                value={qualityTier}
                onChange={(e) => setQualityTier(e.target.value as QualityTier)}
                className="min-h-[44px] cursor-pointer rounded-lg border border-lavender/60 bg-plum px-3 text-sm text-white"
              >
                {(['low', 'balanced', 'high'] as const).map((tier) => (
                  <option key={tier} value={tier}>
                    {TIER_BUDGETS[tier].label}
                  </option>
                ))}
              </select>
            </div>
            <Button
              variant="secondary"
              className="mt-2 w-full justify-center"
              onClick={() => void logout()}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </Button>
          </div>
        </aside>
      )}

      <CreateQuestModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onQuestCreated={(quest, branch) => {
          setActiveBranchId(branch.id);
          setCreateOpen(false);
          handleOpenQuest(quest);
        }}
        onUseOfflineText={(rawText) => {
          const detected = detectBranchFromText(rawText);
          const built = buildM0Questions(rawText);
          const first = built[0];
          const suffix = Math.random().toString(36).slice(2, 7);
          const questId = `qst-local-${suffix}`;
          const topicId = `top-local-${suffix}`;
          const decoId = `dec-local-${suffix}`;
          const concepts = built.map((qItem, idx) => ({
            id: `c-${suffix}-${idx}`,
            title: qItem.conceptTitle,
            summary: qItem.explanation,
            sourceQuote: qItem.sourceQuote,
            order: idx,
          }));
          const questQuestions = built.map((qItem, idx) => {
            const correctOpt = qItem.options.find((o) => o.isCorrect) ?? qItem.options[0];
            return {
              id: `qn-${suffix}-${idx}`,
              conceptId: concepts[idx].id,
              prompt: qItem.prompt,
              options: qItem.options.map((o) => ({
                id: o.id,
                label: o.label,
                detail: o.detail,
                misconception: o.misconception,
              })),
              correctOptionId: correctOpt.id,
              explanation: qItem.explanation,
              difficulty: Math.min(5, Math.max(1, 1 + Math.floor(idx / 3))),
              sourceQuote: qItem.sourceQuote,
            };
          });
          const newQuest: Quest = {
            id: questId,
            schoolId: 'school-alpha',
            topicId,
            branchId: '',
            version: 1,
            title: first.topicTitle,
            locale: 'en',
            keysRequired: questQuestions.length,
            decorationId: decoId,
            themeTags: ['island'],
            primaryTheme: 'island',
            concepts,
            questions: questQuestions,
          };
          const newDeco: Decoration = {
            id: decoId,
            schoolId: 'school-alpha',
            name: `${detected.name} Emblem`,
            branchId: '',
            topicId,
            descriptor: `Earned by completing ${first.topicTitle} in ${detected.name}.`,
            rarity: 'standard',
            proceduralSpec: {
              branchMotif: detected.slug,
              topicKeyword: first.topicTitle.toLowerCase().slice(0, 24),
              seed: 2089,
            },
          };
          const filedBranch = addOfflineQuestInBranch({
            branchName: detected.name,
            branchSlug: detected.slug,
            branchIcon: detected.icon,
            quest: newQuest,
            decoration: newDeco,
          });
          setSourceText(rawText);
          setActiveBranchId(filedBranch.id);
          setCreateOpen(false);
          handleOpenQuest(
            { ...newQuest, branchId: filedBranch.id },
            { ...newDeco, branchId: filedBranch.id },
          );
        }}
      />

      <div className="h-14 shrink-0" aria-hidden="true" />
    </div>
  );
}
