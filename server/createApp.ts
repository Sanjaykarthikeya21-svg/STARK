import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  LoginRequestSchema,
  MfaVerifyRequestSchema,
  NEUTRAL_AUTH_ERROR,
  POLICY_VERSION,
  PasswordPolicySchema,
  StudentRegistrationSchema,
  StudentSignupSchema,
  isStaffRole,
  uniqueRollNumberKey,
} from '../src/schemas/domain.ts';
import {
  canExportOrDeleteStudent,
  canManageConsent,
  canManageRoster,
  canReadAward,
  canReadQuest,
  canReadQuestProgress,
  canReadStudentProfile,
  canReadUpload,
  canViewAuditLog,
  teacherAssignedToClass,
  type AuthActor,
} from './accessControl.ts';
import {
  applySecurityHeaders,
  checkLoginRateLimit,
  clearLoginFailures,
  consumeMfaChallenge,
  createMfaChallenge,
  createSession,
  deleteMfaChallenge,
  extractBearerToken,
  hashPasswordScrypt,
  makeRateLimitKey,
  recordLoginFailure,
  recordMfaChallengeFailure,
  resolveSession,
  revokeAllUserSessions,
  revokeOtherUserSessions,
  revokeSession,
  verifyPasswordScrypt,
} from './security.ts';
import {
  appendAuditLog,
  createSeededDatabase,
  deleteStudentCascade,
  registerStudentInDb,
  toPublicUser,
  type DevDatabase,
} from './seedData.ts';
import { generateTotpCode, verifyTotpCode } from './totp.ts';
import {
  GeminiQuestError,
  generateQuestFromSource,
  type GeneratedQuestDraft,
  type QuestGenerationInput,
} from './geminiQuest.ts';
import { escapeCsvExportCell, parseAndValidateStudentCsv } from '../src/utils/csvImport.ts';
import { MAX_INPUT_LENGTH, MIN_INPUT_LENGTH, detectBranchFromText } from '../src/data/m0Lesson.ts';

interface AuthedRequest extends Request {
  actor?: AuthActor;
  rawToken?: string;
}

const ResetPasswordSchema = z.object({
  newPassword: PasswordPolicySchema,
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: PasswordPolicySchema,
});

const ConsentActionSchema = z.object({
  action: z.enum(['grant', 'withdraw']),
  guardianReference: z.string().trim().min(2).max(120).optional(),
});

const CsvImportSchema = z.object({
  csvText: z.string().min(1).max(100_000),
  commit: z.boolean().default(false),
  consentGrantedByDefault: z.boolean().default(false),
});

const MAX_PDF_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

const UploadGenerateSchema = z.object({
  mode: z.enum(['text', 'pdf', 'image']),
  text: z.string().optional(),
  fileName: z.string().max(160).optional(),
  mimeType: z.string().max(80).optional(),
  base64Data: z.string().optional(),
  branchId: z.string().max(80).optional(),
  titleHint: z.string().trim().max(120).optional(),
});

