import crypto from 'node:crypto';
import {
  type AuditLogEntry,
  type Award,
  type Branch,
  type ConsentRecord,
  type Decoration,
  type PublicUser,
  type Quest,
  type QuestProgress,
  type School,
  type StudentProfile,
  type StudentRegistrationInput,
  type Topic,
  type UploadRecord,
  type User,
  type UserRole,
  uniqueRollNumberKey,
} from '../src/schemas/domain.ts';
import { hashPasswordScrypt } from './security.ts';
import { generateTotpSecret } from './totp.ts';

/**
 * DEV-ONLY in-memory multi-tenant database mirroring supabase/migrations/.
 * Seeds TWO schools (school-alpha and school-beta) to verify strict cross-school isolation.
 */

export const SCHOOL_ALPHA_ID = 'school-alpha';
export const SCHOOL_BETA_ID = 'school-beta';

export interface DevDatabase {
  schools: Map<string, School>;
  users: Map<string, User>;
  usersByIdentifier: Map<string, string>;
  studentProfiles: Map<string, StudentProfile>;
  consentRecords: Map<string, ConsentRecord>;
  branches: Map<string, Branch>;
  topics: Map<string, Topic>;
  quests: Map<string, Quest>;
  progress: Map<string, QuestProgress>; // key: studentId::questId::version
  decorations: Map<string, Decoration>;
  awards: Map<string, Award>;
  uploads: Map<string, UploadRecord>;
  auditLog: AuditLogEntry[]; // append-only
  schoolInviteCodes: Map<string, string>; // normalized invite code -> schoolId
}

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _pw, mfaSecret: _mfa, ...safe } = user;
  void _pw;
  void _mfa;
  return safe;
}

export function appendAuditLog(
  db: DevDatabase,
  entry: {
    schoolId: string;
    actorId: string | null;
    actorRole: UserRole | null;
    eventType: string;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, string | number | boolean>;
  },
): AuditLogEntry {
  const rec: AuditLogEntry = {
    id: `aud-${crypto.randomUUID().slice(0, 12)}`,
    schoolId: entry.schoolId,
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    eventType: entry.eventType,
    targetType: entry.targetType,
    targetId: entry.targetId,
    metadata: entry.metadata ?? {},
    createdAt: new Date().toISOString(),
  };
  db.auditLog.push(rec);
  return rec;
}

