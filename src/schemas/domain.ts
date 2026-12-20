import { z } from 'zod';

/**
 * STARK 2K89 — Canonical Multi-Tenant School Domain Schemas (Zod-validated).
 * Every entity carries schoolId for strict multi-tenant RLS scoping.
 */

export const NEUTRAL_AUTH_ERROR = 'Check your details and try again' as const;
export const POLICY_VERSION = '2026.1-REVIEW-DRAFT' as const;

export const ComplianceProfileSchema = z.enum([
  'IN-DPDP',
  'US-COPPA-FERPA',
  'EU-GDPR',
  'GENERIC-CHILD',
]);
export type ComplianceProfile = z.infer<typeof ComplianceProfileSchema>;

export const SchoolSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(160),
  region: z.string().min(2).max(64),
  complianceProfile: ComplianceProfileSchema,
  settings: z.object({
    aiEnabled: z.boolean().default(true),
    uploadsEnabled: z.boolean().default(true),
    analyticsOptIn: z.boolean().default(false),
    monthlyAiBudgetUsd: z.number().min(0).default(50),
    retentionDaysInactive: z.number().int().min(30).default(365),
  }),
});
export type School = z.infer<typeof SchoolSchema>;

export const UserRoleSchema = z.enum(['super_admin', 'teacher', 'student']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export function isStaffRole(role: UserRole): boolean {
  return role === 'super_admin' || role === 'teacher';
}

export const UserSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  role: UserRoleSchema,
  name: z.string().min(1).max(120),
  identifier: z.string().min(2).max(120),
  passwordHash: z.string().min(1),
  assignedClasses: z.array(z.string()).default([]), // format: "8-A" for teachers
  mfaSecret: z.string().optional(),
  mfaEnrolled: z.boolean().default(false),
  mustChangePassword: z.boolean().default(false),
  active: z.boolean().default(true),
  createdAt: z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

export const PublicUserSchema = UserSchema.omit({
  passwordHash: true,
  mfaSecret: true,
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const ConsentStatusSchema = z.enum(['pending', 'granted', 'withdrawn']);
export type ConsentStatus = z.infer<typeof ConsentStatusSchema>;

export const StudentProfileSchema = z.object({
  userId: z.string().min(1),
  schoolId: z.string().min(1),
  name: z.string().min(1).max(120),
  className: z.string().min(1).max(32),
  section: z.string().min(1).max(16),
  rollNumber: z.string().min(1).max(32),
  avatarSeed: z.string().min(1).max(64),
  consentStatus: ConsentStatusSchema.default('pending'),
  active: z.boolean().default(false),
  mustChangePassword: z.boolean().default(true),
  acceptedPolicyVersion: z.string().optional(),
});
export type StudentProfile = z.infer<typeof StudentProfileSchema>;

export const ConsentRecordSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  studentId: z.string().min(1),
  guardianReference: z.string().min(2).max(120),
  policyVersion: z.string().min(1),
  grantedAt: z.string().datetime().optional(),
  withdrawnAt: z.string().datetime().optional(),
  recordedBy: z.string().min(1),
});
export type ConsentRecord = z.infer<typeof ConsentRecordSchema>;

export const BranchSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  name: z.string().min(1).max(80),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  icon: z.enum(['leaf', 'code', 'flask', 'atom', 'book', 'compass']),
  order: z.number().int().min(0),
});
export type Branch = z.infer<typeof BranchSchema>;

export const TopicSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  branchId: z.string().min(1),
  title: z.string().min(1).max(120),
  sourceType: z.enum(['admin', 'student-upload']),
  ownerId: z.string().min(1),
  visibility: z.enum(['class', 'private']),
  targetClasses: z.array(z.string()).default(['ALL']),
  status: z.enum(['draft', 'review', 'published']),
});
export type Topic = z.infer<typeof TopicSchema>;

export const QuestOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(120),
  detail: z.string().max(240).optional(),
  misconception: z.string().max(240).optional(),
});

export const QuestQuestionSchema = z.object({
  id: z.string().min(1),
  conceptId: z.string().min(1),
  prompt: z.string().min(4).max(300),
  options: z.array(QuestOptionSchema).length(4),
  correctOptionId: z.string().min(1),
  explanation: z.string().min(4).max(240),
  difficulty: z.number().int().min(1).max(5),
  sourceQuote: z.string().min(4).max(400),
  teacherOverride: z
    .object({
      edited: z.boolean(),
      locked: z.boolean(),
    })
    .optional(),
});
export type QuestQuestion = z.infer<typeof QuestQuestionSchema>;

export const QuestConceptSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(120),
  summary: z.string().min(1).max(260),
  sourceQuote: z.string().min(4).max(400),
  order: z.number().int().min(0),
});

