/**
 * Deterministic local lesson seed for M0.
 * Grounds the prompt and explanation verbatim in the pasted text so learners
 * can test any educational passage offline with zero API keys.
 */

export interface AnswerOption {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly isCorrect: boolean;
  readonly misconception?: string;
}

export interface M0Question {
  readonly id: string;
  readonly topicTitle: string;
  readonly conceptTitle: string;
  readonly prompt: string;
  readonly sourceQuote: string;
  readonly explanation: string;
  readonly options: ReadonlyArray<AnswerOption>;
}

export const SAMPLE_PASSAGE =
  'Insect pollination begins when a honeybee lands on a flower to sip nectar. As the bee feeds, sticky pollen grains cling to branched hairs on its legs and thorax. When the bee visits a second flower of the same species, those pollen grains brush onto the sticky stigma, fertilising the plant so it can produce seeds and fruit.';

export const MIN_INPUT_LENGTH = 24;
export const MAX_INPUT_LENGTH = 4000;

/**
 * Simple content-safety check for pasted text (prevents blank/control payloads).
 */
export function validateSourceText(raw: string): {
  readonly ok: boolean;
  readonly error?: string;
  readonly cleaned: string;
} {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < MIN_INPUT_LENGTH) {
    return {
      ok: false,
      error: `Enter at least ${MIN_INPUT_LENGTH} characters of educational text.`,
      cleaned,
    };
  }
  if (cleaned.length > MAX_INPUT_LENGTH) {
    return {
      ok: false,
      error: `Keep passages under ${MAX_INPUT_LENGTH.toLocaleString()} characters for this session.`,
      cleaned,
    };
  }
  return { ok: true, cleaned };
}

export type BranchIconName = 'leaf' | 'code' | 'flask' | 'atom' | 'book' | 'compass';

export interface DetectedBranch {
  readonly name: string;
  readonly slug: string;
  readonly icon: BranchIconName;
}

const BRANCH_RULES: ReadonlyArray<{
  readonly name: string;
  readonly slug: string;
  readonly icon: BranchIconName;
  readonly pattern: RegExp;
}> = [
  {
    name: 'Botany',
    slug: 'botany',
    icon: 'leaf',
    pattern:
      /\b(plant|plants|flower|flowers|pollen|pollinat\w*|bee|stigma|nectar|chlorophyll|chloroplast\w*|photosynthesis|leaf|leaves|root|roots|seed|seeds|stem|botany|xylem|phloem|petal|fruit)\b/gi,
  },
  {
    name: 'Biology',
    slug: 'biology',
    icon: 'leaf',
    pattern:
      /\b(cell|cells|dna|rna|gene|genes|protein|mitochondria|atp|enzyme|organ|organelle|bacteria|virus|ecosystem|respiration|evolution|neuron|blood|heart|biology)\b/gi,
  },
  {
    name: 'Computer Science',
    slug: 'computer-science',
    icon: 'code',
    pattern:
      /\b(algorithm|loop|loops|iteration|variable|function|array|binary|code|coding|program|programming|compiler|database|network|packet|cpu|memory|recursion|stack|queue|software|javascript|python|sql|encryption)\b/gi,
  },
  {
    name: 'Chemistry',
    slug: 'chemistry',
    icon: 'flask',
    pattern:
      /\b(atom|atoms|molecule|molecules|element|compound|acid|base|ph|reaction|oxidation|reduction|electron|proton|neutron|periodic|bond|covalent|ionic|solution|catalyst|molar|carbon|oxygen|hydrogen|chemistry)\b/gi,
  },
  {
    name: 'Physics',
    slug: 'physics',
    icon: 'atom',
    pattern:
      /\b(force|velocity|acceleration|gravity|momentum|energy|kinetic|potential|wave|waves|frequency|voltage|current|resistance|ohm|magnetic|electric|circuit|photon|quantum|relativity|optics|refraction|friction|physics)\b/gi,
  },
  {
    name: 'Mathematics',
    slug: 'mathematics',
    icon: 'compass',
    pattern:
      /\b(equation|algebra|geometry|calculus|derivative|integral|matrix|vector|theorem|triangle|circle|angle|probability|statistics|fraction|polynomial|logarithm|prime|quadratic|proof|mathematics|math)\b/gi,
  },
  {
    name: 'History',
    slug: 'history',
    icon: 'book',
    pattern:
      /\b(empire|dynasty|revolution|treaty|war|battle|century|ancient|medieval|colonial|monarch|parliament|civilization|renaissance|independence|constitution|king|queen|emperor|history)\b/gi,
  },
  {
    name: 'Geography',
    slug: 'geography',
    icon: 'compass',
    pattern:
      /\b(continent|ocean|mountain|river|valley|plateau|glacier|volcano|earthquake|tectonic|latitude|longitude|climate|monsoon|desert|equator|erosion|geography)\b/gi,
  },
];

