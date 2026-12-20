import { Award, CheckCircle2, HelpCircle, KeyRound, RotateCcw, ArrowLeft } from 'lucide-react';
import { Button } from './ui/button';
import { useQuestStore } from '../state/questStore';

export function QuestOverlay() {
  const phase = useQuestStore((s) => s.phase);
  const questions = useQuestStore((s) => s.questions);
  const currentQuestionIndex = useQuestStore((s) => s.currentQuestionIndex);
  const question = useQuestStore((s) => s.question);
  const keysEarned = useQuestStore((s) => s.keysEarned);
  const activeDecorationName = useQuestStore((s) => s.activeDecorationName);
  const activeDecorationMotif = useQuestStore((s) => s.activeDecorationMotif);
  const focusedOptionIndex = useQuestStore((s) => s.focusedOptionIndex);
  const feedback = useQuestStore((s) => s.feedback);
  const feedbackMessage = useQuestStore((s) => s.feedbackMessage);
  const attempts = useQuestStore((s) => s.attempts);
  const setFocusedOptionIndex = useQuestStore((s) => s.setFocusedOptionIndex);
  const selectOption = useQuestStore((s) => s.selectOption);
  const replayLock = useQuestStore((s) => s.replayLock);
  const resetToLanding = useQuestStore((s) => s.resetToLanding);

  if (phase === 'landing' || phase === 'transitioning') return null;

  const isUnlocked = phase === 'unlocked';
  const isUnlocking = phase === 'unlocking';
  const totalLocks = Math.max(1, questions.length);
  const isFinalKeyTurning = isUnlocking && currentQuestionIndex + 1 >= totalLocks;
  const motifLabel = activeDecorationMotif
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-6">
      {/* Top row: Compact header + holographic question card (never covers the chest or decoration) */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="stark-glass-panel pointer-events-auto max-w-xl rounded-2xl p-5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ivory">
            <span className="font-display font-semibold text-white">STARK 2K89</span>
            <span aria-hidden="true" className="text-lavender">·</span>
            <span>{question.topicTitle}</span>
            <span aria-hidden="true" className="text-lavender">·</span>
            <span className="font-mono tabular-nums text-white">
              {isUnlocked
                ? `${totalLocks} of ${totalLocks} unlocked`
                : `Lock ${currentQuestionIndex + 1} of ${totalLocks}`}
            </span>
            <span aria-hidden="true" className="text-lavender">·</span>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-sand">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {keysEarned} / {totalLocks}
            </span>
            {attempts > 0 && (
              <>
                <span aria-hidden="true" className="text-lavender">·</span>
                <span className="font-mono tabular-nums">
                  {attempts} {attempts === 1 ? 'try' : 'tries'}
                </span>
              </>
            )}
          </div>

          {/* Static key progress indicator across all questions */}
          {totalLocks > 1 && (
            <div
              className="mt-2.5 flex flex-wrap items-center gap-1.5"
              aria-label={`Progress: ${keysEarned} of ${totalLocks} keys earned`}
            >
              {questions.map((qItem, idx) => {
                const earned = idx < keysEarned;
                const current = !isUnlocked && idx === currentQuestionIndex;
                return (
                  <span
                    key={qItem.id}
                    className={`h-2 w-6 rounded-full border ${
                      earned
                        ? 'border-sand bg-sand'
                        : current
                          ? 'border-white bg-lavender/70'
                          : 'border-lavender/50 bg-plum'
                    }`}
                  />
                );
              })}
            </div>
          )}

          <h1 className="mt-2.5 font-display text-2xl font-semibold leading-snug text-white">
            {isUnlocked ? 'Chest opened — decoration awarded' : question.prompt}
          </h1>

          <p className="mt-2 text-base leading-relaxed text-ivory">
            {isUnlocked
              ? `All ${totalLocks} ${totalLocks === 1 ? 'answer' : 'answers'} correct. You unlocked ${activeDecorationName} (${motifLabel}).`
              : `Source quote: “${question.sourceQuote}”`}
          </p>

          {!isUnlocked && feedback === 'incorrect' && (
            <div
              role="status"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-sand/80 bg-plum p-3.5 text-base text-white"
            >
              <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-sand" aria-hidden="true" />
              <div>
                <span className="font-semibold">Not that key — try again. </span>
                <span className="text-ivory">{feedbackMessage}</span>
              </div>
            </div>
          )}

          {!isUnlocked && feedback === 'correct' && !isUnlocking && (
            <div
              role="status"
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-sand bg-plum p-3 text-sm text-white"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sand" aria-hidden="true" />
              <span>{feedbackMessage}</span>
            </div>
          )}

          {isUnlocking && (
            <p className="mt-3 text-base font-medium text-white">
              {isFinalKeyTurning
                ? `Final key turned — opening chest to reveal ${activeDecorationName}…`
                : `Key ${keysEarned} of ${totalLocks} earned — unlocking next padlock…`}
            </p>
          )}
        </div>

        {/* Top-right compact navigation actions */}
        <div className="pointer-events-auto flex items-center gap-2">
          {isUnlocked && (
            <Button variant="primary" size="compact" onClick={replayLock}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Replay quest
            </Button>
          )}
          <Button variant="secondary" size="compact" onClick={resetToLanding}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            New passage
          </Button>
        </div>
      </div>

      {/* Bottom area: Awarded decoration celebration or keyboard-first key selector ribbon */}
      <div className="pointer-events-none flex flex-col items-center gap-3 pb-16">
        {isUnlocked ? (
          <div className="stark-glass-panel pointer-events-auto flex max-w-xl items-center gap-4 rounded-2xl border border-sand px-6 py-4 text-white">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-sand bg-plum text-sand">
              <Award className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-medium text-sand">
                Decoration awarded · {motifLabel}
              </p>
              <p className="font-display text-xl font-semibold text-white">
                {activeDecorationName}
              </p>
              <p className="mt-0.5 text-sm text-ivory">
                All {totalLocks} keys collected — this trophy is saved in your Student Profile.
              </p>
            </div>
          </div>
        ) : (
          <section
            aria-label="Answer key selection"
            className="pointer-events-auto w-full max-w-4xl"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {question.options.map((opt, idx) => {
                const isFocused = focusedOptionIndex === idx;
                return (
                  <button
                    key={`${currentQuestionIndex}-${question.id}-${opt.id}`}
                    type="button"
                    disabled={isUnlocking}
                    aria-pressed={isFocused}
                    onFocus={() => setFocusedOptionIndex(idx)}
                    onMouseEnter={() => setFocusedOptionIndex(idx)}
                    onClick={() => selectOption(opt.id)}
                    className={`stark-glass-panel flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl px-4 py-3 text-left text-base transition-[transform,border-color,background-color] duration-150 ${
                      isFocused
                        ? 'border-sand bg-lavender/25 text-white -translate-y-0.5'
                        : 'border-lavender/55 text-ivory hover:border-ivory/75'
                    }`}
                  >
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-sand/80 bg-plum font-mono text-sm font-medium text-white">
                      {idx + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {opt.label}
                    </span>
                    <KeyRound
                      className={`h-4 w-4 shrink-0 ${
                        isFocused ? 'text-sand' : 'text-lavender'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-center text-sm text-ivory">
              Click a 3D key, tap above, or press keys 1–4 / Arrows + Enter
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
