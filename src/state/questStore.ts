import { create } from 'zustand';
import {
  SAMPLE_PASSAGE,
  buildM0Questions,
  detectBranchFromText,
  validateSourceText,
  type M0Question,
} from '../data/m0Lesson';
import type { QualityTier } from '../3d/utils/gpuDetect';
import type { Decoration, Quest } from '../schemas/domain';

export type M0Phase =
  | 'landing'
  | 'transitioning'
  | 'quest'
  | 'unlocking'
  | 'unlocked';

export type AnswerFeedback = 'idle' | 'incorrect' | 'correct';

export interface TelemetrySnapshot {
  readonly fps: number;
  readonly frameMs: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly textures: number;
  readonly geometries: number;
  readonly pixelRatio: number;
  readonly isSoftwareGl: boolean;
  readonly rendererName: string;
}

export interface PaletteAuditSnapshot {
  readonly sampledPixels: number;
  readonly flaggedPixels: number;
  readonly maxDistance: number;
  readonly tolerance: number;
  readonly lastCheckedMs: number;
  readonly flaggedPoints: ReadonlyArray<{ readonly x: number; readonly y: number }>;
}

interface QuestState {
  phase: M0Phase;
  sourceText: string;
  inputError: string | null;
  questions: M0Question[];
  currentQuestionIndex: number;
  question: M0Question;
  activeQuestId: string | null;
  activeTopicId: string | null;
  activeDecorationId: string | null;
  activeDecorationName: string;
  activeDecorationMotif: string;
  keysEarned: number;
  answeredCorrectly: string[];
  chestOpened: boolean;
  focusedOptionIndex: number;
  selectedOptionId: string | null;
  shakeTrigger: number;
  feedback: AnswerFeedback;
  feedbackMessage: string;
  attempts: number;
  liveAnnouncement: string;

  // Accessibility & rendering controls
  reducedMotion: boolean;
  highContrast: boolean;
  qualityTier: QualityTier;
  paletteAuditEnabled: boolean;
  hudExpanded: boolean;

  // Telemetry & palette audit
  telemetry: TelemetrySnapshot;
  audit: PaletteAuditSnapshot;

  // Actions
  setSourceText: (text: string) => void;
  submitPassage: () => boolean;
  loadSamplePassage: () => void;
  loadQuest: (quest: Quest, decoration?: Decoration | null) => void;
  completeTransition: () => void;
  setFocusedOptionIndex: (index: number) => void;
  moveFocus: (delta: number) => void;
  selectOption: (optionId: string) => void;
  completeUnlock: () => void;
  resetToLanding: () => void;
  replayLock: () => void;

  setReducedMotion: (value: boolean) => void;
  setHighContrast: (value: boolean) => void;
  setQualityTier: (tier: QualityTier) => void;
  setPaletteAuditEnabled: (value: boolean) => void;
  setHudExpanded: (value: boolean) => void;

  updateTelemetry: (snapshot: TelemetrySnapshot) => void;
  updateAudit: (snapshot: PaletteAuditSnapshot) => void;
  announce: (message: string) => void;
}

function getInitialReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const initialQuestions = buildM0Questions(SAMPLE_PASSAGE);