/**
 * Identifies the single best-matching academic branch for a passage.
 * Returns a specific branch (never "All").
 */
export function detectBranchFromText(rawText: string): DetectedBranch {
  const text = rawText.replace(/\s+/g, ' ').trim();
  let best: { name: string; slug: string; icon: BranchIconName; score: number } | null = null;
  for (const rule of BRANCH_RULES) {
    const matches = text.match(rule.pattern);
    const score = matches ? matches.length : 0;
    if (score > 0 && (!best || score > best.score)) {
      best = { name: rule.name, slug: rule.slug, icon: rule.icon, score };
    }
  }
  if (best) {
    return { name: best.name, slug: best.slug, icon: best.icon };
  }
  return { name: 'General Studies', slug: 'general-studies', icon: 'book' };
}

const STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'along', 'always', 'among', 'around', 'because',
  'before', 'being', 'below', 'between', 'could', 'during', 'every', 'first', 'found',
  'from', 'given', 'great', 'having', 'helps', 'inside', 'known', 'makes', 'often',
  'other', 'outside', 'since', 'small', 'still', 'takes', 'their', 'there', 'these',
  'thing', 'those', 'through', 'under', 'until', 'using', 'where', 'which', 'while',
  'within', 'without', 'would', 'begins', 'turns', 'keeps', 'moves', 'shows', 'forms',
]);

function extractContentTerms(sentence: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of sentence.split(/[^a-zA-Z0-9-]+/)) {
    const clean = raw.trim();
    const lower = clean.toLowerCase();
    if (clean.length < 4 || STOP_WORDS.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    out.push(lower);
  }
  return out;
}

function titleCaseWord(word: string): string {
  return word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : 'Concept';
}

function splitIntoStudyFacts(text: string): string[] {
  const rawSentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 20);

  const facts: string[] = [];
  for (const sentence of rawSentences) {
    if (sentence.length > 140 && sentence.includes(';')) {
      const parts = sentence
        .split(/\s*;\s*/)
        .map((p) => p.trim())
        .filter((p) => p.length >= 20);
      if (parts.length > 1) {
        facts.push(...parts);
        continue;
      }
    }
    facts.push(sentence);
  }
  if (facts.length === 0 && text.trim().length > 0) {
    facts.push(text.trim());
  }
  return facts.slice(0, 16);
}

function buildRotatedOptions(
  slotIndex: number,
  correct: { label: string; detail: string },
  distractors: ReadonlyArray<{ label: string; detail: string; misconception: string }>,
): AnswerOption[] {
  const ids = ['opt-a', 'opt-b', 'opt-c', 'opt-d'] as const;
  const correctPos = slotIndex % 4;
  const options: AnswerOption[] = new Array(4);
  let dIdx = 0;
  for (let i = 0; i < 4; i += 1) {
    if (i === correctPos) {
      options[i] = {
        id: ids[i],
        label: correct.label.slice(0, 60),
        detail: correct.detail.slice(0, 180),
        isCorrect: true,
      };
    } else {
      const d = distractors[dIdx % distractors.length];
      dIdx += 1;
      options[i] = {
        id: ids[i],
        label: d.label.slice(0, 60),
        detail: d.detail.slice(0, 180),
        isCorrect: false,
        misconception: d.misconception.slice(0, 200),
      };
    }
  }
  return options;
}

