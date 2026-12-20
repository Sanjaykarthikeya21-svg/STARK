import {
  SAMPLE_PASSAGE,
  buildM0Questions,
  detectBranchFromText,
} from './m0Lesson';
import type {
  Award,
  Branch,
  Decoration,
  Quest,
  QuestProgress,
  School,
} from '../schemas/domain';

export interface PendingCompletion {
  readonly userId: string;
  readonly questId: string;
  readonly decorationId: string | null;
  readonly topicId: string | null;
  readonly answeredQuestionIds: string[];
  readonly queuedAt: string;
}

export interface OfflineWorkspaceSnapshot {
  readonly branches: Branch[];
  readonly quests: Quest[];
  readonly decorations: Decoration[];
  readonly progress: QuestProgress[];
  readonly awards: Award[];
  readonly pendingCompletions: PendingCompletion[];
}

const OFFLINE_STORAGE_KEY = 'stark2k89.offline.workspace.v1';
const OFFLINE_SCHOOL_ID = 'school-offline';

export const OFFLINE_SCHOOL: School = {
  id: OFFLINE_SCHOOL_ID,
  name: 'Offline Study Library',
  region: 'local-device',
  complianceProfile: 'GENERIC-CHILD',
  settings: {
    aiEnabled: false,
    uploadsEnabled: true,
    analyticsOptIn: false,
    monthlyAiBudgetUsd: 0,
    retentionDaysInactive: 365,
  },
};

const BUILTIN_PASSAGES: ReadonlyArray<{
  readonly idSuffix: string;
  readonly title: string;
  readonly decoName: string;
  readonly passage: string;
}> = [
  {
    idSuffix: 'pollination',
    title: 'Insect Pollination',
    decoName: 'Botany Blossom Crest',
    passage: SAMPLE_PASSAGE,
  },
  {
    idSuffix: 'loops',
    title: 'Iteration & Loops',
    decoName: 'Looping Ribbon Knot',
    passage:
      'An algorithm uses a loop to repeat a block of instructions until a termination condition becomes false. Each cycle updates a counter variable so execution progresses toward the stopping rule. Without a valid termination condition, the program runs an infinite loop and exhausts memory.',
  },
  {
    idSuffix: 'forces',
    title: 'Forces & Motion',
    decoName: 'Orbital Pendulum Core',
    passage:
      'Gravity pulls objects toward Earth and produces downward acceleration regardless of horizontal motion. Net force equals mass multiplied by acceleration, changing velocity over time. Friction opposes sliding motion between surfaces and converts kinetic energy into thermal energy.',
  },
];

export function buildBuiltinOfflineLibrary(): {
  branches: Branch[];
  quests: Quest[];
  decorations: Decoration[];
} {
  const branches: Branch[] = [];
  const quests: Quest[] = [];
  const decorations: Decoration[] = [];

  BUILTIN_PASSAGES.forEach((item, index) => {
    const detected = detectBranchFromText(item.passage);
    let branch = branches.find((b) => b.slug === detected.slug);
    if (!branch) {
      branch = {
        id: `br-offline-${detected.slug}`,
        schoolId: OFFLINE_SCHOOL_ID,
        name: detected.name,
        slug: detected.slug,
        icon: detected.icon,
        order: branches.length,
      };
      branches.push(branch);
    }

    const built = buildM0Questions(item.passage);
    const topicId = `top-local-${item.idSuffix}`;
    const questId = `qst-local-${item.idSuffix}`;
    const decorationId = `dec-local-${item.idSuffix}`;

    const concepts = built.map((qItem, qIdx) => ({
      id: `c-local-${item.idSuffix}-${qIdx}`,
      title: qItem.conceptTitle,
      summary: qItem.explanation,
      sourceQuote: qItem.sourceQuote,
      order: qIdx,
    }));

    const questions = built.map((qItem, qIdx) => {
      const correct = qItem.options.find((o) => o.isCorrect) ?? qItem.options[0];
      return {
        id: `qn-local-${item.idSuffix}-${qIdx}`,
        conceptId: concepts[qIdx].id,
        prompt: qItem.prompt,
        options: qItem.options.map((o) => ({
          id: o.id,
          label: o.label,
          detail: o.detail,
          misconception: o.misconception,
        })),
        correctOptionId: correct.id,
        explanation: qItem.explanation,
        difficulty: Math.min(5, Math.max(1, 1 + index)),
        sourceQuote: qItem.sourceQuote,
      };
    });

    decorations.push({
      id: decorationId,
      schoolId: OFFLINE_SCHOOL_ID,
      name: item.decoName,
      branchId: branch.id,
      topicId,
      descriptor: `Earned offline by completing ${item.title}.`,
      rarity: 'notable',
      proceduralSpec: {
        branchMotif: branch.slug,
        topicKeyword: item.idSuffix,
        seed: 2089 + index * 101,
      },
    });

    quests.push({
      id: questId,
      schoolId: OFFLINE_SCHOOL_ID,
      topicId,
      branchId: branch.id,
      version: 1,
      title: item.title,
      locale: 'en',
      concepts,
      questions,
      themeTags: ['island'],
      primaryTheme: 'island',
      keysRequired: questions.length,
      decorationId,
    });
  });

  return { branches, quests, decorations };
}

export function loadOfflineWorkspace(allowStorage: boolean): OfflineWorkspaceSnapshot | null {
  if (!allowStorage || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineWorkspaceSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      branches: Array.isArray(parsed.branches) ? parsed.branches : [],
      quests: Array.isArray(parsed.quests) ? parsed.quests : [],
      decorations: Array.isArray(parsed.decorations) ? parsed.decorations : [],
      progress: Array.isArray(parsed.progress) ? parsed.progress : [],
      awards: Array.isArray(parsed.awards) ? parsed.awards : [],
      pendingCompletions: Array.isArray(parsed.pendingCompletions)
        ? parsed.pendingCompletions
        : [],
    };
  } catch {
    return null;
  }
}

export function saveOfflineWorkspace(
  snapshot: OfflineWorkspaceSnapshot,
  allowStorage: boolean,
): void {
  if (!allowStorage || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearOfflineWorkspace(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(OFFLINE_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