export function createSeededDatabase(): DevDatabase {
  const now = new Date().toISOString();

  const adminPass = process.env.DEMO_ADMIN_PASSWORD || 'AdminQuest!2089';
  const studentPass = process.env.DEMO_STUDENT_PASSWORD || 'LearnQuest!2089';
  const adminTotp =
    process.env.DEMO_ADMIN_TOTP_SECRET || 'JBSWY3DPEHPK3PXP';
  const teacherTotp =
    process.env.DEMO_TEACHER_TOTP_SECRET || generateTotpSecret();

  const db: DevDatabase = {
    schools: new Map(),
    users: new Map(),
    usersByIdentifier: new Map(),
    studentProfiles: new Map(),
    consentRecords: new Map(),
    branches: new Map(),
    topics: new Map(),
    quests: new Map(),
    progress: new Map(),
    decorations: new Map(),
    awards: new Map(),
    uploads: new Map(),
    auditLog: [],
    schoolInviteCodes: new Map([
      [(process.env.DEMO_ALPHA_INVITE_CODE || 'KAVERI-2089').trim().toUpperCase(), SCHOOL_ALPHA_ID],
      [(process.env.DEMO_BETA_INVITE_CODE || 'CEDAR-2089').trim().toUpperCase(), SCHOOL_BETA_ID],
    ]),
  };

  // Two distinct schools for cross-school isolation testing
  db.schools.set(SCHOOL_ALPHA_ID, {
    id: SCHOOL_ALPHA_ID,
    name: 'Kaveri Public School',
    region: 'ap-south-1',
    complianceProfile: 'IN-DPDP',
    settings: {
      aiEnabled: true,
      uploadsEnabled: true,
      analyticsOptIn: false,
      monthlyAiBudgetUsd: 50,
      retentionDaysInactive: 365,
    },
  });

  db.schools.set(SCHOOL_BETA_ID, {
    id: SCHOOL_BETA_ID,
    name: 'Cedar Valley Academy',
    region: 'us-east-1',
    complianceProfile: 'US-COPPA-FERPA',
    settings: {
      aiEnabled: true,
      uploadsEnabled: true,
      analyticsOptIn: false,
      monthlyAiBudgetUsd: 50,
      retentionDaysInactive: 365,
    },
  });

  const addUser = (u: User) => {
    db.users.set(u.id, u);
    db.usersByIdentifier.set(u.identifier.toLowerCase(), u.id);
  };

  // School Alpha Staff: 1 super_admin + 1 teacher (assigned Class 8-A ONLY)
  addUser({
    id: 'usr-admin-1',
    schoolId: SCHOOL_ALPHA_ID,
    role: 'super_admin',
    name: 'Dr. Kavya Rao',
    identifier: 'admin@stark2k89.local',
    passwordHash: hashPasswordScrypt(adminPass),
    assignedClasses: [],
    mfaSecret: adminTotp,
    mfaEnrolled: true,
    mustChangePassword: false,
    active: true,
    createdAt: now,
  });

  addUser({
    id: 'usr-teacher-1',
    schoolId: SCHOOL_ALPHA_ID,
    role: 'teacher',
    name: 'Prof. Vikram Joshi',
    identifier: 'teacher.8a@stark2k89.local',
    passwordHash: hashPasswordScrypt(adminPass),
    assignedClasses: ['8-A'],
    mfaSecret: teacherTotp,
    mfaEnrolled: true,
    mustChangePassword: false,
    active: true,
    createdAt: now,
  });

  // School Beta Super Admin (cross-school isolation check)
  addUser({
    id: 'usr-admin-beta',
    schoolId: SCHOOL_BETA_ID,
    role: 'super_admin',
    name: 'Principal Owen Reed',
    identifier: 'admin@beta-school.local',
    passwordHash: hashPasswordScrypt(adminPass),
    assignedClasses: [],
    mfaSecret: generateTotpSecret(),
    mfaEnrolled: true,
    mustChangePassword: false,
    active: true,
    createdAt: now,
  });

  // School Alpha Students (Aarav & Meera active/consented; Kabir pending first-login password change)
  const alphaStudents = [
    {
      id: 'usr-stu-1',
      name: 'Aarav Patel',
      identifier: 'aarav.patel',
      className: '8',
      section: 'A',
      rollNumber: '101',
      avatarSeed: 'botany-bee-101',
      consentStatus: 'granted' as const,
      active: true,
      mustChangePassword: false,
      acceptedPolicyVersion: '2026.1-REVIEW-DRAFT',
    },
    {
      id: 'usr-stu-2',
      name: 'Meera Nair',
      identifier: 'meera.nair',
      className: '8',
      section: 'A',
      rollNumber: '102',
      avatarSeed: 'cs-ribbon-102',
      consentStatus: 'granted' as const,
      active: true,
      mustChangePassword: false,
      acceptedPolicyVersion: '2026.1-REVIEW-DRAFT',
    },
    {
      id: 'usr-stu-3',
      name: 'Kabir Sen',
      identifier: 'kabir.sen',
      className: '8',
      section: 'B',
      rollNumber: '101',
      avatarSeed: 'sand-compass-101b',
      consentStatus: 'granted' as const,
      active: true,
      mustChangePassword: true,
      acceptedPolicyVersion: undefined,
    },
  ];

  for (const s of alphaStudents) {
    addUser({
      id: s.id,
      schoolId: SCHOOL_ALPHA_ID,
      role: 'student',
      name: s.name,
      identifier: s.identifier,
      passwordHash: hashPasswordScrypt(studentPass),
      assignedClasses: [],
      mfaEnrolled: false,
      mustChangePassword: s.mustChangePassword,
      active: s.active,
      createdAt: now,
    });
    db.studentProfiles.set(s.id, {
      userId: s.id,
      schoolId: SCHOOL_ALPHA_ID,
      name: s.name,
      className: s.className,
      section: s.section,
      rollNumber: s.rollNumber,
      avatarSeed: s.avatarSeed,
      consentStatus: s.consentStatus,
      active: s.active,
      mustChangePassword: s.mustChangePassword,
      acceptedPolicyVersion: s.acceptedPolicyVersion,
    });
    if (s.consentStatus === 'granted') {
      db.consentRecords.set(`cns-${s.id}`, {
        id: `cns-${s.id}`,
        schoolId: SCHOOL_ALPHA_ID,
        studentId: s.id,
        guardianReference: `PAPER-FORM-${s.rollNumber}`,
        policyVersion: '2026.1-REVIEW-DRAFT',
        grantedAt: now,
        recordedBy: 'usr-admin-1',
      });
    }
  }

  // School Beta Student (cross-school isolation check)
  addUser({
    id: 'usr-stu-beta',
    schoolId: SCHOOL_BETA_ID,
    role: 'student',
    name: 'Zoya Khan',
    identifier: 'zoya.khan',
    passwordHash: hashPasswordScrypt(studentPass),
    assignedClasses: [],
    mfaEnrolled: false,
    mustChangePassword: false,
    active: true,
    createdAt: now,
  });
  db.studentProfiles.set('usr-stu-beta', {
    userId: 'usr-stu-beta',
    schoolId: SCHOOL_BETA_ID,
    name: 'Zoya Khan',
    className: '8',
    section: 'A',
    rollNumber: '101',
    avatarSeed: 'beta-101',
    consentStatus: 'granted',
    active: true,
    mustChangePassword: false,
    acceptedPolicyVersion: '2026.1-REVIEW-DRAFT',
  });

  // School Alpha Branches
  const branches: Branch[] = [
    {
      id: 'br-botany',
      schoolId: SCHOOL_ALPHA_ID,
      name: 'Botany',
      slug: 'botany',
      icon: 'leaf',
      order: 0,
    },
    {
      id: 'br-cs',
      schoolId: SCHOOL_ALPHA_ID,
      name: 'Computer Science',
      slug: 'computer-science',
      icon: 'code',
      order: 1,
    },
  ];
  for (const b of branches) db.branches.set(b.id, b);

  // Sample Published Topics & Versioned Quests
  const topics: Topic[] = [
    {
      id: 'top-pollination',
      schoolId: SCHOOL_ALPHA_ID,
      branchId: 'br-botany',
      title: 'Insect Pollination',
      sourceType: 'admin',
      ownerId: 'usr-admin-1',
      visibility: 'class',
      targetClasses: ['ALL'],
      status: 'published',
    },
    {
      id: 'top-loops',
      schoolId: SCHOOL_ALPHA_ID,
      branchId: 'br-cs',
      title: 'Iteration & Loops',
      sourceType: 'admin',
      ownerId: 'usr-admin-1',
      visibility: 'class',
      targetClasses: ['ALL'],
      status: 'published',
    },
  ];
  for (const t of topics) db.topics.set(t.id, t);

  const decorations: Decoration[] = [
    {
      id: 'dec-honeybee',
      schoolId: SCHOOL_ALPHA_ID,
      name: 'Carved Honeybee Ornament',
      branchId: 'br-botany',
      topicId: 'top-pollination',
      descriptor: 'Sand-and-lavender honeybee figurine celebrating insect pollination.',
      rarity: 'notable',
      proceduralSpec: {
        branchMotif: 'botany',
        topicKeyword: 'pollination',
        seed: 2089,
      },
    },
    {
      id: 'dec-ribbon-knot',
      schoolId: SCHOOL_ALPHA_ID,
      name: 'Looping Ribbon Knot',
      branchId: 'br-cs',
      topicId: 'top-loops',
      descriptor: 'Continuous brushed-sand ribbon trinket representing iterative loops.',
      rarity: 'notable',
      proceduralSpec: {
        branchMotif: 'computer-science',
        topicKeyword: 'loops',
        seed: 4096,
      },
    },
  ];
  for (const d of decorations) db.decorations.set(d.id, d);

  const quests: Quest[] = [
    {
      id: 'qst-pollination',
      schoolId: SCHOOL_ALPHA_ID,
      topicId: 'top-pollination',
      branchId: 'br-botany',
      version: 1,
      title: 'Insect Pollination',
      locale: 'en',
      keysRequired: 1,
      decorationId: 'dec-honeybee',
      themeTags: ['island', 'meadow'],
      primaryTheme: 'island',
      concepts: [
        {
          id: 'c-pol-1',
          title: 'Pollen Transfer',
          summary: 'Branched hairs on bees trap sticky pollen and brush it onto the next flower stigma.',
          sourceQuote:
            'As the bee feeds, sticky pollen grains cling to branched hairs on its legs and thorax.',
          order: 0,
        },
      ],
      questions: [
        {
          id: 'qn-pol-1',
          conceptId: 'c-pol-1',
          prompt: 'What enables pollen to move from one flower to the next?',
          options: [
            { id: 'opt-a', label: 'Branched hairs on the bee' },
            {
              id: 'opt-b',
              label: 'Dissolved inside nectar',
              misconception: 'Nectar attracts bees; grains ride externally on hairs.',
            },
            {
              id: 'opt-c',
              label: 'Direct root sharing',
              misconception: 'Roots absorb water and minerals rather than moving pollen.',
            },
            {
              id: 'opt-d',
              label: 'Seed casing bursts',
              misconception: 'Seeds form only after pollen fertilises the flower.',
            },
          ],
          correctOptionId: 'opt-a',
          explanation:
            'Sticky pollen clings to branched hairs on the bee and brushes onto the next flower’s stigma.',
          difficulty: 2,
          sourceQuote:
            'As the bee feeds, sticky pollen grains cling to branched hairs on its legs and thorax.',
        },
      ],
    },
    {
      id: 'qst-loops',
      schoolId: SCHOOL_ALPHA_ID,
      topicId: 'top-loops',
      branchId: 'br-cs',
      version: 1,
      title: 'Iteration & Loops',
      locale: 'en',
      keysRequired: 1,
      decorationId: 'dec-ribbon-knot',
      themeTags: ['island', 'sanctuary'],
      primaryTheme: 'island',
      concepts: [
        {
          id: 'c-loop-1',
          title: 'Termination Condition',
          summary: 'A loop repeats a block until its stopping condition evaluates to false.',
          sourceQuote:
            'Every loop relies on a clear termination condition so execution stops reliably.',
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
            {
              id: 'opt-b',
              label: 'Adding extra print statements',
              misconception: 'Logging outputs text without changing loop flow.',
            },
            {
              id: 'opt-c',
              label: 'Renaming the loop variable',
              misconception: 'Identifiers do not alter how many iterations execute.',
            },
            {
              id: 'opt-d',
              label: 'Using larger font sizes',
              misconception: 'Presentation has no effect on program control flow.',
            },
          ],
          correctOptionId: 'opt-a',
          explanation:
            'A loop ends reliably when its termination condition becomes false.',
          difficulty: 2,
          sourceQuote:
            'Every loop relies on a clear termination condition so execution stops reliably.',
        },
      ],
    },
  ];
  for (const q of quests) db.quests.set(q.id, q);

  db.progress.set('usr-stu-1::qst-pollination::1', {
    studentId: 'usr-stu-1',
    schoolId: SCHOOL_ALPHA_ID,
    questId: 'qst-pollination',
    questVersion: 1,
    keysEarned: 1,
    answeredCorrectly: ['qn-pol-1'],
    attempts: [
      {
        questionId: 'qn-pol-1',
        optionId: 'opt-a',
        correct: true,
        at: now,
      },
    ],
    completedAt: now,
    decorationAwarded: true,
  });

  db.awards.set('awd-stu-1-pol', {
    id: 'awd-stu-1-pol',
    schoolId: SCHOOL_ALPHA_ID,
    studentId: 'usr-stu-1',
    decorationId: 'dec-honeybee',
    topicId: 'top-pollination',
    earnedAt: now,
  });

  db.uploads.set('upl-stu-1-notes', {
    id: 'upl-stu-1-notes',
    schoolId: SCHOOL_ALPHA_ID,
    ownerId: 'usr-stu-1',
    kind: 'pdf',
    objectPath: `${SCHOOL_ALPHA_ID}/${crypto.randomUUID()}.pdf`,
    hash: crypto.createHash('sha256').update('aarav-private-notes').digest('hex'),
    status: 'extracted',
    extractedText: 'Sample private botany revision excerpt.',
    branchId: 'br-botany',
    createdAt: now,
  });

  appendAuditLog(db, {
    schoolId: SCHOOL_ALPHA_ID,
    actorId: null,
    actorRole: null,
    eventType: 'SYSTEM_SEED_DEV',
    metadata: { environment: 'development' },
  });

  return db;
}