function buildFactQuestion(
  fact: string,
  index: number,
  topicTitle: string,
  allTermsPool: string[],
): M0Question {
  const terms = extractContentTerms(fact);
  const keyTerm = terms[Math.min(index % Math.max(1, terms.length), terms.length - 1)] ?? 'concept';
  const partnerTerm =
    terms.find((t) => t !== keyTerm) ??
    allTermsPool.find((t) => t !== keyTerm) ??
    'process';

  const distractorsFromOtherTerms = allTermsPool.filter(
    (t) => t !== keyTerm && t !== partnerTerm && !terms.includes(t),
  );
  const quote = fact.slice(0, 180);

  // Build a clear fill-in/concept check grounded strictly in the sentence.
  const escaped = keyTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blanked = quote.replace(new RegExp(`\\b${escaped}\\b`, 'i'), '_____');
  const hasBlank = blanked !== quote && blanked.includes('_____');

  const prompt = hasBlank
    ? `Complete this key fact: “${blanked}”`
    : `Which idea matches this fact from your notes about ${keyTerm}?`;

  const fallbackDistractors = [
    {
      label: distractorsFromOtherTerms[0] ? titleCaseWord(distractorsFromOtherTerms[0]) : 'Unrelated factor',
      detail: 'Does not belong in this specific step.',
      misconception: `Look closely at the quote — it specifically refers to ${keyTerm}.`,
    },
    {
      label: distractorsFromOtherTerms[1] ? titleCaseWord(distractorsFromOtherTerms[1]) : 'Reversed outcome',
      detail: 'Swaps the result ahead of its cause.',
      misconception: `Check the order described in the source sentence for ${keyTerm}.`,
    },
    {
      label: distractorsFromOtherTerms[2] ? titleCaseWord(distractorsFromOtherTerms[2]) : 'No connection',
      detail: 'Assumes the steps do not interact.',
      misconception: `The study text directly connects ${keyTerm} with ${partnerTerm}.`,
    },
  ];

  const correct = hasBlank
    ? {
        label: titleCaseWord(keyTerm),
        detail: `Fits directly into the quote about ${partnerTerm}.`,
      }
    : {
        label: `Links ${keyTerm} & ${partnerTerm}`,
        detail: 'Matches the exact relationship stated in the sentence.',
      };

  const options = buildRotatedOptions(
    index,
    correct,
    hasBlank
      ? fallbackDistractors
      : [
          {
            label: 'Ignores the stated claim',
            detail: 'Treats this detail as unrelated to the process.',
            misconception: `Re-read the quote to see how ${keyTerm} fits in.`,
          },
          {
            label: 'Reverses cause and effect',
            detail: 'Places the final outcome before its triggering step.',
            misconception: 'The note states the mechanism before its outcome.',
          },
          {
            label: 'Assumes no interaction',
            detail: 'Suggests the parts operate in complete isolation.',
            misconception: `Key terms like ${keyTerm} and ${partnerTerm} work together here.`,
          },
        ],
  );

  return {
    id: `q-m0-fact-${index + 1}`,
    topicTitle,
    conceptTitle: `${titleCaseWord(keyTerm)} Focus`,
    prompt: prompt.slice(0, 260),
    sourceQuote: quote,
    explanation: `In your notes: “${quote}”`,
    options,
  };
}

/**
 * Deterministically builds as many distinct, verbatim-grounded questions as
 * the pasted study text supports (up to 16).
 */