export const useQuestStore = create<QuestState>((set, get) => ({
  phase: 'landing',
  sourceText: SAMPLE_PASSAGE,
  inputError: null,
  questions: initialQuestions,
  currentQuestionIndex: 0,
  question: initialQuestions[0],
  activeQuestId: null,
  activeTopicId: null,
  activeDecorationId: null,
  activeDecorationName: 'Botany Blossom Crest',
  activeDecorationMotif: 'botany',
  keysEarned: 0,
  answeredCorrectly: [],
  chestOpened: false,
  focusedOptionIndex: 0,
  selectedOptionId: null,
  shakeTrigger: 0,
  feedback: 'idle',
  feedbackMessage: '',
  attempts: 0,
  liveAnnouncement: 'STARK 2K89 ready. Paste educational text or launch the sample quest.',

  reducedMotion: getInitialReducedMotion(),
  highContrast: false,
  qualityTier: 'balanced',
  paletteAuditEnabled: false,
  hudExpanded: true,

  telemetry: {
    fps: 0,
    frameMs: 0,
    drawCalls: 0,
    triangles: 0,
    textures: 0,
    geometries: 0,
    pixelRatio: 1,
    isSoftwareGl: false,
    rendererName: 'Initializing WebGL2',
  },
  audit: {
    sampledPixels: 0,
    flaggedPixels: 0,
    maxDistance: 0,
    tolerance: 0.045,
    lastCheckedMs: 0,
    flaggedPoints: [],
  },

  setSourceText: (text) => {
    set({ sourceText: text, inputError: null });
  },

  loadSamplePassage: () => {
    set({
      sourceText: SAMPLE_PASSAGE,
      inputError: null,
      liveAnnouncement: 'Loaded sample passage on insect pollination.',
    });
  },

  submitPassage: () => {
    const { sourceText, reducedMotion } = get();
    const validation = validateSourceText(sourceText);
    if (!validation.ok) {
      set({
        inputError: validation.error ?? 'Invalid passage.',
        liveAnnouncement: validation.error ?? 'Invalid passage.',
      });
      return false;
    }

    const built = buildM0Questions(validation.cleaned);
    const detected = detectBranchFromText(validation.cleaned);
    const first = built[0];
    set({
      inputError: null,
      questions: built,
      currentQuestionIndex: 0,
      question: first,
      activeQuestId: null,
      activeTopicId: null,
      activeDecorationId: null,
      activeDecorationName: `${detected.name} Emblem`,
      activeDecorationMotif: detected.slug,
      keysEarned: 0,
      answeredCorrectly: [],
      chestOpened: false,
      focusedOptionIndex: 0,
      selectedOptionId: null,
      feedback: 'idle',
      feedbackMessage: '',
      attempts: 0,
      phase: reducedMotion ? 'quest' : 'transitioning',
      liveAnnouncement: reducedMotion
        ? `Quest ready for ${first.topicTitle}: ${built.length} locks to open. Use keys 1 to 4 or arrow keys to choose an answer.`
        : `Generating ${built.length}-lock quest for ${first.topicTitle}.`,
    });
    return true;
  },

  loadQuest: (quest, decoration) => {
    if (!quest.questions.length) return;
    const mappedQuestions: M0Question[] = quest.questions.map((item) => {
      const concept = quest.concepts.find((c) => c.id === item.conceptId) ?? quest.concepts[0];
      return {
        id: item.id,
        topicTitle: quest.title,
        conceptTitle: concept?.title ?? quest.title,
        prompt: item.prompt,
        sourceQuote: item.sourceQuote,
        explanation: item.explanation,
        options: item.options.map((opt) => ({
          id: opt.id,
          label: opt.label,
          detail: opt.detail ?? opt.label,
          isCorrect: opt.id === item.correctOptionId,
          misconception: opt.misconception,
        })),
      };
    });
    const first = mappedQuestions[0];
    const { reducedMotion } = get();
    set({
      inputError: null,
      questions: mappedQuestions,
      currentQuestionIndex: 0,
      question: first,
      activeQuestId: quest.id,
      activeTopicId: quest.topicId,
      activeDecorationId: decoration?.id ?? quest.decorationId,
      activeDecorationName: decoration?.name ?? `${quest.title} Trophy`,
      activeDecorationMotif: decoration?.proceduralSpec.branchMotif ?? quest.branchId,
      keysEarned: 0,
      answeredCorrectly: [],
      chestOpened: false,
      focusedOptionIndex: 0,
      selectedOptionId: null,
      feedback: 'idle',
      feedbackMessage: '',
      attempts: 0,
      phase: reducedMotion ? 'quest' : 'transitioning',
      liveAnnouncement: reducedMotion
        ? `Quest ready for ${first.topicTitle}: ${mappedQuestions.length} locks. Use keys 1 to 4 or arrow keys to choose an answer.`
        : `Entering quest for ${first.topicTitle}.`,
    });
  },

  completeTransition: () => {
    const { phase, question, questions } = get();
    if (phase !== 'transitioning') return;
    set({
      phase: 'quest',
      liveAnnouncement: `Arrived at lock 1 of ${questions.length} for ${question.topicTitle}. Press 1 through 4 or arrow keys to select a key, then Enter to try it.`,
    });
  },

  setFocusedOptionIndex: (index) => {
    const { question } = get();
    const len = question.options.length;
    if (len === 0) return;
    const wrapped = ((index % len) + len) % len;
    const option = question.options[wrapped];
    set({
      focusedOptionIndex: wrapped,
      liveAnnouncement: `Key ${wrapped + 1} of ${len}: ${option.label}`,
    });
  },

  moveFocus: (delta) => {
    const { focusedOptionIndex, setFocusedOptionIndex } = get();
    setFocusedOptionIndex(focusedOptionIndex + delta);
  },

  selectOption: (optionId) => {
    const {
      phase,
      question,
      questions,
      currentQuestionIndex,
      answeredCorrectly,
      attempts,
      reducedMotion,
      activeDecorationName,
    } = get();
    if (phase !== 'quest') return;

    const index = question.options.findIndex((o) => o.id === optionId);
    if (index === -1) return;
    const option = question.options[index];

    if (option.isCorrect) {
      const updatedAnswered = answeredCorrectly.includes(question.id)
        ? answeredCorrectly
        : [...answeredCorrectly, question.id];
      const nextKeysEarned = updatedAnswered.length;
      const isFinalQuestion = currentQuestionIndex + 1 >= questions.length;

      if (reducedMotion) {
        if (isFinalQuestion) {
          set({
            focusedOptionIndex: index,
            selectedOptionId: optionId,
            answeredCorrectly: updatedAnswered,
            keysEarned: nextKeysEarned,
            chestOpened: true,
            feedback: 'correct',
            feedbackMessage: question.explanation,
            attempts: attempts + 1,
            phase: 'unlocked',
            liveAnnouncement: `All ${questions.length} locks unlocked! Chest opened — you earned ${activeDecorationName}.`,
          });
        } else {
          const nextIdx = currentQuestionIndex + 1;
          const nextQ = questions[nextIdx];
          set({
            currentQuestionIndex: nextIdx,
            question: nextQ,
            answeredCorrectly: updatedAnswered,
            keysEarned: nextKeysEarned,
            chestOpened: false,
            focusedOptionIndex: 0,
            selectedOptionId: null,
            feedback: 'correct',
            feedbackMessage: `Key ${nextKeysEarned} earned! ${question.explanation}`,
            attempts: attempts + 1,
            phase: 'quest',
            liveAnnouncement: `Correct! Key ${nextKeysEarned} of ${questions.length} earned. Moving to lock ${nextIdx + 1}: ${nextQ.prompt}`,
          });
        }
        return;
      }

      set({
        focusedOptionIndex: index,
        selectedOptionId: optionId,
        answeredCorrectly: updatedAnswered,
        keysEarned: nextKeysEarned,
        feedback: 'correct',
        feedbackMessage: question.explanation,
        attempts: attempts + 1,
        phase: 'unlocking',
        liveAnnouncement: isFinalQuestion
          ? `Final key correct! Opening the treasure chest to reveal ${activeDecorationName}.`
          : `Correct! Key ${nextKeysEarned} of ${questions.length} earned. ${question.explanation}`,
      });
    } else {
      set({
        focusedOptionIndex: index,
        selectedOptionId: optionId,
        feedback: 'incorrect',
        feedbackMessage:
          option.misconception ?? 'Not quite — try another key.',
        attempts: attempts + 1,
        shakeTrigger: get().shakeTrigger + 1,
        liveAnnouncement: `Incorrect key ${index + 1}: ${
          option.misconception ?? 'Try another key.'
        }`,
      });
    }
  },

  completeUnlock: () => {
    const {
      phase,
      currentQuestionIndex,
      questions,
      answeredCorrectly,
      activeDecorationName,
    } = get();
    if (phase !== 'unlocking') return;

    const nextIdx = currentQuestionIndex + 1;
    if (nextIdx < questions.length) {
      const nextQ = questions[nextIdx];
      set({
        currentQuestionIndex: nextIdx,
        question: nextQ,
        phase: 'quest',
        chestOpened: false,
        focusedOptionIndex: 0,
        selectedOptionId: null,
        feedback: 'idle',
        feedbackMessage: '',
        liveAnnouncement: `Key ${answeredCorrectly.length} of ${questions.length} collected. Now on lock ${nextIdx + 1} of ${questions.length}: ${nextQ.prompt}`,
      });
      return;
    }

    set({
      phase: 'unlocked',
      chestOpened: true,
      liveAnnouncement: `All ${questions.length} locks unlocked! Treasure chest opened — awarded ${activeDecorationName}.`,
    });
  },

  replayLock: () => {
    const { questions } = get();
    const first = questions[0];
    set({
      phase: 'quest',
      currentQuestionIndex: 0,
      question: first,
      keysEarned: 0,
      answeredCorrectly: [],
      chestOpened: false,
      focusedOptionIndex: 0,
      selectedOptionId: null,
      feedback: 'idle',
      feedbackMessage: '',
      attempts: 0,
      liveAnnouncement: `Quest reset to lock 1 of ${questions.length}. Select a key to begin.`,
    });
  },

  resetToLanding: () => {
    set({
      phase: 'landing',
      currentQuestionIndex: 0,
      question: get().questions[0],
      keysEarned: 0,
      answeredCorrectly: [],
      chestOpened: false,
      selectedOptionId: null,
      feedback: 'idle',
      feedbackMessage: '',
      attempts: 0,
      inputError: null,
      liveAnnouncement: 'Returned to the passage input screen.',
    });
  },

  setReducedMotion: (value) => {
    set({
      reducedMotion: value,
      liveAnnouncement: value
        ? 'Reduced motion enabled.'
        : 'Reduced motion disabled.',
    });
  },

  setHighContrast: (value) => {
    set({
      highContrast: value,
      liveAnnouncement: value
        ? 'High contrast mode enabled.'
        : 'High contrast mode disabled.',
    });
  },

  setQualityTier: (tier) => {
    set({
      qualityTier: tier,
      liveAnnouncement: `Graphics quality set to ${tier}.`,
    });
  },

  setPaletteAuditEnabled: (value) => {
    set({
      paletteAuditEnabled: value,
      liveAnnouncement: value
        ? 'Palette audit overlay enabled.'
        : 'Palette audit overlay disabled.',
    });
  },

  setHudExpanded: (value) => set({ hudExpanded: value }),

  updateTelemetry: (snapshot) => set({ telemetry: snapshot }),
  updateAudit: (snapshot) => set({ audit: snapshot }),
  announce: (message) => set({ liveAnnouncement: message }),
}));
