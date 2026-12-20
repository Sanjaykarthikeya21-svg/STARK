import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApiApp } from '../../server/createApp';
import {
  canReadAward,
  canReadQuestProgress,
  canReadStudentProfile,
  canReadUpload,
  canViewAuditLog,
  canWriteQuestProgress,
} from '../../server/accessControl';
import { isRetryableGeminiError } from '../../server/geminiQuest';
import {
  SESSION_IDLE_TIMEOUT_MS,
  SHARED_IDLE_TIMEOUT_MS,
  checkLoginRateLimit,
  clearAllSessionsForTest,
  createSession,
  hashPasswordScrypt,
  makeRateLimitKey,
  recordLoginFailure,
  resolveSession,
  verifyPasswordScrypt,
} from '../../server/security';
import {
  SCHOOL_ALPHA_ID,
  SCHOOL_BETA_ID,
  createSeededDatabase,
  type DevDatabase,
} from '../../server/seedData';
import { generateTotpCode } from '../../server/totp';
import { escapeCsvExportCell } from '../utils/csvImport';
import { NEUTRAL_AUTH_ERROR } from '../schemas/domain';
import {
  hashPasswordPBKDF2,
  verifyPasswordPBKDF2,
} from '../auth/webCryptoHash';

let server: http.Server;
let baseUrl = '';
let db: DevDatabase;
const ADMIN_PASS = process.env.DEMO_ADMIN_PASSWORD || 'AdminQuest!2089';
const STUDENT_PASS = process.env.DEMO_STUDENT_PASSWORD || 'LearnQuest!2089';

