import { type FormEvent } from 'react';
import { ArrowRight, BookOpen, ShieldCheck } from 'lucide-react';
import { Button } from './ui/button';
import { MAX_INPUT_LENGTH, MIN_INPUT_LENGTH } from '../data/m0Lesson';
import { useQuestStore } from '../state/questStore';

export function LandingOverlay() {
  const phase = useQuestStore((s) => s.phase);
  const sourceText = useQuestStore((s) => s.sourceText);
  const inputError = useQuestStore((s) => s.inputError);
  const setSourceText = useQuestStore((s) => s.setSourceText);
  const submitPassage = useQuestStore((s) => s.submitPassage);
  const loadSamplePassage = useQuestStore((s) => s.loadSamplePassage);

  if (phase !== 'landing' && phase !== 'transitioning') return null;

  const isTransitioning = phase === 'transitioning';
  const charCount = sourceText.trim().length;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitPassage();
  };

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-6 transition-opacity duration-300 ${
        isTransitioning ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Minimal single-row brand mark */}
      <header className="flex items-center justify-between">
        <span className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          STARK 2K89
        </span>
        <div className="flex items-center gap-3 text-sm text-ivory">
          <span>Treasure Quest</span>
          <span aria-hidden="true" className="text-lavender">·</span>
          <span>Offline Ready</span>
        </div>
      </header>

      {/* Center floating glass input bar */}
      <main className="mx-auto w-full max-w-2xl pb-10">
        <div className="mb-5 text-center">
          <h1
            className="font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl"
            style={{ textWrap: 'balance' }}
          >
            Unlock what you read
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-ivory sm:text-lg">
            Paste any study passage to forge an interactive 3D padlock quest in one calm click.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="stark-glass-input pointer-events-auto rounded-2xl p-5 sm:p-6"
          noValidate
        >
          <label
            htmlFor="passage-input"
            className="block text-base font-medium text-white"
          >
            Educational passage
          </label>
          <textarea
            id="passage-input"
            name="passage"
            rows={4}
            maxLength={MAX_INPUT_LENGTH}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                submitPassage();
              }
            }}
            aria-describedby="passage-help passage-error"
            aria-invalid={Boolean(inputError)}
            placeholder="Paste notes, a textbook paragraph, or a science explanation..."
            className="mt-3 w-full resize-none rounded-xl border border-lavender/55 bg-plum/90 p-4 text-base leading-relaxed text-ivory placeholder:text-ivory/60 focus:border-sand"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <div
              id="passage-help"
              className="flex flex-wrap items-center gap-2 text-sm text-ivory"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-sand" aria-hidden="true" />
                Local processing
              </span>
              <span aria-hidden="true" className="text-lavender">·</span>
              <span className="font-mono tabular-nums">
                {charCount}/{MAX_INPUT_LENGTH}
              </span>
              <span aria-hidden="true" className="text-lavender">·</span>
              <span>Min {MIN_INPUT_LENGTH} chars</span>
            </div>

            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                size="compact"
                onClick={loadSamplePassage}
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                Load sample
              </Button>
              <Button type="submit" variant="primary" disabled={isTransitioning}>
                <span>{isTransitioning ? 'Entering quest' : 'Start quest'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {inputError ? (
            <p
              id="passage-error"
              role="alert"
              className="mt-3 rounded-lg border border-sand bg-plum p-3 text-base font-medium text-white"
            >
              {inputError}
            </p>
          ) : (
            <span id="passage-error" className="sr-only" />
          )}
        </form>
      </main>

      {/* Reserve clean space so floating input doesn't collide with bottom control dock */}
      <div className="h-14" aria-hidden="true" />
    </div>
  );
}