function sanitizeFileName(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '')
    .replace(/[\\/]+/g, '_')
    .replace(/[\u0000-\u001f\u007f]+/g, '')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'application/pdf') {
    return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export interface ApiAppOptions {
  readonly allowAnyLogin?: boolean;
  readonly questGenerator?: (input: QuestGenerationInput) => Promise<GeneratedQuestDraft>;
}

export function createApiApp(providedDb?: DevDatabase, options?: ApiAppOptions) {
  const db = providedDb ?? createSeededDatabase();
  const app = express();
  const dummyHash = hashPasswordScrypt('timing-equalization-placeholder');
  // Strictly disabled in production regardless of option passed.
  const allowAnyLogin =
    process.env.NODE_ENV !== 'production' && Boolean(options?.allowAnyLogin);
  const questGenerator = options?.questGenerator ?? generateQuestFromSource;

  const defaultJsonParser = express.json({ limit: '1mb' });
  const uploadJsonParser = express.json({ limit: '14mb' });

  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    if (req.path.endsWith('/uploads/generate')) {
      uploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(applySecurityHeaders);

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const session = resolveSession(token);
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const user = db.users.get(session.userId);
    if (!user || !user.active) {
      revokeSession(token);
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const profile =
      session.role === 'student' ? db.studentProfiles.get(session.userId) : undefined;
    req.actor = {
      userId: session.userId,
      schoolId: session.schoolId,
      role: session.role,
      className: profile?.className,
      section: profile?.section,
      assignedClasses: user.assignedClasses,
    };
    req.rawToken = token;
    next();
  };

  const requireStaff = (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.actor) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!isStaffRole(req.actor.role)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    next();
  };

  const requireSuperAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.actor) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.actor.role !== 'super_admin') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    next();
  };

  const requirePasswordCurrent = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const user = req.actor ? db.users.get(req.actor.userId) : undefined;
    if (user?.mustChangePassword) {
      res.status(403).json({
        error: 'Please change your temporary password before continuing.',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
      return;
    }
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: process.env.NODE_ENV === 'production' ? 'production' : 'local-dev' });
  });

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true });
  });

  // Safe non-secret hint strictly for dev previews (never emits secrets in production)
  app.get('/api/auth/demo-hint', (_req, res) => {
    if (process.env.NODE_ENV === 'production') {
      res.json({ demoMode: false });
      return;
    }
    const admin = db.users.get('usr-admin-1');
    const alphaInvite = [...db.schoolInviteCodes.entries()].find(
      ([, sid]) => sid === 'school-alpha',
    )?.[0];
    res.json({
      demoMode: true,
      openLoginMode: allowAnyLogin,
      studentExamples: ['aarav.patel', 'meera.nair', 'kabir.sen'],
      adminExample: 'admin@stark2k89.local',
      teacherExample: 'teacher.8a@stark2k89.local',
      devAdminTotpNow: admin?.mfaSecret ? generateTotpCode(admin.mfaSecret) : undefined,
      devInviteCodeHint: alphaInvite,
    });
  });

  // --- Student Self Sign-Up (invite-code gated, student-only, pending consent) ---
  app.post('/api/auth/signup/student', (req: Request, res: Response) => {
    if (allowAnyLogin) {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawId = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
      const rawName = typeof body.name === 'string' ? body.name.trim() : '';
      const rawClass = typeof body.className === 'string' ? body.className.trim() : '';
      const rawSection = typeof body.section === 'string' ? body.section.trim().toUpperCase() : '';
      const rawRoll = typeof body.rollNumber === 'string' ? body.rollNumber.trim() : '';
      const rawPassword = typeof body.password === 'string' && body.password.length > 0 ? body.password : 'preview-pass';
      const baseSlug = (rawId || rawName || 'student')
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '.')
        .replace(/^\.+|\.+$/g, '') || 'student';
      let identifier = baseSlug;
      if (db.usersByIdentifier.has(identifier)) {
        identifier = `${baseSlug}.${crypto.randomBytes(2).toString('hex')}`;
      }
      const id = `usr-stu-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const displayName = rawName || rawId || 'Guest Student';
      const schoolId = 'school-alpha';
      const userObj = {
        id,
        schoolId,
        role: 'student' as const,
        name: displayName,
        identifier,
        passwordHash: hashPasswordScrypt(rawPassword),
        assignedClasses: [] as string[],
        mfaEnrolled: false,
        mustChangePassword: false,
        active: true,
        createdAt: now,
      };
      const profileObj = {
        userId: id,
        schoolId,
        name: displayName,
        className: rawClass || '8',
        section: rawSection || 'A',
        rollNumber: rawRoll || `G-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        avatarSeed: identifier,
        consentStatus: 'granted' as const,
        active: true,
        mustChangePassword: false,
        acceptedPolicyVersion: POLICY_VERSION,
      };
      db.users.set(id, userObj);
      db.usersByIdentifier.set(identifier, id);
      db.studentProfiles.set(id, profileObj);
      const school = db.schools.get(schoolId)!;
      const sharedComputer = Boolean(body.sharedComputer);
      const { rawToken, session } = createSession(id, schoolId, 'student', { sharedComputer });
      appendAuditLog(db, {
        schoolId,
        actorId: id,
        actorRole: 'student',
        eventType: 'STUDENT_SELF_SIGNUP',
        targetType: 'student',
        targetId: id,
        metadata: { consentStatus: 'granted', openPreview: true },
      });
      res.status(201).json({
        ok: true,
        pendingConsent: false,
        username: identifier,
        schoolName: school.name,
        token: rawToken,
        user: toPublicUser(userObj),
        school,
        studentProfile: profileObj,
        expiresAt: new Date(session.expiresAt).toISOString(),
        idleTimeoutMinutes: Math.round(session.idleTimeoutMs / 60_000),
        sharedComputer: session.sharedComputer,
      });
      return;
    }

    const parsed = StudentSignupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Check your details and try again.',
      });
      return;
    }

    const { inviteCode, name, identifier, className, section, rollNumber, password } =
      parsed.data;
    const limitKey = makeRateLimitKey(req.ip || 'local', 'student', `signup:${identifier}`);
    const limit = checkLoginRateLimit(limitKey);
    if (!limit.allowed) {
      res
        .status(429)
        .setHeader('Retry-After', String(Math.ceil(limit.retryAfterMs / 1000)))
        .json({ error: 'Too many attempts. Please wait a moment and try again.' });
      return;
    }

    const schoolId = db.schoolInviteCodes.get(inviteCode.toUpperCase());
    if (!schoolId) {
      recordLoginFailure(limitKey);
      res.status(400).json({ error: 'Invalid school invite code. Ask your teacher for your class code.' });
      return;
    }

    if (password.toLowerCase().includes(identifier.toLowerCase())) {
      res.status(400).json({ error: 'Password must not contain your username.' });
      return;
    }

    const created = registerStudentInDb(
      db,
      schoolId,
      {
        name,
        identifier,
        className,
        section,
        rollNumber,
        password,
        consentGranted: false,
      },
      'self-signup',
      { mustChangePassword: false },
    );
    if (!created.ok) {
      recordLoginFailure(limitKey);
      res.status(409).json({ error: created.error });
      return;
    }

    clearLoginFailures(limitKey);
    const school = db.schools.get(schoolId);
    appendAuditLog(db, {
      schoolId,
      actorId: created.user.id,
      actorRole: 'student',
      eventType: 'STUDENT_SELF_SIGNUP',
      targetType: 'student',
      targetId: created.user.id,
      metadata: { consentStatus: 'pending' },
    });

    res.status(201).json({
      ok: true,
      pendingConsent: true,
      username: created.user.identifier,
      schoolName: school?.name ?? 'Your school',
    });
  });

  // --- Student Login (blocks staff accounts neutrally, requires active+consent) ---
  app.post('/api/auth/login/student', (req: Request, res: Response) => {
    if (allowAnyLogin) {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawIdentifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
      const sharedComputer = Boolean(body.sharedComputer);
      const lookupKey = (rawIdentifier || 'guest.student').toLowerCase();
      const existingId = db.usersByIdentifier.get(lookupKey);
      const existingUser = existingId ? db.users.get(existingId) : undefined;
      const existingProfile =
        existingUser && existingUser.role === 'student'
          ? db.studentProfiles.get(existingUser.id)
          : undefined;

      let user = existingUser?.role === 'student' ? existingUser : undefined;
      let profile = existingProfile;

      if (user && profile) {
        user.active = true;
        user.mustChangePassword = false;
        profile.active = true;
        profile.consentStatus = 'granted';
        profile.mustChangePassword = false;
        if (!profile.acceptedPolicyVersion) {
          profile.acceptedPolicyVersion = POLICY_VERSION;
        }
      } else {
        const schoolId = 'school-alpha';
        const id = `usr-stu-${crypto.randomUUID().slice(0, 8)}`;
        const slug =
          lookupKey.replace(/[^a-z0-9._-]+/g, '.').replace(/^\.+|\.+$/g, '') || 'guest.student';
        const identifier = db.usersByIdentifier.has(slug)
          ? `${slug}.${crypto.randomBytes(2).toString('hex')}`
          : slug;
        const displayName = rawIdentifier || 'Guest Student';
        const now = new Date().toISOString();
        const newUser = {
          id,
          schoolId,
          role: 'student' as const,
          name: displayName,
          identifier,
          passwordHash: hashPasswordScrypt('preview-open-login'),
          assignedClasses: [] as string[],
          mfaEnrolled: false,
          mustChangePassword: false,
          active: true,
          createdAt: now,
        };
        const newProfile = {
          userId: id,
          schoolId,
          name: displayName,
          className: '8',
          section: 'A',
          rollNumber: `G-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          avatarSeed: identifier,
          consentStatus: 'granted' as const,
          active: true,
          mustChangePassword: false,
          acceptedPolicyVersion: POLICY_VERSION,
        };
        db.users.set(id, newUser);
        db.usersByIdentifier.set(identifier, id);
        db.studentProfiles.set(id, newProfile);
        user = newUser;
        profile = newProfile;
      }

      const school = db.schools.get(user.schoolId)!;
      const { rawToken, session } = createSession(user.id, user.schoolId, user.role, {
        sharedComputer,
      });
      res.json({
        token: rawToken,
        user: toPublicUser(user),
        school,
        studentProfile: profile,
        expiresAt: new Date(session.expiresAt).toISOString(),
        idleTimeoutMinutes: Math.round(session.idleTimeoutMs / 60_000),
        sharedComputer: session.sharedComputer,
      });
      return;
    }

    const parsed = LoginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }
    const { identifier, password, sharedComputer } = parsed.data;
    const limitKey = makeRateLimitKey(req.ip || 'local', 'student', identifier);
    const limit = checkLoginRateLimit(limitKey);
    if (!limit.allowed) {
      res
        .status(429)
        .setHeader('Retry-After', String(Math.ceil(limit.retryAfterMs / 1000)))
        .json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    const userId = db.usersByIdentifier.get(identifier.toLowerCase());
    const user = userId ? db.users.get(userId) : undefined;
    const profile = user ? db.studentProfiles.get(user.id) : undefined;

    if (!user || user.role !== 'student' || !profile || !user.active || profile.consentStatus !== 'granted') {
      verifyPasswordScrypt(password, dummyHash);
      recordLoginFailure(limitKey);
      if (user) {
        appendAuditLog(db, {
          schoolId: user.schoolId,
          actorId: user.id,
          actorRole: user.role,
          eventType: 'LOGIN_FAILED_STUDENT',
          metadata: { reason: user.role !== 'student' ? 'role_mismatch' : 'inactive_or_consent' },
        });
      }
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    if (!verifyPasswordScrypt(password, user.passwordHash)) {
      recordLoginFailure(limitKey);
      appendAuditLog(db, {
        schoolId: user.schoolId,
        actorId: user.id,
        actorRole: user.role,
        eventType: 'LOGIN_FAILED_STUDENT',
        metadata: { reason: 'bad_password' },
      });
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    clearLoginFailures(limitKey);
    const school = db.schools.get(user.schoolId)!;
    const { rawToken, session } = createSession(user.id, user.schoolId, user.role, {
      sharedComputer,
    });
    appendAuditLog(db, {
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      eventType: 'LOGIN_SUCCESS_STUDENT',
      metadata: { sharedComputer: Boolean(sharedComputer) },
    });

    res.json({
      token: rawToken,
      user: toPublicUser(user),
      school,
      studentProfile: profile,
      expiresAt: new Date(session.expiresAt).toISOString(),
      idleTimeoutMinutes: Math.round(session.idleTimeoutMs / 60_000),
      sharedComputer: session.sharedComputer,
    });
  });

  // --- Staff Login Step 1 (super_admin + teacher; ALWAYS requires MFA step 2) ---
  app.post('/api/auth/login/admin', (req: Request, res: Response) => {
    if (allowAnyLogin) {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawIdentifier = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
      const sharedComputer = Boolean(body.sharedComputer);
      const matchedId = rawIdentifier ? db.usersByIdentifier.get(rawIdentifier) : undefined;
      const matchedUser = matchedId ? db.users.get(matchedId) : undefined;
      const staffUser =
        matchedUser && isStaffRole(matchedUser.role)
          ? matchedUser
          : db.users.get('usr-admin-1');
      if (!staffUser) {
        res.status(500).json({ error: 'No staff account available.' });
        return;
      }
      staffUser.active = true;
      const school = db.schools.get(staffUser.schoolId)!;
      const { rawToken, session } = createSession(staffUser.id, staffUser.schoolId, staffUser.role, {
        sharedComputer,
      });
      res.json({
        token: rawToken,
        user: toPublicUser(staffUser),
        school,
        expiresAt: new Date(session.expiresAt).toISOString(),
        idleTimeoutMinutes: Math.round(session.idleTimeoutMs / 60_000),
        sharedComputer: session.sharedComputer,
      });
      return;
    }

    const parsed = LoginRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }
    const { identifier, password, sharedComputer } = parsed.data;
    const limitKey = makeRateLimitKey(req.ip || 'local', 'staff', identifier);
    const limit = checkLoginRateLimit(limitKey);
    if (!limit.allowed) {
      res
        .status(429)
        .setHeader('Retry-After', String(Math.ceil(limit.retryAfterMs / 1000)))
        .json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    const userId = db.usersByIdentifier.get(identifier.toLowerCase());
    const user = userId ? db.users.get(userId) : undefined;

    if (!user || !isStaffRole(user.role) || !user.active || !user.mfaEnrolled || !user.mfaSecret) {
      verifyPasswordScrypt(password, dummyHash);
      recordLoginFailure(limitKey);
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    if (!verifyPasswordScrypt(password, user.passwordHash)) {
      recordLoginFailure(limitKey);
      appendAuditLog(db, {
        schoolId: user.schoolId,
        actorId: user.id,
        actorRole: user.role,
        eventType: 'LOGIN_FAILED_STAFF',
        metadata: { reason: 'bad_password' },
      });
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    clearLoginFailures(limitKey);
    const challengeToken = createMfaChallenge(user.id, user.schoolId, Boolean(sharedComputer));
    appendAuditLog(db, {
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      eventType: 'MFA_CHALLENGE_ISSUED',
    });

    res.json({
      mfaRequired: true,
      challengeToken,
      // In non-production dev preview only, return live hint for testing
      ...(process.env.NODE_ENV !== 'production'
        ? { devTotpHint: generateTotpCode(user.mfaSecret) }
        : {}),
    });
  });

  // --- Staff Login Step 2: Mandatory TOTP MFA verification ---
  app.post('/api/auth/login/admin/mfa', (req: Request, res: Response) => {
    const parsed = MfaVerifyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }
    const { challengeToken, totpCode, sharedComputer } = parsed.data;
    const challenge = consumeMfaChallenge(challengeToken);
    if (!challenge) {
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    const limitKey = makeRateLimitKey(req.ip || 'local', 'mfa', challenge.userId);
    const limit = checkLoginRateLimit(limitKey);
    if (!limit.allowed) {
      res.status(429).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    const user = db.users.get(challenge.userId);
    if (!user || !isStaffRole(user.role) || !user.active || !user.mfaEnrolled || !user.mfaSecret) {
      deleteMfaChallenge(challengeToken);
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    if (!verifyTotpCode(user.mfaSecret, totpCode)) {
      recordLoginFailure(limitKey);
      recordMfaChallengeFailure(challengeToken);
      appendAuditLog(db, {
        schoolId: user.schoolId,
        actorId: user.id,
        actorRole: user.role,
        eventType: 'MFA_FAILED',
      });
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }

    clearLoginFailures(limitKey);
    deleteMfaChallenge(challengeToken);

    const school = db.schools.get(user.schoolId)!;
    const { rawToken, session } = createSession(user.id, user.schoolId, user.role, {
      // Step 2 may tighten shared-computer mode, never downgrade it
      sharedComputer: Boolean(challenge.sharedComputer || sharedComputer),
    });
    appendAuditLog(db, {
      schoolId: user.schoolId,
      actorId: user.id,
      actorRole: user.role,
      eventType: 'LOGIN_SUCCESS_STAFF_MFA',
    });

    res.json({
      token: rawToken,
      user: toPublicUser(user),
      school,
      expiresAt: new Date(session.expiresAt).toISOString(),
      idleTimeoutMinutes: Math.round(session.idleTimeoutMs / 60_000),
      sharedComputer: session.sharedComputer,
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const session = resolveSession(token);
    if (session) {
      appendAuditLog(db, {
        schoolId: session.schoolId,
        actorId: session.userId,
        actorRole: session.role,
        eventType: 'LOGOUT',
      });
    }
    revokeSession(token);
    res.json({ ok: true });
  });

  app.post('/api/auth/logout-everywhere', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const revoked = revokeAllUserSessions(actor.userId);
    appendAuditLog(db, {
      schoolId: actor.schoolId,
      actorId: actor.userId,
      actorRole: actor.role,
      eventType: 'LOGOUT_EVERYWHERE',
      metadata: { revokedCount: revoked },
    });
    res.json({ ok: true, revokedCount: revoked });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const user = db.users.get(actor.userId);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = ChangePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password.' });
      return;
    }
    const { currentPassword, newPassword } = parsed.data;
    if (!verifyPasswordScrypt(currentPassword, user.passwordHash)) {
      res.status(401).json({ error: NEUTRAL_AUTH_ERROR });
      return;
    }
    if (newPassword === currentPassword) {
      res.status(400).json({ error: 'Choose a new password different from your temporary password.' });
      return;
    }
    if (newPassword.toLowerCase().includes(user.identifier.toLowerCase())) {
      res.status(400).json({ error: 'Password must not contain your username.' });
      return;
    }

    user.passwordHash = hashPasswordScrypt(newPassword);
    user.mustChangePassword = false;
    const profile = db.studentProfiles.get(user.id);
    if (profile) profile.mustChangePassword = false;
    revokeOtherUserSessions(user.id, req.rawToken);

    appendAuditLog(db, {
      schoolId: actor.schoolId,
      actorId: actor.userId,
      actorRole: actor.role,
      eventType: 'PASSWORD_CHANGED_SELF',
    });

    res.json({ ok: true, user: toPublicUser(user), studentProfile: profile });
  });

  app.post('/api/auth/accept-policy', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const profile = db.studentProfiles.get(actor.userId);
    if (profile) {
      profile.acceptedPolicyVersion = POLICY_VERSION;
    }
    appendAuditLog(db, {
      schoolId: actor.schoolId,
      actorId: actor.userId,
      actorRole: actor.role,
      eventType: 'POLICY_ACKNOWLEDGED',
      metadata: { version: POLICY_VERSION },
    });
    res.json({ ok: true, policyVersion: POLICY_VERSION });
  });

  app.get('/api/auth/session', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const user = db.users.get(actor.userId)!;
    const school = db.schools.get(actor.schoolId)!;
    const studentProfile =
      user.role === 'student' ? db.studentProfiles.get(user.id) : undefined;
    res.json({ user: toPublicUser(user), school, studentProfile });
  });

  // --- Shared catalog reads (school-scoped) ---
  app.get('/api/branches', requireAuth, requirePasswordCurrent, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const items = [...db.branches.values()]
      .filter((b) => b.schoolId === actor.schoolId)
      .sort((a, b) => a.order - b.order);
    res.json({ branches: items });
  });

  app.get('/api/quests', requireAuth, requirePasswordCurrent, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const quests = [...db.quests.values()].filter((q) => {
      const topic = db.topics.get(q.topicId);
      return topic ? canReadQuest(actor, q, topic) : false;
    });
    const decorations = [...db.decorations.values()].filter(
      (d) => d.schoolId === actor.schoolId,
    );
    res.json({ quests, decorations });
  });

  // --- Student-owned RLS-enforced endpoints ---
  app.get('/api/students/:userId/profile', requireAuth, requirePasswordCurrent, (req: AuthedRequest, res) => {
    const profile = db.studentProfiles.get(req.params.userId);
    if (!profile || !canReadStudentProfile(req.actor!, profile)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    res.json({ profile });
  });

  app.get('/api/students/:userId/progress', requireAuth, requirePasswordCurrent, (req: AuthedRequest, res) => {
    const targetId = req.params.userId;
    const targetProfile = db.studentProfiles.get(targetId);
    if (!targetProfile || !canReadStudentProfile(req.actor!, targetProfile)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const items = [...db.progress.values()].filter(
      (p) => p.studentId === targetId && canReadQuestProgress(req.actor!, p, targetProfile),
    );
    res.json({ progress: items });
  });

  app.get('/api/students/:userId/uploads', requireAuth, requirePasswordCurrent, (req: AuthedRequest, res) => {
    const targetId = req.params.userId;
    const targetProfile = db.studentProfiles.get(targetId);
    if (!targetProfile || !canReadStudentProfile(req.actor!, targetProfile)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const items = [...db.uploads.values()]
      .filter((u) => u.ownerId === targetId && canReadUpload(req.actor!, u, targetProfile))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ uploads: items });
  });

  app.post(
    '/api/students/:userId/uploads/generate',
    requireAuth,
    requirePasswordCurrent,
    async (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const targetId = req.params.userId;
      if (actor.role !== 'student' || actor.userId !== targetId) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      const school = db.schools.get(actor.schoolId);
      if (!school || !school.settings.uploadsEnabled) {
        res.status(403).json({ error: 'Uploads are currently disabled for your school.' });
        return;
      }

      const parsed = UploadGenerateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please check your study material and try again.' });
        return;
      }

      const { mode, titleHint } = parsed.data;
      const schoolBranches = [...db.branches.values()].filter(
        (b) => b.schoolId === actor.schoolId,
      );

      let cleanedText: string | undefined;
      let normalizedMime: string | undefined;
      let cleanBase64: string | undefined;
      let decodedBuffer: Buffer | undefined;
      let safeFileName: string | undefined;

      if (mode === 'text') {
        cleanedText = (parsed.data.text ?? '').replace(/\s+/g, ' ').trim();
        if (cleanedText.length < MIN_INPUT_LENGTH) {
          res.status(400).json({
            error: `Enter at least ${MIN_INPUT_LENGTH} characters of educational text.`,
          });
          return;
        }
        if (cleanedText.length > MAX_INPUT_LENGTH) {
          res.status(400).json({
            error: `Keep passages under ${MAX_INPUT_LENGTH.toLocaleString()} characters.`,
          });
          return;
        }
      } else {
        const rawB64 = (parsed.data.base64Data ?? '').replace(/^data:[^;]+;base64,/, '').trim();
        if (!rawB64) {
          res.status(400).json({ error: 'Please select a file to upload.' });
          return;
        }
        normalizedMime = (parsed.data.mimeType ?? '').trim().toLowerCase();
        if (mode === 'pdf') {
          if (normalizedMime !== 'application/pdf') {
            res.status(400).json({ error: 'Only PDF documents are supported on this tab.' });
            return;
          }
          decodedBuffer = Buffer.from(rawB64, 'base64');
          if (decodedBuffer.length === 0 || decodedBuffer.length > MAX_PDF_BYTES) {
            res.status(400).json({ error: 'PDF must be smaller than 8 MB.' });
            return;
          }
          if (!hasValidMagicBytes(decodedBuffer, 'application/pdf')) {
            res.status(400).json({ error: 'That file does not look like a valid PDF.' });
            return;
          }
          safeFileName = sanitizeFileName(parsed.data.fileName, 'study-notes.pdf');
        } else {
          const allowedImg = ['image/png', 'image/jpeg', 'image/webp'];
          if (!allowedImg.includes(normalizedMime)) {
            res.status(400).json({ error: 'Upload a PNG, JPEG, or WebP image.' });
            return;
          }
          decodedBuffer = Buffer.from(rawB64, 'base64');
          if (decodedBuffer.length === 0 || decodedBuffer.length > MAX_IMAGE_BYTES) {
            res.status(400).json({ error: 'Image must be smaller than 6 MB.' });
            return;
          }
          if (!hasValidMagicBytes(decodedBuffer, normalizedMime)) {
            res.status(400).json({ error: 'That file does not look like a valid image.' });
            return;
          }
          safeFileName = sanitizeFileName(parsed.data.fileName, 'study-photo.png');
        }
        cleanBase64 = decodedBuffer.toString('base64');
      }

      try {
        const draft = await questGenerator({
          mode,
          text: cleanedText,
          mimeType: normalizedMime,
          base64Data: cleanBase64,
          titleHint,
        });

        const fallbackBranch = detectBranchFromText(`${draft.title} ${draft.extractedText}`);
        const rawBranchName = (draft.branchName || '').trim();
        const resolvedBranchName =
          rawBranchName && rawBranchName.toLowerCase() !== 'all'
            ? rawBranchName
            : fallbackBranch.name;
        const resolvedSlug =
          resolvedBranchName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || fallbackBranch.slug;
        const resolvedIcon = draft.branchIcon ?? fallbackBranch.icon;

        let targetBranch = schoolBranches.find(
          (b) =>
            b.slug === resolvedSlug ||
            b.name.toLowerCase() === resolvedBranchName.toLowerCase(),
        );
        if (!targetBranch) {
          const newBranchId = `br-${resolvedSlug}-${crypto.randomUUID().slice(0, 4)}`;
          targetBranch = {
            id: newBranchId,
            schoolId: actor.schoolId,
            name: resolvedBranchName,
            slug: resolvedSlug,
            icon: resolvedIcon,
            order: schoolBranches.length,
          };
          db.branches.set(newBranchId, targetBranch);
        }
        const resolvedBranchId = targetBranch.id;

        const now = new Date().toISOString();
        const topicId = `top-upl-${crypto.randomUUID().slice(0, 8)}`;
        const questId = `qst-upl-${crypto.randomUUID().slice(0, 8)}`;
        const decorationId = `dec-upl-${crypto.randomUUID().slice(0, 8)}`;
        const finalTitle = titleHint?.trim() || draft.title;

        const topic = {
          id: topicId,
          schoolId: actor.schoolId,
          branchId: resolvedBranchId,
          title: finalTitle,
          sourceType: 'student-upload' as const,
          ownerId: actor.userId,
          visibility: 'private' as const,
          targetClasses: [] as string[],
          status: 'published' as const,
        };
        const decoration = {
          id: decorationId,
          schoolId: actor.schoolId,
          name: draft.decorationName,
          branchId: resolvedBranchId,
          topicId,
          descriptor: `Earned by completing ${finalTitle}.`,
          rarity: 'standard' as const,
          proceduralSpec: {
            branchMotif: targetBranch.slug,
            topicKeyword: finalTitle.toLowerCase().slice(0, 24),
            seed: Math.floor(Math.random() * 9000) + 1000,
          },
        };
        const concepts = draft.questions.map((item, idx) => ({
          id: `c-${crypto.randomUUID().slice(0, 6)}-${idx}`,
          title: item.conceptTitle,
          summary: item.conceptSummary,
          sourceQuote: item.sourceQuote,
          order: idx,
        }));
        const questions = draft.questions.map((item, idx) => ({
          id: `qn-${crypto.randomUUID().slice(0, 6)}-${idx}`,
          conceptId: concepts[idx].id,
          prompt: item.prompt,
          options: item.options,
          correctOptionId: item.correctOptionId,
          explanation: item.explanation,
          difficulty: Math.min(5, Math.max(1, 1 + Math.floor(idx / 3))),
          sourceQuote: item.sourceQuote,
        }));
        const quest = {
          id: questId,
          schoolId: actor.schoolId,
          topicId,
          branchId: resolvedBranchId,
          version: 1,
          title: finalTitle,
          locale: 'en',
          concepts,
          questions,
          themeTags: ['island'],
          primaryTheme: 'island',
          keysRequired: questions.length,
          decorationId,
        };

        db.topics.set(topicId, topic);
        db.decorations.set(decorationId, decoration);
        db.quests.set(questId, quest);

        let uploadRecord = null;
        if (mode !== 'text' && decodedBuffer) {
          const uploadId = `upl-${crypto.randomUUID().slice(0, 8)}`;
          const ext =
            mode === 'pdf'
              ? 'pdf'
              : normalizedMime === 'image/jpeg'
                ? 'jpg'
                : normalizedMime === 'image/webp'
                  ? 'webp'
                  : 'png';
          uploadRecord = {
            id: uploadId,
            schoolId: actor.schoolId,
            ownerId: actor.userId,
            kind: mode,
            fileName: safeFileName,
            questId,
            objectPath: `${actor.schoolId}/${uploadId}.${ext}`,
            hash: crypto.createHash('sha256').update(decodedBuffer).digest('hex'),
            status: 'extracted' as const,
            extractedText: draft.extractedText,
            branchId: resolvedBranchId,
            createdAt: now,
          };
          db.uploads.set(uploadId, uploadRecord);
        }

        appendAuditLog(db, {
          schoolId: actor.schoolId,
          actorId: actor.userId,
          actorRole: actor.role,
          eventType: 'STUDENT_UPLOAD_QUEST_CREATED',
          targetType: 'quest',
          targetId: questId,
          metadata: { sourceMode: mode },
        });

        res.status(201).json({
          branch: targetBranch,
          quest,
          decoration,
          upload: uploadRecord,
          extractedText: draft.extractedText,
        });
      } catch (err) {
        if (err instanceof GeminiQuestError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        res.status(500).json({ error: 'Could not generate a quest right now. Please try again.' });
      }
    },
  );

  app.get('/api/students/:userId/awards', requireAuth, requirePasswordCurrent, (req: AuthedRequest, res) => {
    const targetId = req.params.userId;
    const targetProfile = db.studentProfiles.get(targetId);
    if (!targetProfile || !canReadStudentProfile(req.actor!, targetProfile)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const items = [...db.awards.values()].filter(
      (a) => a.studentId === targetId && canReadAward(req.actor!, a, targetProfile),
    );
    res.json({ awards: items });
  });

  const CompleteQuestSchema = z.object({
    questId: z.string().min(1).max(120),
    answeredQuestionIds: z.array(z.string().min(1)).min(1).max(20),
  });

  app.post(
    '/api/students/:userId/progress/complete',
    requireAuth,
    requirePasswordCurrent,
    (req: AuthedRequest, res: Response) => {
      const actor = req.actor!;
      const targetId = req.params.userId;
      if (actor.role !== 'student' || actor.userId !== targetId) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const parsed = CompleteQuestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid completion payload.' });
        return;
      }
      const quest = db.quests.get(parsed.data.questId);
      const topic = quest ? db.topics.get(quest.topicId) : undefined;
      if (!quest || !topic || !canReadQuest(actor, quest, topic)) {
        res.status(404).json({ error: 'Quest not found.' });
        return;
      }
      const uniqueAnswered = new Set(parsed.data.answeredQuestionIds);
      const validAnswered = quest.questions
        .map((q) => q.id)
        .filter((id) => uniqueAnswered.has(id));
      if (validAnswered.length < quest.questions.length) {
        res.status(400).json({
          error: 'Answer all questions correctly to unlock the chest and earn the decoration.',
        });
        return;
      }

      const now = new Date().toISOString();
      const progKey = `${actor.userId}::${quest.id}`;
      const existingProgress = db.progress.get(progKey);
      const progressRecord = {
        studentId: actor.userId,
        schoolId: actor.schoolId,
        questId: quest.id,
        questVersion: quest.version,
        keysEarned: quest.questions.length,
        answeredCorrectly: validAnswered,
        attempts: existingProgress?.attempts ?? [],
        completedAt: existingProgress?.completedAt ?? now,
        decorationAwarded: true,
      };
      db.progress.set(progKey, progressRecord);

      let awardRecord = [...db.awards.values()].find(
        (a) => a.studentId === actor.userId && a.decorationId === quest.decorationId,
      );
      if (!awardRecord) {
        const awardId = `awd-${crypto.randomUUID().slice(0, 8)}`;
        awardRecord = {
          id: awardId,
          schoolId: actor.schoolId,
          studentId: actor.userId,
          decorationId: quest.decorationId,
          topicId: quest.topicId,
          earnedAt: now,
        };
        db.awards.set(awardId, awardRecord);
        appendAuditLog(db, {
          schoolId: actor.schoolId,
          actorId: actor.userId,
          actorRole: actor.role,
          eventType: 'QUEST_COMPLETED_AWARD',
          targetType: 'decoration',
          targetId: quest.decorationId,
          metadata: { questId: quest.id },
        });
      }

      res.json({ progress: progressRecord, award: awardRecord });
    },
  );

  // --- Staff routes (school-scoped + teacher assigned-class restricted) ---
  app.get('/api/admin/students', requireAuth, requireStaff, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const classFilter =
      typeof req.query.className === 'string' ? req.query.className.trim().toLowerCase() : '';
    const sectionFilter =
      typeof req.query.section === 'string' ? req.query.section.trim().toLowerCase() : '';

    const list = [...db.studentProfiles.values()]
      .filter((p) => {
        if (!canReadStudentProfile(actor, p)) return false;
        if (classFilter && p.className.toLowerCase() !== classFilter) return false;
        if (sectionFilter && p.section.toLowerCase() !== sectionFilter) return false;
        return true;
      })
      .map((profile) => {
        const user = db.users.get(profile.userId);
        return {
          profile,
          identifier: user?.identifier ?? '',
          createdAt: user?.createdAt ?? '',
        };
      });
    res.json({ students: list });
  });

  app.post('/api/admin/students', requireAuth, requireStaff, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    if (!canManageRoster(actor, actor.schoolId)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const parsed = StudentRegistrationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid student details.' });
      return;
    }
    if (!teacherAssignedToClass(actor, parsed.data.className, parsed.data.section)) {
      res.status(403).json({ error: 'You are not assigned to that class and section.' });
      return;
    }
    const created = registerStudentInDb(db, actor.schoolId, parsed.data, actor.userId);
    if (!created.ok) {
      res.status(409).json({ error: created.error });
      return;
    }
    appendAuditLog(db, {
      schoolId: actor.schoolId,
      actorId: actor.userId,
      actorRole: actor.role,
      eventType: 'STUDENT_CREATED',
      targetType: 'student',
      targetId: created.user.id,
      metadata: { consentGranted: Boolean(parsed.data.consentGranted) },
    });
    res.status(201).json(created);
  });

  // Bulk CSV Import (preview & commit)
  app.post('/api/admin/students/import', requireAuth, requireStaff, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const parsed = CsvImportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid CSV import payload.' });
      return;
    }

    const existingRolls = new Set<string>();
    for (const p of db.studentProfiles.values()) {
      if (p.schoolId === actor.schoolId) {
        existingRolls.add(uniqueRollNumberKey(p.className, p.section, p.rollNumber));
      }
    }
    const existingUsers = new Set<string>(db.usersByIdentifier.keys());
    const preview = parseAndValidateStudentCsv(
      parsed.data.csvText,
      existingRolls,
      existingUsers,
    );

    if (!parsed.data.commit) {
      res.json({ mode: 'preview', ...preview });
      return;
    }

    const created: Array<{ username: string; name: string; temporaryPassword: string; className: string; section: string; rollNumber: string }> = [];
    const commitErrors = [...preview.errors];

    for (const row of preview.validRows) {
      if (!teacherAssignedToClass(actor, row.className, row.section)) {
        commitErrors.push({
          rowNumber: row.rowNumber,
          error: `Not assigned to Class ${row.className} Section ${row.section}.`,
        });
        continue;
      }
      const tempPass = `Tmp${crypto.randomBytes(4).toString('hex')}9`;
      const result = registerStudentInDb(
        db,
        actor.schoolId,
        {
          name: row.name,
          identifier: row.username,
          className: row.className,
          section: row.section,
          rollNumber: row.rollNumber,
          password: tempPass,
          consentGranted: parsed.data.consentGrantedByDefault,
        },
        actor.userId,
      );
      if (result.ok) {
        created.push({
          username: row.username,
          name: row.name,
          temporaryPassword: tempPass,
          className: row.className,
          section: row.section,
          rollNumber: row.rollNumber,
        });
      } else {
        commitErrors.push({ rowNumber: row.rowNumber, error: result.error });
      }
    }

    appendAuditLog(db, {
      schoolId: actor.schoolId,
      actorId: actor.userId,
      actorRole: actor.role,
      eventType: 'BULK_IMPORT_STUDENTS',
      metadata: {
        createdCount: created.length,
        errorCount: commitErrors.length,
      },
    });

    res.status(created.length > 0 ? 201 : 400).json({
      mode: 'commit',
      created,
      errors: commitErrors,
      totalRows: preview.totalRows,
    });
  });

  app.post(
    '/api/admin/students/:userId/reset-password',
    requireAuth,
    requireStaff,
    (req: AuthedRequest, res) => {
      const actor = req.actor!;
      const profile = db.studentProfiles.get(req.params.userId);
      const targetUser = db.users.get(req.params.userId);
      if (!profile || !targetUser || !canReadStudentProfile(actor, profile)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const parsed = ResetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password.' });
        return;
      }
      targetUser.passwordHash = hashPasswordScrypt(parsed.data.newPassword);
      targetUser.mustChangePassword = true;
      profile.mustChangePassword = true;
      revokeAllUserSessions(targetUser.id);

      appendAuditLog(db, {
        schoolId: actor.schoolId,
        actorId: actor.userId,
        actorRole: actor.role,
        eventType: 'PASSWORD_RESET_ADMIN',
        targetType: 'student',
        targetId: targetUser.id,
      });
      res.json({ ok: true });
    },
  );

  // --- Super Admin only: Consent, Data Export, Hard Delete, Audit Log ---
  app.post(
    '/api/admin/students/:userId/consent',
    requireAuth,
    requireSuperAdmin,
    (req: AuthedRequest, res) => {
      const actor = req.actor!;
      const profile = db.studentProfiles.get(req.params.userId);
      const user = db.users.get(req.params.userId);
      if (!profile || !user || !canManageConsent(actor, profile.schoolId)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const parsed = ConsentActionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid consent payload.' });
        return;
      }
      const now = new Date().toISOString();
      if (parsed.data.action === 'grant') {
        profile.consentStatus = 'granted';
        profile.active = true;
        user.active = true;
        db.consentRecords.set(`cns-${user.id}`, {
          id: `cns-${user.id}`,
          schoolId: actor.schoolId,
          studentId: user.id,
          guardianReference: parsed.data.guardianReference || 'SCHOOL-VERIFIED',
          policyVersion: POLICY_VERSION,
          grantedAt: now,
          recordedBy: actor.userId,
        });
      } else {
        profile.consentStatus = 'withdrawn';
        profile.active = false;
        user.active = false;
        revokeAllUserSessions(user.id);
        const rec = db.consentRecords.get(`cns-${user.id}`);
        if (rec) rec.withdrawnAt = now;
      }
      appendAuditLog(db, {
        schoolId: actor.schoolId,
        actorId: actor.userId,
        actorRole: actor.role,
        eventType:
          parsed.data.action === 'grant' ? 'CONSENT_GRANTED' : 'CONSENT_WITHDRAWN',
        targetType: 'student',
        targetId: user.id,
      });
      res.json({ ok: true, consentStatus: profile.consentStatus, active: profile.active });
    },
  );

  app.get(
    '/api/admin/students/:userId/export',
    requireAuth,
    requireSuperAdmin,
    (req: AuthedRequest, res) => {
      const actor = req.actor!;
      const profile = db.studentProfiles.get(req.params.userId);
      if (!profile || !canExportOrDeleteStudent(actor, profile.schoolId)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const progress = [...db.progress.values()].filter((p) => p.studentId === profile.userId);
      const awards = [...db.awards.values()].filter((a) => a.studentId === profile.userId);
      const uploads = [...db.uploads.values()]
        .filter((u) => u.ownerId === profile.userId)
        .map(({ extractedText: _omit, ...meta }) => {
          void _omit;
          return meta;
        });

      appendAuditLog(db, {
        schoolId: actor.schoolId,
        actorId: actor.userId,
        actorRole: actor.role,
        eventType: 'STUDENT_DATA_EXPORTED',
        targetType: 'student',
        targetId: profile.userId,
      });

      if (req.query.format === 'csv') {
        const header = ['name', 'class', 'section', 'rollNumber', 'consentStatus', 'completedQuests', 'awardsCount'].join(',');
        const row = [
          profile.name,
          profile.className,
          profile.section,
          profile.rollNumber,
          profile.consentStatus,
          progress.filter((p) => Boolean(p.completedAt)).length,
          awards.length,
        ]
          .map(escapeCsvExportCell)
          .join(',');
        res.type('text/csv').send(`${header}\n${row}\n`);
        return;
      }

      res.json({ profile, progress, awards, uploads });
    },
  );

  app.delete(
    '/api/admin/students/:userId',
    requireAuth,
    requireSuperAdmin,
    (req: AuthedRequest, res) => {
      const actor = req.actor!;
      const profile = db.studentProfiles.get(req.params.userId);
      if (!profile || !canExportOrDeleteStudent(actor, profile.schoolId)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      revokeAllUserSessions(profile.userId);
      deleteStudentCascade(db, actor.schoolId, profile.userId);

      appendAuditLog(db, {
        schoolId: actor.schoolId,
        actorId: actor.userId,
        actorRole: actor.role,
        eventType: 'STUDENT_DELETED_CASCADE',
        targetType: 'student',
        targetId: profile.userId,
      });
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/admin/audit-log',
    requireAuth,
    requireSuperAdmin,
    (req: AuthedRequest, res) => {
      const actor = req.actor!;
      if (!canViewAuditLog(actor, actor.schoolId)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }
      const entries = db.auditLog
        .filter((e) => e.schoolId === actor.schoolId)
        .slice(-100)
        .reverse();
      res.json({ entries });
    },
  );

  return { app, db };
}