export function registerStudentInDb(
  db: DevDatabase,
  schoolId: string,
  input: StudentRegistrationInput,
  actorId: string,
  options?: { mustChangePassword?: boolean },
): { ok: true; user: PublicUser; profile: StudentProfile } | { ok: false; error: string } {
  const normId = input.identifier.trim().toLowerCase();
  if (db.usersByIdentifier.has(normId)) {
    return { ok: false, error: 'That username is already registered.' };
  }

  const candidateKey = uniqueRollNumberKey(
    input.className,
    input.section,
    input.rollNumber,
  );
  for (const profile of db.studentProfiles.values()) {
    if (profile.schoolId !== schoolId) continue;
    const existingKey = uniqueRollNumberKey(
      profile.className,
      profile.section,
      profile.rollNumber,
    );
    if (existingKey === candidateKey) {
      return {
        ok: false,
        error: `Roll number ${input.rollNumber} is already assigned in Class ${input.className} Section ${input.section}.`,
      };
    }
  }

  const id = `usr-stu-${crypto.randomUUID().slice(0, 8)}`;
  const granted = Boolean(input.consentGranted);
  const mustChange = options?.mustChangePassword ?? true;
  const now = new Date().toISOString();

  const user: User = {
    id,
    schoolId,
    role: 'student',
    name: input.name.trim(),
    identifier: normId,
    passwordHash: hashPasswordScrypt(input.password),
    assignedClasses: [],
    mfaEnrolled: false,
    mustChangePassword: mustChange,
    active: granted,
    createdAt: now,
  };
  const profile: StudentProfile = {
    userId: id,
    schoolId,
    name: input.name.trim(),
    className: input.className.trim(),
    section: input.section.trim().toUpperCase(),
    rollNumber: input.rollNumber.trim(),
    avatarSeed: `${input.className}-${input.section}-${input.rollNumber}`,
    consentStatus: granted ? 'granted' : 'pending',
    active: granted,
    mustChangePassword: mustChange,
  };

  db.users.set(id, user);
  db.usersByIdentifier.set(normId, id);
  db.studentProfiles.set(id, profile);

  if (granted) {
    db.consentRecords.set(`cns-${id}`, {
      id: `cns-${id}`,
      schoolId,
      studentId: id,
      guardianReference: input.guardianReference?.trim() || 'ON-FILE-SCHOOL',
      policyVersion: '2026.1-REVIEW-DRAFT',
      grantedAt: now,
      recordedBy: actorId,
    });
  }

  return { ok: true, user: toPublicUser(user), profile };
}

export function deleteStudentCascade(
  db: DevDatabase,
  schoolId: string,
  studentId: string,
): boolean {
  const user = db.users.get(studentId);
  if (!user || user.role !== 'student' || user.schoolId !== schoolId) {
    return false;
  }

  db.usersByIdentifier.delete(user.identifier.toLowerCase());
  db.users.delete(studentId);
  db.studentProfiles.delete(studentId);

  for (const [key, prog] of db.progress.entries()) {
    if (prog.studentId === studentId) db.progress.delete(key);
  }
  for (const [key, awd] of db.awards.entries()) {
    if (awd.studentId === studentId) db.awards.delete(key);
  }
  for (const [key, upl] of db.uploads.entries()) {
    if (upl.ownerId === studentId) db.uploads.delete(key);
  }
  for (const [key, rec] of db.consentRecords.entries()) {
    if (rec.studentId === studentId) db.consentRecords.delete(key);
  }

  return true;
}