beforeAll(async () => {
  const created = createApiApp(createSeededDatabase());
  db = created.db;
  await new Promise<void>((resolve) => {
    server = created.app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(() => {
  clearAllSessionsForTest();
});

async function apiJson(
  path: string,
  options?: { method?: string; token?: string; body?: unknown },
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options?.token) headers.Authorization = `Bearer ${options.token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { rawText: text };
  }
  return { status: res.status, data, headers: res.headers };
}

async function loginStaffWithMfa(identifier: string, userId: string): Promise<string> {
  const step1 = await apiJson('/api/auth/login/admin', {
    method: 'POST',
    body: { identifier, password: ADMIN_PASS },
  });
  expect(step1.status).toBe(200);
  expect(step1.data.mfaRequired).toBe(true);
  expect(step1.data.token).toBeUndefined();
  const user = db.users.get(userId)!;
  const code = generateTotpCode(user.mfaSecret!);
  const step2 = await apiJson('/api/auth/login/admin/mfa', {
    method: 'POST',
    body: { challengeToken: step1.data.challengeToken, totpCode: code },
  });
  expect(step2.status).toBe(200);
  return step2.data.token as string;
}

describe('Password hashing (server scrypt + client WebCrypto PBKDF2)', () => {
  it('hashes with unique random salts and verifies cleanly via scrypt', () => {
    const h1 = hashPasswordScrypt('SamplePass!123');
    const h2 = hashPasswordScrypt('SamplePass!123');
    expect(h1).not.toBe(h2);
    expect(h1.startsWith('scrypt$')).toBe(true);
    expect(verifyPasswordScrypt('SamplePass!123', h1)).toBe(true);
    expect(verifyPasswordScrypt('WrongPass!123', h1)).toBe(false);
  });

  it('hashes and verifies cleanly via WebCrypto PBKDF2', async () => {
    const h = await hashPasswordPBKDF2('OfflinePass!456');
    expect(h.startsWith('pbkdf2$')).toBe(true);
    expect(await verifyPasswordPBKDF2('OfflinePass!456', h)).toBe(true);
    expect(await verifyPasswordPBKDF2('WrongPass!456', h)).toBe(false);
  });
});

describe('Strict role-separated login, mandatory staff MFA & neutral errors', () => {
  it('rejects student credentials on /api/auth/login/admin with neutral error', async () => {
    const res = await apiJson('/api/auth/login/admin', {
      method: 'POST',
      body: { identifier: 'aarav.patel', password: STUDENT_PASS },
    });
    expect(res.status).toBe(401);
    expect(res.data.error).toBe(NEUTRAL_AUTH_ERROR);
  });

  it('rejects staff credentials on /api/auth/login/student with neutral error', async () => {
    const res = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'admin@stark2k89.local', password: ADMIN_PASS },
    });
    expect(res.status).toBe(401);
    expect(res.data.error).toBe(NEUTRAL_AUTH_ERROR);
  });

  it('blocks staff from receiving a session without a valid TOTP code', async () => {
    const step1 = await apiJson('/api/auth/login/admin', {
      method: 'POST',
      body: { identifier: 'admin@stark2k89.local', password: ADMIN_PASS },
    });
    expect(step1.status).toBe(200);
    expect(step1.data.mfaRequired).toBe(true);
    expect(step1.data.token).toBeUndefined();

    const badMfa = await apiJson('/api/auth/login/admin/mfa', {
      method: 'POST',
      body: { challengeToken: step1.data.challengeToken, totpCode: '000000' },
    });
    expect(badMfa.status).toBe(401);
    expect(badMfa.data.error).toBe(NEUTRAL_AUTH_ERROR);
  });

  it('rejects missing accounts with the exact same neutral error', async () => {
    const res = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'no.such.user', password: 'WrongPassword1!' },
    });
    expect(res.status).toBe(401);
    expect(res.data.error).toBe(NEUTRAL_AUTH_ERROR);
  });

  it('enforces forced password change before a new student can read data', async () => {
    const kabirLogin = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'kabir.sen', password: STUDENT_PASS },
    });
    expect(kabirLogin.status).toBe(200);
    const kabirToken = kabirLogin.data.token as string;

    const blocked = await apiJson('/api/branches', { token: kabirToken });
    expect(blocked.status).toBe(403);
    expect(blocked.data.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const changed = await apiJson('/api/auth/change-password', {
      method: 'POST',
      token: kabirToken,
      body: {
        currentPassword: STUDENT_PASS,
        newPassword: 'NewStrongStudent!2089',
      },
    });
    expect(changed.status).toBe(200);

    const allowed = await apiJson('/api/branches', { token: kabirToken });
    expect(allowed.status).toBe(200);
  });
});

describe('Multi-tenant RBAC, teacher class scope, consent & RLS', () => {
  it('blocks unauthenticated access to protected routes', async () => {
    expect((await apiJson('/api/branches')).status).toBe(401);
    expect((await apiJson('/api/admin/students')).status).toBe(401);
    expect((await apiJson('/api/students/usr-stu-1/profile')).status).toBe(401);
  });

  it('prevents a student from reading another student profile, progress, uploads, or awards', async () => {
    const meeraLogin = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'meera.nair', password: STUDENT_PASS },
    });
    expect(meeraLogin.status).toBe(200);
    const meeraToken = meeraLogin.data.token as string;

    expect(
      (await apiJson('/api/students/usr-stu-2/profile', { token: meeraToken })).status,
    ).toBe(200);
    expect(
      (await apiJson('/api/students/usr-stu-1/profile', { token: meeraToken })).status,
    ).toBe(403);
    expect(
      (await apiJson('/api/students/usr-stu-1/progress', { token: meeraToken })).status,
    ).toBe(403);
    expect(
      (await apiJson('/api/students/usr-stu-1/uploads', { token: meeraToken })).status,
    ).toBe(403);
    expect(
      (await apiJson('/api/students/usr-stu-1/awards', { token: meeraToken })).status,
    ).toBe(403);
    expect(
      (await apiJson('/api/admin/students', { token: meeraToken })).status,
    ).toBe(403);
  });

  it('restricts teacher strictly to assigned classes (8-A) and denies audit log', async () => {
    const teacherToken = await loginStaffWithMfa(
      'teacher.8a@stark2k89.local',
      'usr-teacher-1',
    );
    // Allowed: 8-A student (aarav.patel)
    expect(
      (await apiJson('/api/students/usr-stu-1/profile', { token: teacherToken })).status,
    ).toBe(200);
    // Denied: 8-B student (kabir.sen)
    expect(
      (await apiJson('/api/students/usr-stu-3/profile', { token: teacherToken })).status,
    ).toBe(403);
    // Denied: cross-school student (zoya.khan in school-beta)
    expect(
      (await apiJson('/api/students/usr-stu-beta/profile', { token: teacherToken })).status,
    ).toBe(403);
    // Denied: super_admin-only audit log
    expect(
      (await apiJson('/api/admin/audit-log', { token: teacherToken })).status,
    ).toBe(403);
  });

  it('isolates school-beta super_admin from school-alpha records', async () => {
    const betaAdminToken = await loginStaffWithMfa(
      'admin@beta-school.local',
      'usr-admin-beta',
    );
    expect(
      (await apiJson('/api/students/usr-stu-1/profile', { token: betaAdminToken })).status,
    ).toBe(403);
    const betaRoster = await apiJson('/api/admin/students', { token: betaAdminToken });
    expect(betaRoster.status).toBe(200);
    const students = betaRoster.data.students as Array<{ profile: { schoolId: string } }>;
    expect(students.every((s) => s.profile.schoolId === SCHOOL_BETA_ID)).toBe(true);
  });

  it('enforces unique roll number per class+section and blocks login until consent granted', async () => {
    const adminToken = await loginStaffWithMfa('admin@stark2k89.local', 'usr-admin-1');

    const dup = await apiJson('/api/admin/students', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Riya Verma',
        identifier: 'riya.verma',
        className: '8',
        section: 'A',
        rollNumber: '101',
        password: 'ValidPassword!99',
      },
    });
    expect(dup.status).toBe(409);

    const ok = await apiJson('/api/admin/students', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Riya Verma',
        identifier: 'riya.verma',
        className: '8',
        section: 'C',
        rollNumber: '101',
        password: 'ValidPassword!99',
        consentGranted: false,
      },
    });
    expect(ok.status).toBe(201);
    const riyaId = (ok.data.user as { id: string }).id;

    // Login MUST fail while consent is pending
    const blockedLogin = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'riya.verma', password: 'ValidPassword!99' },
    });
    expect(blockedLogin.status).toBe(401);

    // Grant consent -> login now succeeds
    const grant = await apiJson(`/api/admin/students/${riyaId}/consent`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'grant', guardianReference: 'FORM-8C-101' },
    });
    expect(grant.status).toBe(200);
    const allowedLogin = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'riya.verma', password: 'ValidPassword!99' },
    });
    expect(allowedLogin.status).toBe(200);

    // Withdraw consent -> account immediately locked
    const withdraw = await apiJson(`/api/admin/students/${riyaId}/consent`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'withdraw' },
    });
    expect(withdraw.status).toBe(200);
    const lockedLogin = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'riya.verma', password: 'ValidPassword!99' },
    });
    expect(lockedLogin.status).toBe(401);
  });

  it('imports 40 students via CSV with preview validation and neutralizes formula injection on export', async () => {
    const adminToken = await loginStaffWithMfa('admin@stark2k89.local', 'usr-admin-1');
    const lines = ['name,class,section,rollNumber,username'];
    for (let i = 1; i <= 40; i += 1) {
      lines.push(`Student ${i},9,D,${200 + i},stu9d.${200 + i}`);
    }
    // Add one invalid duplicate row to test row-by-row error reporting
    lines.push('Duplicate Kid,9,D,201,stu9d.dup');

    const preview = await apiJson('/api/admin/students/import', {
      method: 'POST',
      token: adminToken,
      body: { csvText: lines.join('\n'), commit: false },
    });
    expect(preview.status).toBe(200);
    expect((preview.data.validRows as unknown[]).length).toBe(40);
    expect((preview.data.errors as unknown[]).length).toBe(1);

    const commit = await apiJson('/api/admin/students/import', {
      method: 'POST',
      token: adminToken,
      body: { csvText: lines.join('\n'), commit: true, consentGrantedByDefault: false },
    });
    expect(commit.status).toBe(201);
    expect((commit.data.created as unknown[]).length).toBe(40);

    // Formula neutralization helper check
    expect(escapeCsvExportCell('=HYPERLINK("http://evil")')).toBe(
      `"'=HYPERLINK(""http://evil"")"`,
    );
    expect(escapeCsvExportCell('+cmd|calc')).toBe("'+cmd|calc");
  });

  it('supports student export, cascading hard delete, and append-only audit log', async () => {
    const adminToken = await loginStaffWithMfa('admin@stark2k89.local', 'usr-admin-1');
    const created = await apiJson('/api/admin/students', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Delete Test',
        identifier: 'delete.me',
        className: '7',
        section: 'A',
        rollNumber: '909',
        password: 'ValidPassword!99',
        consentGranted: true,
      },
    });
    expect(created.status).toBe(201);
    const id = (created.data.user as { id: string }).id;

    const exported = await apiJson(`/api/admin/students/${id}/export`, {
      token: adminToken,
    });
    expect(exported.status).toBe(200);
    expect((exported.data.profile as { userId: string }).userId).toBe(id);

    const deleted = await apiJson(`/api/admin/students/${id}`, {
      method: 'DELETE',
      token: adminToken,
    });
    expect(deleted.status).toBe(200);
    expect(db.users.has(id)).toBe(false);
    expect(db.studentProfiles.has(id)).toBe(false);
    expect(db.consentRecords.has(`cns-${id}`)).toBe(false);

    const audit = await apiJson('/api/admin/audit-log', { token: adminToken });
    expect(audit.status).toBe(200);
    const entries = audit.data.entries as Array<{ eventType: string; targetId?: string }>;
    expect(
      entries.some((e) => e.eventType === 'STUDENT_DELETED_CASCADE' && e.targetId === id),
    ).toBe(true);
  });

  it('denies cross-school access and prevents staff from writing student progress', () => {
    const otherSchoolAdmin = {
      userId: 'usr-admin-other',
      schoolId: 'school-other',
      role: 'super_admin' as const,
    };
    const sameSchoolAdmin = {
      userId: 'usr-admin-1',
      schoolId: SCHOOL_ALPHA_ID,
      role: 'super_admin' as const,
    };
    const teacher = {
      userId: 'usr-teacher-1',
      schoolId: SCHOOL_ALPHA_ID,
      role: 'teacher' as const,
      assignedClasses: ['8-A'],
    };
    const studentProfile = {
      userId: 'usr-stu-1',
      schoolId: SCHOOL_ALPHA_ID,
      name: 'Aarav',
      className: '8',
      section: 'A',
      rollNumber: '101',
      avatarSeed: 'seed',
      consentStatus: 'granted' as const,
      active: true,
      mustChangePassword: false,
    };
    const progress = {
      studentId: 'usr-stu-1',
      schoolId: SCHOOL_ALPHA_ID,
      questId: 'qst-1',
      questVersion: 1,
      keysEarned: 1,
      answeredCorrectly: ['q1'],
      attempts: [],
      decorationAwarded: false,
    };
    const upload = {
      id: 'u1',
      schoolId: SCHOOL_ALPHA_ID,
      ownerId: 'usr-stu-1',
      kind: 'pdf' as const,
      objectPath: `${SCHOOL_ALPHA_ID}/test-u1.pdf`,
      hash: '0123456789abcdef',
      status: 'extracted' as const,
      createdAt: new Date().toISOString(),
    };
    const award = {
      id: 'a1',
      schoolId: SCHOOL_ALPHA_ID,
      studentId: 'usr-stu-1',
      decorationId: 'd1',
      topicId: 't1',
      earnedAt: new Date().toISOString(),
    };

    expect(canReadStudentProfile(otherSchoolAdmin, studentProfile)).toBe(false);
    expect(canReadQuestProgress(otherSchoolAdmin, progress, studentProfile)).toBe(false);
    expect(canReadUpload(otherSchoolAdmin, upload, studentProfile)).toBe(false);
    expect(canReadAward(otherSchoolAdmin, award, studentProfile)).toBe(false);
    expect(canViewAuditLog(teacher, SCHOOL_ALPHA_ID)).toBe(false);
    expect(canViewAuditLog(sameSchoolAdmin, SCHOOL_ALPHA_ID)).toBe(true);
    expect(canWriteQuestProgress(sameSchoolAdmin, 'usr-stu-1', SCHOOL_ALPHA_ID)).toBe(false);
    expect(
      canWriteQuestProgress(
        { userId: 'usr-stu-1', schoolId: SCHOOL_ALPHA_ID, role: 'student' },
        'usr-stu-1',
        SCHOOL_ALPHA_ID,
      ),
    ).toBe(true);
  });
});

describe('Rate limiting, idle timeout, shared computer mode & logout everywhere', () => {
  it('applies exponential backoff after repeated login failures', () => {
    const key = makeRateLimitKey('127.0.0.1', 'student', 'aarav.patel');
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i += 1) {
      recordLoginFailure(key, t0);
    }
    const blocked = checkLoginRateLimit(key, t0 + 100);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    const allowedLater = checkLoginRateLimit(key, t0 + 5_000);
    expect(allowedLater.allowed).toBe(true);
  });

  it('invalidates sessions once normal or shared-computer idle timeout elapses', () => {
    const t0 = 1_000_000;
    const normal = createSession('usr-stu-1', SCHOOL_ALPHA_ID, 'student', { now: t0 });
    expect(resolveSession(normal.rawToken, t0 + 1000)).not.toBeNull();
    expect(
      resolveSession(normal.rawToken, t0 + 1000 + SESSION_IDLE_TIMEOUT_MS + 10),
    ).toBeNull();

    const shared = createSession('usr-stu-1', SCHOOL_ALPHA_ID, 'student', {
      sharedComputer: true,
      now: t0,
    });
    expect(resolveSession(shared.rawToken, t0 + 1000)).not.toBeNull();
    expect(
      resolveSession(shared.rawToken, t0 + 1000 + SHARED_IDLE_TIMEOUT_MS + 10),
    ).toBeNull();
  });

  it('revokes every active session on logout-everywhere', async () => {
    const s1 = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'aarav.patel', password: STUDENT_PASS },
    });
    const s2 = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'aarav.patel', password: STUDENT_PASS },
    });
    const t1 = s1.data.token as string;
    const t2 = s2.data.token as string;

    expect((await apiJson('/api/branches', { token: t2 })).status).toBe(200);
    const out = await apiJson('/api/auth/logout-everywhere', {
      method: 'POST',
      token: t1,
    });
    expect(out.status).toBe(200);
    expect((await apiJson('/api/branches', { token: t1 })).status).toBe(401);
    expect((await apiJson('/api/branches', { token: t2 })).status).toBe(401);
  });

  it('prevents MFA step 2 from downgrading sharedComputer mode and locks challenge after 5 bad codes', async () => {
    const step1 = await apiJson('/api/auth/login/admin', {
      method: 'POST',
      body: {
        identifier: 'admin@stark2k89.local',
        password: ADMIN_PASS,
        sharedComputer: true,
      },
    });
    expect(step1.status).toBe(200);
    const admin = db.users.get('usr-admin-1')!;
    const validCode = generateTotpCode(admin.mfaSecret!);
    const step2 = await apiJson('/api/auth/login/admin/mfa', {
      method: 'POST',
      body: {
        challengeToken: step1.data.challengeToken,
        totpCode: validCode,
        sharedComputer: false, // attempt to downgrade
      },
    });
    expect(step2.status).toBe(200);
    expect(step2.data.sharedComputer).toBe(true);
    expect(step2.data.idleTimeoutMinutes).toBe(5);

    // Separate challenge exhausted after 5 wrong attempts even if valid code sent on 6th
    const c2 = await apiJson('/api/auth/login/admin', {
      method: 'POST',
      body: { identifier: 'teacher.8a@stark2k89.local', password: ADMIN_PASS },
    });
    const teacher = db.users.get('usr-teacher-1')!;
    const challengeToken = c2.data.challengeToken as string;
    for (let i = 0; i < 5; i += 1) {
      const fail = await apiJson('/api/auth/login/admin/mfa', {
        method: 'POST',
        body: { challengeToken, totpCode: '000000' },
      });
      expect([401, 429]).toContain(fail.status);
    }
    const afterLock = await apiJson('/api/auth/login/admin/mfa', {
      method: 'POST',
      body: { challengeToken, totpCode: generateTotpCode(teacher.mfaSecret!) },
    });
    expect([401, 429]).toContain(afterLock.status);
  });

  it('revokes other active sessions when a student changes their password', async () => {
    const s1 = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'aarav.patel', password: STUDENT_PASS },
    });
    const s2 = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'aarav.patel', password: STUDENT_PASS },
    });
    const t1 = s1.data.token as string;
    const t2 = s2.data.token as string;

    const changed = await apiJson('/api/auth/change-password', {
      method: 'POST',
      token: t1,
      body: {
        currentPassword: STUDENT_PASS,
        newPassword: 'UpdatedPassword!2099',
      },
    });
    expect(changed.status).toBe(200);
    // Current session stays valid; other session is revoked immediately
    expect((await apiJson('/api/branches', { token: t1 })).status).toBe(200);
    expect((await apiJson('/api/branches', { token: t2 })).status).toBe(401);
  });

  it('preserves explicit CSV usernames, handles UTF-8 BOM, and returns 400 when commit creates zero rows', async () => {
    const adminToken = await loginStaffWithMfa('admin@stark2k89.local', 'usr-admin-1');
    const bomCsv = '\uFEFFname,class,section,rollNumber,username\nAnanya Roy,10,A,501,ananya.custom501\nBad User,10,A,502,ananya.custom501';
    const preview = await apiJson('/api/admin/students/import', {
      method: 'POST',
      token: adminToken,
      body: { csvText: bomCsv, commit: false },
    });
    expect(preview.status).toBe(200);
    const valid = preview.data.validRows as Array<{ username: string }>;
    expect(valid).toHaveLength(1);
    expect(valid[0].username).toBe('ananya.custom501');
    expect((preview.data.errors as unknown[]).length).toBe(1);

    const emptyCommit = await apiJson('/api/admin/students/import', {
      method: 'POST',
      token: adminToken,
      body: { csvText: 'name,class,section,rollNumber\nA,8,A,101', commit: true },
    });
    expect(emptyCommit.status).toBe(400);
  });
});

describe('Invite-code-gated student self-signup', () => {
  const ALPHA_INVITE = process.env.DEMO_ALPHA_INVITE_CODE || 'KAVERI-2089';

  it('rejects an invalid school invite code with 400', async () => {
    const res = await apiJson('/api/auth/signup/student', {
      method: 'POST',
      body: {
        inviteCode: 'WRONG-0000',
        name: 'Devika Rao',
        identifier: 'devika.rao',
        className: '8',
        section: 'C',
        rollNumber: '301',
        password: 'StrongPassword!9',
      },
    });
    expect(res.status).toBe(400);
  });

  it('rejects passwords containing the username or failing password policy', async () => {
    const containsUser = await apiJson('/api/auth/signup/student', {
      method: 'POST',
      body: {
        inviteCode: ALPHA_INVITE,
        name: 'Devika Rao',
        identifier: 'devika.rao',
        className: '8',
        section: 'C',
        rollNumber: '302',
        password: 'my-devika.rao-99',
      },
    });
    expect(containsUser.status).toBe(400);

    const weakPass = await apiJson('/api/auth/signup/student', {
      method: 'POST',
      body: {
        inviteCode: ALPHA_INVITE,
        name: 'Devika Rao',
        identifier: 'devika.rao',
        className: '8',
        section: 'C',
        rollNumber: '302',
        password: 'short',
      },
    });
    expect(weakPass.status).toBe(400);
  });

  it('creates a pending-consent student account, ignores spoofed role, blocks login until approved, and logs STUDENT_SELF_SIGNUP', async () => {
    const signup = await apiJson('/api/auth/signup/student', {
      method: 'POST',
      body: {
        inviteCode: ALPHA_INVITE,
        name: 'Nisha Kulkarni',
        identifier: 'nisha.kulkarni',
        className: '9',
        section: 'B',
        rollNumber: '401',
        password: 'StudyQuest!2099',
        role: 'super_admin',
      },
    });
    expect(signup.status).toBe(201);
    expect(signup.data.ok).toBe(true);
    expect(signup.data.pendingConsent).toBe(true);
    expect(signup.data.username).toBe('nisha.kulkarni');

    const createdUser = [...db.users.values()].find(
      (u) => u.identifier === 'nisha.kulkarni',
    );
    expect(createdUser).toBeDefined();
    expect(createdUser!.role).toBe('student');
    expect(createdUser!.active).toBe(false);
    expect(createdUser!.mustChangePassword).toBe(false);
    const createdProfile = db.studentProfiles.get(createdUser!.id)!;
    expect(createdProfile.consentStatus).toBe('pending');
    expect(createdProfile.active).toBe(false);
    expect(createdProfile.mustChangePassword).toBe(false);

    // Duplicate roll number in same class+section returns 409
    const dup = await apiJson('/api/auth/signup/student', {
      method: 'POST',
      body: {
        inviteCode: ALPHA_INVITE,
        name: 'Other Student',
        identifier: 'other.student401',
        className: '9',
        section: 'B',
        rollNumber: '401',
        password: 'OtherQuest!2099',
      },
    });
    expect(dup.status).toBe(409);

    // Login blocked until guardian consent is approved
    const blockedLogin = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'nisha.kulkarni', password: 'StudyQuest!2099' },
    });
    expect(blockedLogin.status).toBe(401);

    // Super admin approves consent and checks audit log
    const adminToken = await loginStaffWithMfa('admin@stark2k89.local', 'usr-admin-1');
    const grant = await apiJson(`/api/admin/students/${createdUser!.id}/consent`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'grant', guardianReference: 'SIGNUP-9B-401' },
    });
    expect(grant.status).toBe(200);

    const audit = await apiJson('/api/admin/audit-log', { token: adminToken });
    expect(audit.status).toBe(200);
    const entries = audit.data.entries as Array<{ eventType: string; targetId?: string }>;
    expect(
      entries.some(
        (e) => e.eventType === 'STUDENT_SELF_SIGNUP' && e.targetId === createdUser!.id,
      ),
    ).toBe(true);

    // Login succeeds immediately with no forced password change
    const login = await apiJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'nisha.kulkarni', password: 'StudyQuest!2099' },
    });
    expect(login.status).toBe(200);
    const studentToken = login.data.token as string;
    const branches = await apiJson('/api/branches', { token: studentToken });
    expect(branches.status).toBe(200);
  });
});

describe('Open login preview mode (allowAnyLogin: true)', () => {
  let openServer: http.Server;
  let openBaseUrl = '';

  beforeAll(async () => {
    const created = createApiApp(createSeededDatabase(), { allowAnyLogin: true });
    await new Promise<void>((resolve) => {
      openServer = created.app.listen(0, '127.0.0.1', () => {
        const addr = openServer.address() as AddressInfo;
        openBaseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      openServer.close((err) => (err ? reject(err) : resolve()));
    });
  });

  async function openJson(
    path: string,
    options?: { method?: string; token?: string; body?: unknown },
  ) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options?.token) headers.Authorization = `Bearer ${options.token}`;
    const res = await fetch(`${openBaseUrl}${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  }

  it('exposes openLoginMode true in demo-hint', async () => {
    const hint = await openJson('/api/auth/demo-hint');
    expect(hint.status).toBe(200);
    expect(hint.data.openLoginMode).toBe(true);
  });

  it('lets anyone sign in as a student with blank or arbitrary credentials', async () => {
    const blank = await openJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: '', password: '' },
    });
    expect(blank.status).toBe(200);
    const token = blank.data.token as string;
    expect((await openJson('/api/branches', { token })).status).toBe(200);
    expect((await openJson('/api/quests', { token })).status).toBe(200);

    const existingWrongPass = await openJson('/api/auth/login/student', {
      method: 'POST',
      body: { identifier: 'aarav.patel', password: 'literally-anything' },
    });
    expect(existingWrongPass.status).toBe(200);
    expect((existingWrongPass.data.user as { identifier: string }).identifier).toBe('aarav.patel');
  });

  it('lets anyone sign in to the educator console directly with arbitrary data', async () => {
    const res = await openJson('/api/auth/login/admin', {
      method: 'POST',
      body: { identifier: 'anyone', password: '123' },
    });
    expect(res.status).toBe(200);
    const token = res.data.token as string;
    expect((await openJson('/api/admin/students', { token })).status).toBe(200);
    expect((await openJson('/api/admin/audit-log', { token })).status).toBe(200);
  });

  it('auto-approves student signup with arbitrary data and returns a usable session immediately', async () => {
    const res = await openJson('/api/auth/signup/student', {
      method: 'POST',
      body: { name: 'Visitor', identifier: '', password: '1' },
    });
    expect(res.status).toBe(201);
    expect(res.data.ok).toBe(true);
    expect(res.data.pendingConsent).toBe(false);
    expect(typeof res.data.token).toBe('string');
    const token = res.data.token as string;
    expect((await openJson('/api/branches', { token })).status).toBe(200);
    expect((await openJson('/api/quests', { token })).status).toBe(200);
  });
});

