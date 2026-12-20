import {
  NEUTRAL_AUTH_ERROR,
  type AuditLogEntry,
  type Award,
  type Branch,
  type Decoration,
  type LoginRequest,
  type PublicUser,
  type Quest,
  type QuestProgress,
  type SessionPayload,
  type StudentProfile,
  type StudentRegistrationInput,
  type StudentSignupInput,
  type UploadRecord,
} from '../schemas/domain';
import type { CsvImportRowInput } from '../utils/csvImport';

/**
 * Auth Adapter Interface.
 * - Production school deployment uses SupabaseAuthAdapter (VITE_AUTH_PROVIDER=supabase).
 * - LocalAuthAdapter is gated strictly for dev/tests and flagged by scripts/production-build-guard.ts.
 */

export type LoginResult =
  | { readonly ok: true; readonly token: string; readonly session: SessionPayload }
  | {
      readonly ok: true;
      readonly mfaRequired: true;
      readonly challengeToken: string;
      readonly devTotpHint?: string;
    }
  | { readonly ok: false; readonly error: string };

export interface AdminRosterRow {
  readonly profile: StudentProfile;
  readonly identifier: string;
  readonly createdAt: string;
}

export interface CsvImportResponse {
  readonly mode: 'preview' | 'commit';
  readonly validRows?: ReadonlyArray<CsvImportRowInput>;
  readonly created?: ReadonlyArray<{
    readonly username: string;
    readonly name: string;
    readonly temporaryPassword: string;
    readonly className: string;
    readonly section: string;
    readonly rollNumber: string;
  }>;
  readonly errors: ReadonlyArray<{ readonly rowNumber: number; readonly error: string }>;
  readonly totalRows: number;
}

export type SignupResult =
  | {
      readonly ok: true;
      readonly pendingConsent: boolean;
      readonly username: string;
      readonly schoolName: string;
      readonly token?: string;
      readonly session?: SessionPayload;
    }
  | { readonly ok: false; readonly error: string };

export interface UploadGeneratePayload {
  readonly mode: 'text' | 'pdf' | 'image';
  readonly text?: string;
  readonly fileName?: string;
  readonly mimeType?: string;
  readonly base64Data?: string;
  readonly branchId?: string;
  readonly titleHint?: string;
}

export type UploadGenerateResult =
  | {
      readonly ok: true;
      readonly branch: Branch;
      readonly quest: Quest;
      readonly decoration: Decoration;
      readonly upload: UploadRecord | null;
      readonly extractedText: string;
    }
  | { readonly ok: false; readonly error: string };

export interface AuthAdapter {
  loginStudent(creds: LoginRequest): Promise<LoginResult>;
  signupStudent(input: StudentSignupInput): Promise<SignupResult>;
  generateQuestFromUpload(
    userId: string,
    payload: UploadGeneratePayload,
  ): Promise<UploadGenerateResult>;
  fetchDemoInviteHint(): Promise<string | null>;
  fetchOpenLoginMode(): Promise<boolean>;
  loginStaff(creds: LoginRequest): Promise<LoginResult>;
  verifyStaffMfa(
    challengeToken: string,
    totpCode: string,
    sharedComputer?: boolean,
  ): Promise<LoginResult>;
  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: true; user: PublicUser; studentProfile?: StudentProfile } | { ok: false; error: string }>;
  acceptPolicy(): Promise<void>;
  logout(): Promise<void>;
  logoutEverywhere(): Promise<void>;
  getToken(): string | null;
  fetchBranches(): Promise<Branch[]>;
  fetchQuests(): Promise<{ quests: Quest[]; decorations: Decoration[] }>;
  fetchStudentProgress(userId: string): Promise<QuestProgress[]>;
  fetchStudentAwards(userId: string): Promise<Award[]>;
  completeQuest(
    userId: string,
    questId: string,
    answeredQuestionIds: string[],
  ): Promise<{ ok: true; progress: QuestProgress; award: Award } | { ok: false; error: string }>;
  fetchStudentUploads(userId: string): Promise<UploadRecord[]>;
  fetchAdminRoster(filters?: { className?: string; section?: string }): Promise<AdminRosterRow[]>;
  createStudentAccount(
    input: StudentRegistrationInput,
  ): Promise<{ ok: true; profile: StudentProfile } | { ok: false; error: string }>;
  importStudentsCsv(
    csvText: string,
    commit: boolean,
    consentGrantedByDefault?: boolean,
  ): Promise<CsvImportResponse>;
  resetStudentPassword(
    userId: string,
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }>;
  setStudentConsent(
    userId: string,
    action: 'grant' | 'withdraw',
    guardianReference?: string,
  ): Promise<{ ok: boolean; consentStatus?: string; active?: boolean }>;
  exportStudentData(userId: string, format: 'json' | 'csv'): Promise<string>;
  deleteStudent(userId: string): Promise<{ ok: boolean }>;
  fetchAuditLog(): Promise<AuditLogEntry[]>;
}

