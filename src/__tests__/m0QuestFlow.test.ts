import { beforeEach, describe, expect, it } from 'vitest';
import {
  SAMPLE_PASSAGE,
  buildM0Question,
  buildM0Questions,
  detectBranchFromText,
  validateSourceText,
} from '../data/m0Lesson';
import { useQuestStore } from '../state/questStore';

describe('M0 grounded lesson builder', () => {
  it('rejects overly short passages', () => {
    const res = validateSourceText('too short');
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
  });

  it('grounds sample pollination question verbatim in source text', () => {
    const q = buildM0Question(SAMPLE_PASSAGE);
    expect(SAMPLE_PASSAGE).toContain(q.sourceQuote);
    expect(q.options).toHaveLength(4);
    expect(q.options.filter((o) => o.isCorrect)).toHaveLength(1);
    expect(q.options.filter((o) => !o.isCorrect).every((o) => Boolean(o.misconception))).toBe(true);
  });

  it('creates multiple distinct grounded questions from multi-sentence content', () => {
    const sampleSet = buildM0Questions(SAMPLE_PASSAGE);
    expect(sampleSet.length).toBeGreaterThanOrEqual(3);
    expect(new Set(sampleSet.map((q) => q.prompt)).size).toBe(sampleSet.length);
    for (const q of sampleSet) {
      expect(SAMPLE_PASSAGE).toContain(q.sourceQuote);
      expect(q.options).toHaveLength(4);
      expect(q.options.filter((o) => o.isCorrect)).toHaveLength(1);
    }

    const customNotes =
      'Photosynthesis converts sunlight energy inside chloroplasts into chemical glucose molecules. ' +
      'Roots absorb mineral ions and water from surrounding soil through tiny root hairs. ' +
      'Xylem tubes transport water upward from roots to leaves for evaporation and cooling. ' +
      'Stomata pores open on leaf undersides to exchange carbon dioxide and oxygen gas.';
    const customSet = buildM0Questions(customNotes);
    expect(customSet.length).toBe(4);
    expect(new Set(customSet.map((q) => q.id)).size).toBe(4);
  });

  it('grounds arbitrary custom text verbatim in source text', () => {
    const custom =
      'Photosynthesis converts sunlight energy inside chloroplasts into chemical glucose molecules while releasing oxygen gas.';
    const q = buildM0Question(custom);
    expect(custom).toContain(q.sourceQuote);
  });

  it('identifies the specific academic branch for study passages and never returns All', () => {
    expect(detectBranchFromText(SAMPLE_PASSAGE).name).toBe('Botany');
    expect(
      detectBranchFromText('A loop repeats code until a variable satisfies a termination condition in the algorithm.').name,
    ).toBe('Computer Science');
    expect(
      detectBranchFromText('Gravity causes acceleration proportional to net force, changing velocity and momentum.').name,
    ).toBe('Physics');
    expect(
      detectBranchFromText('An acid reacts with a base in a chemical reaction exchanging electrons and atoms.').name,
    ).toBe('Chemistry');
    expect(
      detectBranchFromText('The ancient empire signed a peace treaty after a decisive century-long war.').name,
    ).toBe('History');
    expect(detectBranchFromText('Brief note about everyday scheduling habits.').name).not.toBe('All');
  });
});