export function buildM0Questions(rawText: string): M0Question[] {
  const text = rawText.replace(/\s+/g, ' ').trim();
  const facts = splitIntoStudyFacts(text);
  const branch = detectBranchFromText(text);
  const isPollination = /pollen|pollinat|bee|flower|stigma|nectar/i.test(text);
  const allTermsPool = extractContentTerms(text);

  if (isPollination) {
    const questions: M0Question[] = [];
    const pollenQuote =
      facts.find((s) => /pollen|stigma|hair/i.test(s)) ??
      facts[0] ??
      SAMPLE_PASSAGE;
    questions.push({
      id: 'q-m0-pollination-1',
      topicTitle: 'Insect Pollination',
      conceptTitle: 'Pollen Transfer',
      prompt: 'What enables pollen to move from one flower to the next?',
      sourceQuote: pollenQuote.slice(0, 180),
      explanation:
        'Sticky pollen clings to branched hairs on the bee and brushes onto the next flower’s stigma.',
      options: [
        {
          id: 'opt-a',
          label: 'Branched hairs on the bee',
          detail: 'Pollen clings during feeding and transfers at the next bloom.',
          isCorrect: true,
        },
        {
          id: 'opt-b',
          label: 'Dissolved inside nectar',
          detail: 'Sugary fluid alone distributes pollen between species.',
          isCorrect: false,
          misconception: 'Nectar attracts pollinators; grains ride externally on hairs.',
        },
        {
          id: 'opt-c',
          label: 'Direct root sharing',
          detail: 'Adjacent plants push pollen upward through soil networks.',
          isCorrect: false,
          misconception: 'Roots absorb water and minerals rather than moving pollen.',
        },
        {
          id: 'opt-d',
          label: 'Seed casing bursts',
          detail: 'Seeds scatter pollen before fertilisation takes place.',
          isCorrect: false,
          misconception: 'Seeds form only after pollen fertilises the flower.',
        },
      ],
    });

    const nectarFact = facts.find((s) => /nectar|lands|begins/i.test(s));
    if (nectarFact && nectarFact !== pollenQuote) {
      questions.push({
        id: 'q-m0-pollination-2',
        topicTitle: 'Insect Pollination',
        conceptTitle: 'Attracting Pollinators',
        prompt: 'Why does a honeybee first land on a flower?',
        sourceQuote: nectarFact.slice(0, 180),
        explanation: 'Honeybees visit flowers to sip nectar, starting the pollination process.',
        options: buildRotatedOptions(
          1,
          {
            label: 'To sip nectar',
            detail: 'Nectar draws the bee in so pollen can stick to its hairs.',
          },
          [
            {
              label: 'To collect seeds',
              detail: 'Gathers ripe seeds from the stem.',
              misconception: 'Seeds only form after pollination fertilises the flower.',
            },
            {
              label: 'To dig into roots',
              detail: 'Reaches underground water tubes.',
              misconception: 'Bees feed above ground on flower nectar.',
            },
            {
              label: 'To drop dry leaves',
              detail: 'Sheds petals onto the soil.',
              misconception: 'Bees visit blooms for food, not to prune leaves.',
            },
          ],
        ),
      });
    }

    const fertFact = facts.find((s) => /stigma|fertilis|seed|fruit/i.test(s));
    if (fertFact && !questions.some((q) => q.sourceQuote === fertFact.slice(0, 180))) {
      questions.push({
        id: 'q-m0-pollination-3',
        topicTitle: 'Insect Pollination',
        conceptTitle: 'Fertilisation & Seeds',
        prompt: 'What happens after pollen brushes onto the sticky stigma?',
        sourceQuote: fertFact.slice(0, 180),
        explanation: 'Pollen fertilises the plant so it can produce seeds and fruit.',
        options: buildRotatedOptions(
          2,
          {
            label: 'Seeds and fruit form',
            detail: 'Fertilisation allows the plant to reproduce.',
          },
          [
            {
              label: 'Pollen turns to nectar',
              detail: 'Grains melt back into sugary juice.',
              misconception: 'Pollen fertilises the plant rather than becoming nectar.',
            },
            {
              label: 'Roots stop absorbing',
              detail: 'Water uptake ends permanently.',
              misconception: 'Roots keep supplying water while fruit develops.',
            },
            {
              label: 'The bee leaves forever',
              detail: 'Insects never visit flowers again.',
              misconception: 'Bees continue visiting blooms of the same species.',
            },
          ],
        ),
      });
    }

    // Add grounded questions for any additional sentences beyond the core 3.
    const usedQuotes = new Set(questions.map((q) => q.sourceQuote));
    facts.forEach((fact, idx) => {
      const qSlice = fact.slice(0, 180);
      if (usedQuotes.has(qSlice)) return;
      usedQuotes.add(qSlice);
      questions.push(
        buildFactQuestion(fact, questions.length + idx, 'Insect Pollination', allTermsPool),
      );
    });

    return questions.slice(0, 16);
  }

  // Generic multi-question grounded extraction for any custom topic.
  const topicKeyword = allTermsPool[0] ? titleCaseWord(allTermsPool[0]) : branch.name;
  const topicTitle = `${topicKeyword} Study`;
  return facts.map((fact, idx) => buildFactQuestion(fact, idx, topicTitle, allTermsPool));
}

/**
 * Deterministically build the primary M0 padlock question from pasted text.
 * Uses a real verbatim quote from the input.
 */
export function buildM0Question(rawText: string): M0Question {
  return buildM0Questions(rawText)[0];
}