// Held strictly in JS memory (never localStorage / sessionStorage)
let memoryToken: string | null = null;

function authHeaders(): HeadersInit {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (memoryToken) headers.Authorization = `Bearer ${memoryToken}`;
  return headers;
}

class LocalAuthAdapter implements AuthAdapter {
  getToken(): string | null {
    return memoryToken;
  }

  async loginStudent(creds: LoginRequest): Promise<LoginResult> {
    try {
      const res = await fetch('/api/auth/login/student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(creds),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token || !data?.user) {
        return { ok: false, error: NEUTRAL_AUTH_ERROR };
      }
      memoryToken = String(data.token);
      return {
        ok: true,
        token: memoryToken,
        session: {
          user: data.user,
          school: data.school,
          studentProfile: data.studentProfile,
          expiresAt: String(data.expiresAt),
          idleTimeoutMinutes: Number(data.idleTimeoutMinutes ?? 15),
          sharedComputer: Boolean(data.sharedComputer),
        },
      };
    } catch {
      return { ok: false, error: NEUTRAL_AUTH_ERROR };
    }
  }

  async signupStudent(input: StudentSignupInput): Promise<SignupResult> {
    try {
      const res = await fetch('/api/auth/signup/student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          error: typeof data?.error === 'string' ? data.error : 'Could not create your account. Please try again.',
        };
      }
      if (data?.token && data?.user) {
        memoryToken = String(data.token);
        return {
          ok: true,
          pendingConsent: false,
          username: String(data.username ?? input.identifier),
          schoolName: String(data.schoolName ?? 'your school'),
          token: memoryToken,
          session: {
            user: data.user,
            school: data.school,
            studentProfile: data.studentProfile,
            expiresAt: String(data.expiresAt),
            idleTimeoutMinutes: Number(data.idleTimeoutMinutes ?? 15),
            sharedComputer: Boolean(data.sharedComputer),
          },
        };
      }
      return {
        ok: true,
        pendingConsent: Boolean(data.pendingConsent),
        username: String(data.username ?? input.identifier),
        schoolName: String(data.schoolName ?? 'your school'),
      };
    } catch {
      return { ok: false, error: 'Network error. Please try again.' };
    }
  }

  async generateQuestFromUpload(
    userId: string,
    payload: UploadGeneratePayload,
  ): Promise<UploadGenerateResult> {
    try {
      const res = await fetch(
        `/api/students/${encodeURIComponent(userId)}/uploads/generate`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.quest) {
        return {
          ok: false,
          error:
            typeof data?.error === 'string'
              ? data.error
              : 'Could not generate a quest from that material. Please try again.',
        };
      }
      return {
        ok: true,
        branch: data.branch as Branch,
        quest: data.quest as Quest,
        decoration: data.decoration as Decoration,
        upload: (data.upload as UploadRecord | null) ?? null,
        extractedText: String(data.extractedText ?? ''),
      };
    } catch {
      return { ok: false, error: 'Network error. Please try again.' };
    }
  }

  async fetchDemoInviteHint(): Promise<string | null> {
    try {
      const res = await fetch('/api/auth/demo-hint');
      if (!res.ok) return null;
      const data = await res.json().catch(() => ({}));
      return typeof data?.devInviteCodeHint === 'string' ? data.devInviteCodeHint : null;
    } catch {
      return null;
    }
  }

  async fetchOpenLoginMode(): Promise<boolean> {
    try {
      const res = await fetch('/api/auth/demo-hint');
      if (!res.ok) return false;
      const data = await res.json().catch(() => ({}));
      return Boolean(data?.openLoginMode);
    } catch {
      return false;
    }
  }

  async loginStaff(creds: LoginRequest): Promise<LoginResult> {
    try {
      const res = await fetch('/api/auth/login/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(creds),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.token && data?.user) {
        memoryToken = String(data.token);
        return {
          ok: true,
          token: memoryToken,
          session: {
            user: data.user,
            school: data.school,
            expiresAt: String(data.expiresAt),
            idleTimeoutMinutes: Number(data.idleTimeoutMinutes ?? 15),
            sharedComputer: Boolean(data.sharedComputer),
          },
        };
      }
      if (!res.ok || !data?.mfaRequired || !data?.challengeToken) {
        return { ok: false, error: NEUTRAL_AUTH_ERROR };
      }
      return {
        ok: true,
        mfaRequired: true,
        challengeToken: String(data.challengeToken),
        devTotpHint: typeof data.devTotpHint === 'string' ? data.devTotpHint : undefined,
      };
    } catch {
      return { ok: false, error: NEUTRAL_AUTH_ERROR };
    }
  }

  async verifyStaffMfa(
    challengeToken: string,
    totpCode: string,
    sharedComputer?: boolean,
  ): Promise<LoginResult> {
    try {
      const res = await fetch('/api/auth/login/admin/mfa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeToken, totpCode, sharedComputer }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.token || !data?.user) {
        return { ok: false, error: NEUTRAL_AUTH_ERROR };
      }
      memoryToken = String(data.token);
      return {
        ok: true,
        token: memoryToken,
        session: {
          user: data.user,
          school: data.school,
          expiresAt: String(data.expiresAt),
          idleTimeoutMinutes: Number(data.idleTimeoutMinutes ?? 15),
          sharedComputer: Boolean(data.sharedComputer),
        },
      };
    } catch {
      return { ok: false, error: NEUTRAL_AUTH_ERROR };
    }
  }

  async changePassword(currentPassword: string, newPassword: string) {
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false as const, error: data?.error ?? 'Could not update password.' };
      }
      return {
        ok: true as const,
        user: data.user as PublicUser,
        studentProfile: data.studentProfile as StudentProfile | undefined,
      };
    } catch {
      return { ok: false as const, error: 'Network error. Please try again.' };
    }
  }

  async acceptPolicy(): Promise<void> {
    await fetch('/api/auth/accept-policy', {
      method: 'POST',
      headers: authHeaders(),
    }).catch(() => {});
  }

  async logout(): Promise<void> {
    const token = memoryToken;
    memoryToken = null;
    if (!token) return;
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }

  async logoutEverywhere(): Promise<void> {
    if (memoryToken) {
      await fetch('/api/auth/logout-everywhere', {
        method: 'POST',
        headers: authHeaders(),
      }).catch(() => {});
    }
    memoryToken = null;
  }

  async fetchBranches(): Promise<Branch[]> {
    const res = await fetch('/api/branches', { headers: authHeaders() });
    if (!res.ok) throw new Error('Unable to load branches.');
    return (await res.json()).branches as Branch[];
  }

  async fetchQuests(): Promise<{ quests: Quest[]; decorations: Decoration[] }> {
    const res = await fetch('/api/quests', { headers: authHeaders() });
    if (!res.ok) throw new Error('Unable to load quests.');
    return (await res.json()) as { quests: Quest[]; decorations: Decoration[] };
  }

  async fetchStudentProgress(userId: string): Promise<QuestProgress[]> {
    const res = await fetch(`/api/students/${encodeURIComponent(userId)}/progress`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Access denied.');
    return (await res.json()).progress as QuestProgress[];
  }

  async fetchStudentAwards(userId: string): Promise<Award[]> {
    const res = await fetch(`/api/students/${encodeURIComponent(userId)}/awards`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Access denied.');
    return (await res.json()).awards as Award[];
  }

  async completeQuest(
    userId: string,
    questId: string,
    answeredQuestionIds: string[],
  ): Promise<{ ok: true; progress: QuestProgress; award: Award } | { ok: false; error: string }> {
    try {
      const res = await fetch(
        `/api/students/${encodeURIComponent(userId)}/progress/complete`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ questId, answeredQuestionIds }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.progress || !data?.award) {
        return {
          ok: false,
          error: typeof data?.error === 'string' ? data.error : 'Could not save award.',
        };
      }
      return {
        ok: true,
        progress: data.progress as QuestProgress,
        award: data.award as Award,
      };
    } catch {
      return { ok: false, error: 'Network error saving progress.' };
    }
  }

  async fetchStudentUploads(userId: string): Promise<UploadRecord[]> {
    const res = await fetch(`/api/students/${encodeURIComponent(userId)}/uploads`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Access denied.');
    return (await res.json()).uploads as UploadRecord[];
  }

  async fetchAdminRoster(filters?: {
    className?: string;
    section?: string;
  }): Promise<AdminRosterRow[]> {
    const params = new URLSearchParams();
    if (filters?.className) params.set('className', filters.className);
    if (filters?.section) params.set('section', filters.section);
    const qs = params.toString();
    const res = await fetch(`/api/admin/students${qs ? `?${qs}` : ''}`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error('Access denied.');
    return (await res.json()).students as AdminRosterRow[];
  }

  async createStudentAccount(input: StudentRegistrationInput) {
    try {
      const res = await fetch('/api/admin/students', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(input),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.profile) {
        return { ok: false as const, error: data?.error ?? 'Could not create student account.' };
      }
      return { ok: true as const, profile: data.profile as StudentProfile };
    } catch {
      return { ok: false as const, error: 'Network error. Please try again.' };
    }
  }

  async importStudentsCsv(
    csvText: string,
    commit: boolean,
    consentGrantedByDefault = false,
  ): Promise<CsvImportResponse> {
    try {
      const res = await fetch('/api/admin/students/import', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ csvText, commit, consentGrantedByDefault }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok || Array.isArray(data?.errors)) {
        return {
          mode: data?.mode ?? (commit ? 'commit' : 'preview'),
          validRows: data?.validRows,
          created: data?.created,
          errors: Array.isArray(data?.errors)
            ? data.errors
            : [{ rowNumber: 1, error: data?.error ?? 'Import failed.' }],
          totalRows: Number(data?.totalRows ?? 0),
        };
      }
      return {
        mode: commit ? 'commit' : 'preview',
        errors: [{ rowNumber: 1, error: data?.error ?? 'Import failed.' }],
        totalRows: 0,
      };
    } catch {
      return {
        mode: commit ? 'commit' : 'preview',
        errors: [{ rowNumber: 1, error: 'Network error during import.' }],
        totalRows: 0,
      };
    }
  }

  async resetStudentPassword(userId: string, newPassword: string) {
    try {
      const res = await fetch(
        `/api/admin/students/${encodeURIComponent(userId)}/reset-password`,
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ newPassword }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data?.error ?? 'Could not reset password.' };
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error. Please try again.' };
    }
  }

  async setStudentConsent(
    userId: string,
    action: 'grant' | 'withdraw',
    guardianReference?: string,
  ) {
    try {
      const res = await fetch(`/api/admin/students/${encodeURIComponent(userId)}/consent`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action, guardianReference }),
      });
      if (!res.ok) return { ok: false };
      return (await res.json()) as { ok: boolean; consentStatus?: string; active?: boolean };
    } catch {
      return { ok: false };
    }
  }

  async exportStudentData(userId: string, format: 'json' | 'csv'): Promise<string> {
    const res = await fetch(
      `/api/admin/students/${encodeURIComponent(userId)}/export?format=${format}`,
      { headers: authHeaders() },
    );
    if (!res.ok) throw new Error('Export failed.');
    return res.text();
  }

  async deleteStudent(userId: string): Promise<{ ok: boolean }> {
    try {
      const res = await fetch(`/api/admin/students/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      return { ok: res.ok };
    } catch {
      return { ok: false };
    }
  }

  async fetchAuditLog(): Promise<AuditLogEntry[]> {
    const res = await fetch('/api/admin/audit-log', { headers: authHeaders() });
    if (!res.ok) throw new Error('Access denied.');
    return (await res.json()).entries as AuditLogEntry[];
  }
}

export const authAdapter: AuthAdapter = new LocalAuthAdapter();