describe('M0 quest store & keyboard-only unlock path', () => {
  beforeEach(() => {
    useQuestStore.setState({
      phase: 'landing',
      sourceText: SAMPLE_PASSAGE,
      inputError: null,
      currentQuestionIndex: 0,
      keysEarned: 0,
      answeredCorrectly: [],
      chestOpened: false,
      focusedOptionIndex: 0,
      selectedOptionId: null,
      feedback: 'idle',
      feedbackMessage: '',
      attempts: 0,
      reducedMotion: false,
    });
  });

  it('keeps the chest closed between locks and opens it with decoration reveal only after all answers are right', () => {
    expect(useQuestStore.getState().submitPassage()).toBe(true);
    expect(useQuestStore.getState().phase).toBe('transitioning');
    const total = useQuestStore.getState().questions.length;
    expect(total).toBeGreaterThanOrEqual(3);

    useQuestStore.getState().completeTransition();
    expect(useQuestStore.getState().phase).toBe('quest');
    expect(useQuestStore.getState().chestOpened).toBe(false);

    // Keyboard wrap backward from 0 -> 3
    useQuestStore.getState().moveFocus(-1);
    expect(useQuestStore.getState().focusedOptionIndex).toBe(3);

    // Wrong option triggers gentle non-punitive feedback and does not advance
    const wrong = useQuestStore.getState().question.options.find((o) => !o.isCorrect)!;
    useQuestStore.getState().selectOption(wrong.id);
    expect(useQuestStore.getState().phase).toBe('quest');
    expect(useQuestStore.getState().feedback).toBe('incorrect');
    expect(useQuestStore.getState().attempts).toBe(1);
    expect(useQuestStore.getState().currentQuestionIndex).toBe(0);

    // Unlock every intermediate lock -> chest MUST stay closed until the final lock finishes
    for (let i = 0; i < total - 1; i += 1) {
      const correct = useQuestStore.getState().question.options.find((o) => o.isCorrect)!;
      useQuestStore.getState().selectOption(correct.id);
      expect(useQuestStore.getState().phase).toBe('unlocking');
      expect(useQuestStore.getState().chestOpened).toBe(false);
      useQuestStore.getState().completeUnlock();
      expect(useQuestStore.getState().phase).toBe('quest');
      expect(useQuestStore.getState().currentQuestionIndex).toBe(i + 1);
      expect(useQuestStore.getState().chestOpened).toBe(false);
    }

    // Final lock answered right -> chest opens and decoration is awarded
    const finalCorrect = useQuestStore.getState().question.options.find((o) => o.isCorrect)!;
    useQuestStore.getState().selectOption(finalCorrect.id);
    expect(useQuestStore.getState().phase).toBe('unlocking');
    useQuestStore.getState().completeUnlock();
    expect(useQuestStore.getState().phase).toBe('unlocked');
    expect(useQuestStore.getState().chestOpened).toBe(true);
    expect(useQuestStore.getState().keysEarned).toBe(total);
  });

  it('skips motion transitions when reducedMotion is enabled and still requires all answers', () => {
    useQuestStore.getState().setReducedMotion(true);
    useQuestStore.getState().submitPassage();
    expect(useQuestStore.getState().phase).toBe('quest');
    const total = useQuestStore.getState().questions.length;

    for (let i = 0; i < total - 1; i += 1) {
      const correct = useQuestStore.getState().question.options.find((o) => o.isCorrect)!;
      useQuestStore.getState().selectOption(correct.id);
      expect(useQuestStore.getState().phase).toBe('quest');
      expect(useQuestStore.getState().chestOpened).toBe(false);
    }

    const lastCorrect = useQuestStore.getState().question.options.find((o) => o.isCorrect)!;
    useQuestStore.getState().selectOption(lastCorrect.id);
    expect(useQuestStore.getState().phase).toBe('unlocked');
    expect(useQuestStore.getState().chestOpened).toBe(true);
  });

  it('loads a specific non-pollination quest with its decoration metadata via loadQuest', () => {
    useQuestStore.getState().loadQuest(
      {
        id: 'qst-loops',
        schoolId: 'school-alpha',
        topicId: 'top-loops',
        branchId: 'br-cs',
        version: 1,
        title: 'Iteration & Loops',
        locale: 'en',
        keysRequired: 1,
        decorationId: 'dec-ribbon-knot',
        themeTags: ['island'],
        primaryTheme: 'island',
        concepts: [
          {
            id: 'c-loop-1',
            title: 'Termination Condition',
            summary: 'A loop repeats until its stopping condition is false.',
            sourceQuote: 'Every loop relies on a clear termination condition.',
            order: 0,
          },
        ],
        questions: [
          {
            id: 'qn-loop-1',
            conceptId: 'c-loop-1',
            prompt: 'What prevents a loop from running forever?',
            options: [
              { id: 'opt-a', label: 'A clear termination condition' },
              { id: 'opt-b', label: 'Extra print statements', misconception: 'Logging does not stop a loop.' },
              { id: 'opt-c', label: 'Renaming the variable', misconception: 'Names do not change control flow.' },
              { id: 'opt-d', label: 'Larger font sizes', misconception: 'Styling has no effect on execution.' },
            ],
            correctOptionId: 'opt-a',
            explanation: 'A loop ends when its termination condition becomes false.',
            difficulty: 2,
            sourceQuote: 'Every loop relies on a clear termination condition.',
          },
        ],
      },
      {
        id: 'dec-ribbon-knot',
        schoolId: 'school-alpha',
        name: 'Loop Ribbon Knot',
        branchId: 'br-cs',
        topicId: 'top-loops',
        descriptor: 'Earned by mastering loops.',
        rarity: 'notable',
        proceduralSpec: { branchMotif: 'computer-science', topicKeyword: 'loops', seed: 42 },
      },
    );
    const state = useQuestStore.getState();
    expect(state.question.topicTitle).toBe('Iteration & Loops');
    expect(state.question.prompt).toBe('What prevents a loop from running forever?');
    expect(state.question.options.find((o) => o.isCorrect)?.id).toBe('opt-a');
    expect(state.activeDecorationName).toBe('Loop Ribbon Knot');
    expect(state.activeDecorationMotif).toBe('computer-science');
  });

  it('keeps 3D key labels self-hosted without @react-three/drei Text CDN font fetches', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/3d/components/InteractiveKeys.tsx'),
      'utf8',
    );
    expect(src).not.toContain('@react-three/drei');
    expect(src).toContain('CanvasTexture');
  });

  it('provides a multi-branch built-in offline library and records offline quest awards', async () => {
    const { buildBuiltinOfflineLibrary } = await import('../data/offlineLibrary');
    const { useAuthStore } = await import('../state/authStore');

    const lib = buildBuiltinOfflineLibrary();
    expect(lib.branches.length).toBeGreaterThanOrEqual(3);
    expect(lib.quests.length).toBeGreaterThanOrEqual(3);
    expect(lib.quests.every((q) => q.questions.length >= 3)).toBe(true);

    useAuthStore.setState({ screen: 'LoggedOut', user: null, offlineMode: false });
    useAuthStore.getState().enterOfflineMode('Maya', true);

    const afterEnter = useAuthStore.getState();
    expect(afterEnter.screen).toBe('StudentHome');
    expect(afterEnter.offlineMode).toBe(true);
    expect(afterEnter.quests.length).toBeGreaterThanOrEqual(3);

    const sampleQuest = afterEnter.quests[0];
    await useAuthStore.getState().recordQuestCompletion({
      questId: sampleQuest.id,
      decorationId: sampleQuest.decorationId,
      topicId: sampleQuest.topicId,
      answeredQuestionIds: sampleQuest.questions.map((q) => q.id),
    });

    expect(useAuthStore.getState().awards).toHaveLength(1);
    expect(useAuthStore.getState().progress).toHaveLength(1);

    await useAuthStore.getState().logout();
    expect(useAuthStore.getState().offlineMode).toBe(false);
    expect(useAuthStore.getState().awards).toHaveLength(0);
  });
});