describe('Student upload & paste quest generation', () => {
  let uplServer: http.Server;
  let uplBaseUrl = '';

  const stubDraft = {
    title: 'Cellular Respiration',
    branchName: 'Biology',
    branchIcon: 'leaf' as const,
    extractedText:
      'Cells convert glucose and oxygen into ATP energy inside mitochondria. Carbon dioxide is released as a byproduct of aerobic respiration.',
    decorationName: 'Mitochondria Crest',
    questions: [
      {
        conceptTitle: 'ATP Production',
        conceptSummary: 'Mitochondria release chemical energy stored in glucose.',
        prompt: 'Which organelle produces ATP during cellular respiration?',
        sourceQuote: 'Cells convert glucose and oxygen into ATP energy inside mitochondria.',
        explanation: 'Mitochondria carry out aerobic respiration to produce ATP.',
        correctOptionId: 'opt-a' as const,
        options: [
          { id: 'opt-a' as const, label: 'Mitochondria', detail: 'Site of aerobic ATP synthesis.' },
          { id: 'opt-b' as const, label: 'Cell wall', detail: 'Structural outer layer.', misconception: 'Cell walls provide rigidity, not ATP.' },
          { id: 'opt-c' as const, label: 'Vacuole', detail: 'Storage sac.', misconception: 'Vacuoles store water and nutrients.' },
          { id: 'opt-d' as const, label: 'Cuticle', detail: 'Waxy surface coat.', misconception: 'The cuticle reduces water loss.' },
        ],
      },
      {
        conceptTitle: 'Byproduct Gas',
        conceptSummary: 'Aerobic respiration releases carbon dioxide.',
        prompt: 'Which gas is released as a byproduct of aerobic respiration?',
        sourceQuote: 'Carbon dioxide is released as a byproduct of aerobic respiration.',
        explanation: 'Cells release carbon dioxide after breaking down glucose.',
        correctOptionId: 'opt-b' as const,
        options: [
          { id: 'opt-a' as const, label: 'Nitrogen gas', detail: 'Abundant air gas.', misconception: 'Nitrogen is not produced by respiration.' },
          { id: 'opt-b' as const, label: 'Carbon dioxide', detail: 'Released waste gas.' },
          { id: 'opt-c' as const, label: 'Helium gas', detail: 'Inert noble gas.', misconception: 'Cells do not produce helium.' },
          { id: 'opt-d' as const, label: 'Argon gas', detail: 'Trace air gas.', misconception: 'Argon does not participate in respiration.' },
        ],
      },
    ],
  };

  beforeAll(async () => {
    const created = createApiApp(createSeededDatabase(), {
      allowAnyLogin: true,
      questGenerator: async () => stubDraft,
    });
    await new Promise<void>((resolve) => {
      uplServer = created.app.listen(0, '127.0.0.1', () => {
        const addr = uplServer.address() as AddressInfo;
        uplBaseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      uplServer.close((err) => (err ? reject(err) : resolve()));
    });
  });

  async function uplJson(
    path: string,
    options?: { method?: string; token?: string; body?: unknown },
  ) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options?.token) headers.Authorization = `Bearer ${options.token}`;
    const res = await fetch(`${uplBaseUrl}${path}`, {
      method: options?.method ?? 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  }

  it('creates multi-question quests from pasted text, valid PDF, and valid PNG image and awards decorations only when all questions are answered', async () => {
    const signup = await uplJson('/api/auth/signup/student', {
      method: 'POST',
      body: { name: 'Maya', identifier: 'maya.upload', password: 'abc' },
    });
    expect(signup.status).toBe(201);
    const token = signup.data.token as string;
    const userId = (signup.data.user as { id: string }).id;

    // Cross-student write rejected
    const forbidden = await uplJson('/api/students/usr-stu-1/uploads/generate', {
      method: 'POST',
      token,
      body: { mode: 'text', text: stubDraft.extractedText },
    });
    expect(forbidden.status).toBe(403);

    // Too-short text rejected
    const tooShort = await uplJson(`/api/students/${userId}/uploads/generate`, {
      method: 'POST',
      token,
      body: { mode: 'text', text: 'tiny' },
    });
    expect(tooShort.status).toBe(400);

    // Valid text creates multi-question quest and automatically creates/files it under Biology
    const textRes = await uplJson(`/api/students/${userId}/uploads/generate`, {
      method: 'POST',
      token,
      body: { mode: 'text', text: stubDraft.extractedText },
    });
    expect(textRes.status).toBe(201);
    const createdBranch = textRes.data.branch as { id: string; name: string; slug: string };
    expect(createdBranch.name).toBe('Biology');
    expect(createdBranch.slug).toBe('biology');
    const createdQuest = textRes.data.quest as {
      id: string;
      title: string;
      branchId: string;
      decorationId: string;
      keysRequired: number;
      questions: Array<{ id: string }>;
    };
    expect(createdQuest.title).toBe(stubDraft.title);
    expect(createdQuest.branchId).toBe(createdBranch.id);
    expect(createdQuest.questions).toHaveLength(2);
    expect(createdQuest.keysRequired).toBe(2);

    // Partial completion cannot open chest or award decoration
    const partial = await uplJson(`/api/students/${userId}/progress/complete`, {
      method: 'POST',
      token,
      body: {
        questId: createdQuest.id,
        answeredQuestionIds: [createdQuest.questions[0].id],
      },
    });
    expect(partial.status).toBe(400);

    // Cross-student completion rejected
    const otherComplete = await uplJson('/api/students/usr-stu-1/progress/complete', {
      method: 'POST',
      token,
      body: {
        questId: createdQuest.id,
        answeredQuestionIds: createdQuest.questions.map((q) => q.id),
      },
    });
    expect(otherComplete.status).toBe(403);

    // Full completion awards decoration idempotently
    const done1 = await uplJson(`/api/students/${userId}/progress/complete`, {
      method: 'POST',
      token,
      body: {
        questId: createdQuest.id,
        answeredQuestionIds: createdQuest.questions.map((q) => q.id),
      },
    });
    expect(done1.status).toBe(200);
    expect((done1.data.progress as { decorationAwarded: boolean }).decorationAwarded).toBe(true);
    const award1 = done1.data.award as { id: string; decorationId: string };
    expect(award1.decorationId).toBe(createdQuest.decorationId);

    const done2 = await uplJson(`/api/students/${userId}/progress/complete`, {
      method: 'POST',
      token,
      body: {
        questId: createdQuest.id,
        answeredQuestionIds: createdQuest.questions.map((q) => q.id),
      },
    });
    expect(done2.status).toBe(200);
    expect((done2.data.award as { id: string }).id).toBe(award1.id);

    // Spoofed PDF magic bytes rejected
    const fakePdf = await uplJson(`/api/students/${userId}/uploads/generate`, {
      method: 'POST',
      token,
      body: {
        mode: 'pdf',
        fileName: 'notes.pdf',
        mimeType: 'application/pdf',
        base64Data: Buffer.from('not-really-a-pdf').toString('base64'),
      },
    });
    expect(fakePdf.status).toBe(400);

    // Valid PDF creates quest + upload record
    const validPdf = await uplJson(`/api/students/${userId}/uploads/generate`, {
      method: 'POST',
      token,
      body: {
        mode: 'pdf',
        fileName: '../chapter1.pdf',
        mimeType: 'application/pdf',
        base64Data: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF').toString('base64'),
      },
    });
    expect(validPdf.status).toBe(201);
    expect((validPdf.data.upload as { kind: string; fileName: string }).kind).toBe('pdf');
    expect((validPdf.data.upload as { fileName: string }).fileName).toBe('.._chapter1.pdf');

    // Valid PNG image creates quest + upload record
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const validImg = await uplJson(`/api/students/${userId}/uploads/generate`, {
      method: 'POST',
      token,
      body: {
        mode: 'image',
        fileName: 'page.png',
        mimeType: 'image/png',
        base64Data: pngBytes.toString('base64'),
      },
    });
    expect(validImg.status).toBe(201);
    expect((validImg.data.upload as { kind: string }).kind).toBe('image');

    // Newly generated uploads & quests are visible to the owning student
    const uploads = await uplJson(`/api/students/${userId}/uploads`, { token });
    expect(uploads.status).toBe(200);
    expect((uploads.data.uploads as unknown[]).length).toBe(2);
  });

  it('never retries Gemini 429 rate-limit, quota, or billing/auth errors', () => {
    expect(isRetryableGeminiError(new Error('429 RESOURCE_EXHAUSTED'))).toBe(false);
    expect(isRetryableGeminiError(new Error('Rate limit exceeded'))).toBe(false);
    expect(isRetryableGeminiError(new Error('403 The Gemini API free tier is not available'))).toBe(false);
    expect(isRetryableGeminiError(new Error('API_KEY_INVALID'))).toBe(false);
    expect(isRetryableGeminiError(new Error('503 Service Unavailable'))).toBe(true);
    expect(isRetryableGeminiError(new Error('request timed out'))).toBe(true);
    expect(isRetryableGeminiError(new Error('read ECONNRESET'))).toBe(true);
  });

  it('allows AI Studio and Cloud Run frame-ancestors in production by default and honors HTTPS HSTS', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevStrict = process.env.STRICT_FRAME_ANCESTORS;
    process.env.NODE_ENV = 'production';
    delete process.env.STRICT_FRAME_ANCESTORS;
    try {
      const httpRes = await fetch(`${uplBaseUrl}/healthz`);
      expect(httpRes.status).toBe(200);
      const csp = httpRes.headers.get('content-security-policy') ?? '';
      expect(csp).toContain('https://aistudio.google.com');
      expect(csp).toContain('https://*.run.app');
      expect(csp).not.toContain("frame-ancestors 'none'");
      expect(httpRes.headers.get('strict-transport-security')).toBeNull();

      const httpsRes = await fetch(`${uplBaseUrl}/healthz`, {
        headers: { 'X-Forwarded-Proto': 'https' },
      });
      expect(httpsRes.headers.get('strict-transport-security')).toContain('max-age=31536000');

      process.env.STRICT_FRAME_ANCESTORS = 'true';
      const strictRes = await fetch(`${uplBaseUrl}/healthz`);
      expect(strictRes.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevStrict === undefined) delete process.env.STRICT_FRAME_ANCESTORS;
      else process.env.STRICT_FRAME_ANCESTORS = prevStrict;
    }
  });
});