export const QuestSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  topicId: z.string().min(1),
  branchId: z.string().min(1),
  version: z.number().int().min(1).default(1),
  title: z.string().min(1).max(140),
  locale: z.string().default('en'),
  concepts: z.array(QuestConceptSchema).min(1).max(20),
  questions: z.array(QuestQuestionSchema).min(1).max(20),
  themeTags: z.array(z.string()).default(['island']),
  primaryTheme: z.string().default('island'),
  keysRequired: z.number().int().min(1).max(20),
  decorationId: z.string().min(1),
});
export type Quest = z.infer<typeof QuestSchema>;

export const QuestProgressSchema = z.object({
  studentId: z.string().min(1),
  schoolId: z.string().min(1),
  questId: z.string().min(1),
  questVersion: z.number().int().min(1).default(1),
  keysEarned: z.number().int().min(0),
  answeredCorrectly: z.array(z.string()),
  attempts: z.array(
    z.object({
      questionId: z.string(),
      optionId: z.string(),
      correct: z.boolean(),
      at: z.string().datetime(),
    }),
  ),
  completedAt: z.string().datetime().optional(),
  decorationAwarded: z.boolean().default(false),
});
export type QuestProgress = z.infer<typeof QuestProgressSchema>;

export const DecorationSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  name: z.string().min(1).max(100),
  branchId: z.string().min(1),
  topicId: z.string().min(1),
  descriptor: z.string().min(1).max(200),
  rarity: z.enum(['standard', 'notable', 'master']).default('standard'),
  proceduralSpec: z.object({
    branchMotif: z.string().min(1),
    topicKeyword: z.string().min(1),
    seed: z.number().int(),
  }),
});
export type Decoration = z.infer<typeof DecorationSchema>;

export const AwardSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  studentId: z.string().min(1),
  decorationId: z.string().min(1),
  topicId: z.string().min(1),
  earnedAt: z.string().datetime(),
});
export type Award = z.infer<typeof AwardSchema>;

export const UploadRecordSchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  ownerId: z.string().min(1),
  kind: z.enum(['pdf', 'image']),
  fileName: z.string().max(160).optional(),
  questId: z.string().max(100).optional(),
  objectPath: z.string().min(1),
  hash: z.string().min(16),
  status: z.enum([
    'pending_scan',
    'quarantined',
    'pending_moderation',
    'extracted',
    'rejected',
  ]),
  extractedText: z.string().optional(),
  branchId: z.string().optional(),
  createdAt: z.string().datetime(),
});
export type UploadRecord = z.infer<typeof UploadRecordSchema>;

export const AuditLogEntrySchema = z.object({
  id: z.string().min(1),
  schoolId: z.string().min(1),
  actorId: z.string().nullable(),
  actorRole: UserRoleSchema.nullable(),
  eventType: z.string().min(1),
  targetType: z.string().optional(),
  targetId: z.string().optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  createdAt: z.string().datetime(),
});
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

export const LoginRequestSchema = z.object({
  identifier: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(256),
  sharedComputer: z.boolean().optional(),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const MfaVerifyRequestSchema = z.object({
  challengeToken: z.string().min(16),
  totpCode: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit authenticator code.'),
  sharedComputer: z.boolean().optional(),
});

export const PasswordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128)
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/\d/, 'Include at least one number.');

export const StudentRegistrationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  identifier: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]+$/, 'Use letters, numbers, dots, hyphens, or underscores.')
    .min(3)
    .max(64),
  className: z.string().trim().min(1).max(32),
  section: z.string().trim().toUpperCase().min(1).max(16),
  rollNumber: z.string().trim().min(1).max(32),
  password: PasswordPolicySchema,
  consentGranted: z.boolean().optional(),
  guardianReference: z.string().trim().max(120).optional(),
});
export type StudentRegistrationInput = z.infer<typeof StudentRegistrationSchema>;

export const StudentSignupSchema = z.object({
  inviteCode: z.string().trim().toUpperCase().min(4, 'Enter your school invite code.').max(32),
  name: z.string().trim().min(2, 'Enter your full name.').max(120),
  identifier: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]+$/, 'Username can use letters, numbers, dots, hyphens, or underscores.')
    .min(3, 'Username must be at least 3 characters.')
    .max(64),
  className: z.string().trim().min(1, 'Enter your class.').max(32),
  section: z.string().trim().toUpperCase().min(1, 'Enter your section.').max(16),
  rollNumber: z.string().trim().min(1, 'Enter your roll number.').max(32),
  password: PasswordPolicySchema,
});
export type StudentSignupInput = z.infer<typeof StudentSignupSchema>;

export interface SessionPayload {
  readonly user: PublicUser;
  readonly school: School;
  readonly studentProfile?: StudentProfile;
  readonly expiresAt: string;
  readonly idleTimeoutMinutes: number;
  readonly sharedComputer: boolean;
}

export function classSectionKey(className: string, section: string): string {
  return `${className.trim().toUpperCase()}-${section.trim().toUpperCase()}`;
}

export function uniqueRollNumberKey(
  className: string,
  section: string,
  rollNumber: string,
): string {
  return `${className.trim().toLowerCase()}::${section
    .trim()
    .toLowerCase()}::${rollNumber.trim().toLowerCase()}`;
}
