import { create } from 'zustand';
import {
  authAdapter,
  type AdminRosterRow,
  type CsvImportResponse,
  type SignupResult,
  type UploadGeneratePayload,
  type UploadGenerateResult,
} from '../auth/authAdapter';
import {
  POLICY_VERSION,
  isStaffRole,
  type AuditLogEntry,
  type Award,
  type Branch,
  type Decoration,
  type PublicUser,
  type Quest,
  type QuestProgress,
  type School,
  type StudentProfile,
  type StudentRegistrationInput,
  type StudentSignupInput,
  type UploadRecord,
} from '../schemas/domain';
import {
  resolveGuardedScreen,
  screenToPath,
  transitionAppScreen,
  type AppEvent,
  type AppScreen,
} from './appMachine';
import {
  OFFLINE_SCHOOL,
  buildBuiltinOfflineLibrary,
  clearOfflineWorkspace,
  loadOfflineWorkspace,
  saveOfflineWorkspace,
  type PendingCompletion,
} from '../data/offlineLibrary';

interface AuthState {
  screen: AppScreen;
  user: PublicUser | null;
  school: School | null;
  studentProfile: StudentProfile | null;
  idleTimeoutMinutes: number;
  sharedComputer: boolean;
  mfaChallengeToken: string | null;
  devTotpHint: string | null;
  loginError: string | null;
  isSubmitting: boolean;
  isLoadingData: boolean;
  sandboxMode: boolean;
  offlineMode: boolean;
  showPolicyNotice: boolean;

  branches: Branch[];
  quests: Quest[];
  decorations: Decoration[];
  progress: QuestProgress[];
  awards: Award[];
  uploads: UploadRecord[];
  pendingCompletions: PendingCompletion[];
  roster: AdminRosterRow[];
  auditLog: AuditLogEntry[];

  lastActivityMs: number;
  syncFromLocation: () => void;
  dispatchAppEvent: (event: AppEvent) => void;
  enterOfflineMode: (displayName?: string, sharedComputer?: boolean) => void;
  loginStudent: (
    identifier: string,
    password: string,
    sharedComputer: boolean,
  ) => Promise<boolean>;
  signupStudent: (input: StudentSignupInput) => Promise<SignupResult>;
  createQuestFromSource: (payload: UploadGeneratePayload) => Promise<UploadGenerateResult>;
  addOfflineQuestInBranch: (input: {
    branchName: string;
    branchSlug: string;
    branchIcon: Branch['icon'];
    quest: Quest;
    decoration: Decoration;
  }) => Branch;
  recordQuestCompletion: (input: {
    questId: string;
    decorationId: string | null;
    topicId: string | null;
    answeredQuestionIds: string[];
  }) => Promise<void>;
  syncPendingCompletions: () => Promise<void>;
  loginStaffStep1: (
    identifier: string,
    password: string,
    sharedComputer: boolean,
  ) => Promise<boolean>;
  verifyStaffMfa: (totpCode: string) => Promise<boolean>;
  cancelMfa: () => void;
  completePasswordChange: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  acknowledgePolicy: () => Promise<void>;
  logout: () => Promise<void>;
  logoutEverywhere: () => Promise<void>;

  refreshStudentData: () => Promise<void>;
  refreshAdminData: (filters?: { className?: string; section?: string }) => Promise<void>;
  refreshAuditLog: () => Promise<void>;
  registerStudent: (
    input: StudentRegistrationInput,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  importStudentsCsv: (
    csvText: string,
    commit: boolean,
    consentGrantedByDefault?: boolean,
  ) => Promise<CsvImportResponse>;
  resetStudentPassword: (
    userId: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  setStudentConsent: (
    userId: string,
    action: 'grant' | 'withdraw',
    guardianReference?: string,
  ) => Promise<boolean>;
  exportStudentData: (userId: string, format: 'json' | 'csv') => Promise<string>;
  deleteStudent: (userId: string) => Promise<boolean>;

  touchActivity: () => void;
  clearLoginError: () => void;
}

function pushPath(pathname: string, replace = false): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === pathname) return;
  if (replace) window.history.replaceState({}, '', pathname);
  else window.history.pushState({}, '', pathname);
}

// Guards against stale in-flight fetches repopulating data after logout on shared devices
let sessionGeneration = 0;

export const useAuthStore = create<AuthState>((set, get) => ({
  screen:
    typeof window !== 'undefined'
      ? resolveGuardedScreen(window.location.pathname, null, false)
      : 'LoggedOut',
  user: null,
  school: null,
  studentProfile: null,
  idleTimeoutMinutes: 15,
  sharedComputer: false,
  mfaChallengeToken: null,
  devTotpHint: null,
  loginError: null,
  isSubmitting: false,
  isLoadingData: false,
  sandboxMode: false,
  offlineMode: false,
  showPolicyNotice: false,

  branches: [],
  quests: [],
  decorations: [],
  progress: [],
  awards: [],
  uploads: [],
  pendingCompletions: [],
  roster: [],
  auditLog: [],
  lastActivityMs: Date.now(),

  syncFromLocation: () => {
    if (typeof window === 'undefined') return;
    const user = get().user;
    const guarded = resolveGuardedScreen(
      window.location.pathname,
      user?.role ?? null,
      Boolean(user?.mustChangePassword),
    );
    set({ screen: guarded, loginError: null });
    const targetPath = screenToPath(guarded);
    if (window.location.pathname !== targetPath) {
      pushPath(targetPath, true);
    }
  },

  dispatchAppEvent: (event) => {
    const user = get().user;
    const next = transitionAppScreen(get().screen, event);
    set({
      screen: next,
      loginError: null,
      sandboxMode:
        event.type === 'ENTER_QUEST' && Boolean(user && isStaffRole(user.role)),
    });
    pushPath(screenToPath(next));
  },

  enterOfflineMode: (displayName, sharedComputer = false) => {
    sessionGeneration += 1;
    const cleanName = (displayName || '').trim() || 'Offline Explorer';
    const now = new Date().toISOString();
    const builtin = buildBuiltinOfflineLibrary();
    const saved = loadOfflineWorkspace(!sharedComputer);

    const mergeById = <T extends { id: string }>(base: T[], extra: T[]): T[] => {
      const seen = new Set(base.map((item) => item.id));
      const out = [...base];
      for (const item of extra) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push(item);
        }
      }
      return out;
    };

    const nextScreen = transitionAppScreen(get().screen, {
      type: 'AUTH_SUCCESS_STUDENT',
    });

    set({
      user: {
        id: 'usr-offline-student',
        schoolId: OFFLINE_SCHOOL.id,
        role: 'student',
        name: cleanName,
        identifier: 'offline.explorer',
        assignedClasses: [],
        mfaEnrolled: false,
        mustChangePassword: false,
        active: true,
        createdAt: now,
      },
      school: OFFLINE_SCHOOL,
      studentProfile: {
        userId: 'usr-offline-student',
        schoolId: OFFLINE_SCHOOL.id,
        name: cleanName,
        className: 'Offline',
        section: 'Local',
        rollNumber: 'PWA',
        avatarSeed: 'offline-explorer',
        consentStatus: 'granted',
        active: true,
        mustChangePassword: false,
        acceptedPolicyVersion: POLICY_VERSION,
      },
      idleTimeoutMinutes: sharedComputer ? 5 : 60,
      sharedComputer,
      mfaChallengeToken: null,
      devTotpHint: null,
      screen: nextScreen,
      isSubmitting: false,
      isLoadingData: false,
      sandboxMode: false,
      offlineMode: true,
      loginError: null,
      showPolicyNotice: false,
      branches: mergeById(builtin.branches, saved?.branches ?? []),
      quests: mergeById(builtin.quests, saved?.quests ?? []),
      decorations: mergeById(builtin.decorations, saved?.decorations ?? []),
      progress: saved?.progress ?? [],
      awards: saved?.awards ?? [],
      uploads: [],
      pendingCompletions: saved?.pendingCompletions ?? [],
      lastActivityMs: Date.now(),
    });
    pushPath(screenToPath(nextScreen), true);
  },

  loginStudent: async (identifier, password, sharedComputer) => {
    set({ isSubmitting: true, loginError: null });
    const result = await authAdapter.loginStudent({
      identifier,
      password,
      sharedComputer,
    });
    if (!result.ok || 'mfaRequired' in result) {
      set({
        isSubmitting: false,
        loginError: !result.ok ? result.error : 'Check your details and try again',
      });
      return false;
    }

    const { session } = result;
    sessionGeneration += 1;
    const mustChange = Boolean(session.user.mustChangePassword);
    const nextScreen = transitionAppScreen(
      get().screen,
      mustChange
        ? { type: 'AUTH_REQUIRE_PASSWORD_CHANGE' }
        : { type: 'AUTH_SUCCESS_STUDENT' },
    );
    const needsPolicy =
      !mustChange && session.studentProfile?.acceptedPolicyVersion !== POLICY_VERSION;

    set({
      user: session.user,
      school: session.school,
      studentProfile: session.studentProfile ?? null,
      idleTimeoutMinutes: session.idleTimeoutMinutes,
      sharedComputer: session.sharedComputer,
      mfaChallengeToken: null,
      devTotpHint: null,
      screen: nextScreen,
      isSubmitting: false,
      loginError: null,
      showPolicyNotice: needsPolicy,
      lastActivityMs: Date.now(),
    });
    pushPath(screenToPath(nextScreen), true);

    if (!mustChange) {
      await get().refreshStudentData();
    }
    return true;
  },

  signupStudent: async (input) => {
    set({ isSubmitting: true, loginError: null });
    const result = await authAdapter.signupStudent(input);
    if (!result.ok) {
      set({ isSubmitting: false, loginError: result.error });
      return result;
    }
    if (result.session) {
      const { session } = result;
      sessionGeneration += 1;
      const nextScreen = transitionAppScreen(get().screen, {
        type: 'AUTH_SUCCESS_STUDENT',
      });
      set({
        user: session.user,
        school: session.school,
        studentProfile: session.studentProfile ?? null,
        idleTimeoutMinutes: session.idleTimeoutMinutes,
        sharedComputer: session.sharedComputer,
        mfaChallengeToken: null,
        devTotpHint: null,
        screen: nextScreen,
        isSubmitting: false,
        loginError: null,
        showPolicyNotice: false,
        lastActivityMs: Date.now(),
      });
      pushPath(screenToPath(nextScreen), true);
      await get().refreshStudentData();
      return result;
    }
    set({ isSubmitting: false, loginError: null });
    return result;
  },

  createQuestFromSource: async (payload) => {
    const user = get().user;
    if (!user || user.role !== 'student') {
      return { ok: false, error: 'Sign in as a student to create quests.' };
    }
    const gen = sessionGeneration;
    const result = await authAdapter.generateQuestFromUpload(user.id, payload);
    if (!result.ok || gen !== sessionGeneration) return result;
    set((s) => ({
      branches: s.branches.some((b) => b.id === result.branch.id)
        ? s.branches
        : [...s.branches, result.branch],
      quests: [result.quest, ...s.quests.filter((q) => q.id !== result.quest.id)],
      decorations: [
        result.decoration,
        ...s.decorations.filter((d) => d.id !== result.decoration.id),
      ],
      uploads: result.upload
        ? [result.upload, ...s.uploads.filter((u) => u.id !== result.upload!.id)]
        : s.uploads,
    }));
    return result;
  },

  addOfflineQuestInBranch: ({ branchName, branchSlug, branchIcon, quest, decoration }) => {
    const state = get();
    const schoolId = state.school?.id ?? 'school-alpha';
    const existing = state.branches.find(
      (b) =>
        b.slug === branchSlug || b.name.toLowerCase() === branchName.toLowerCase(),
    );
    const branch: Branch =
      existing ?? {
        id: `br-${branchSlug}-local`,
        schoolId,
        name: branchName,
        slug: branchSlug,
        icon: branchIcon,
        order: state.branches.length,
      };
    const filedQuest: Quest = { ...quest, branchId: branch.id, schoolId };
    const filedDeco: Decoration = { ...decoration, branchId: branch.id, schoolId };
    set((s) => {
      const branches = existing ? s.branches : [...s.branches, branch];
      const quests = [filedQuest, ...s.quests.filter((q) => q.id !== filedQuest.id)];
      const decorations = [
        filedDeco,
        ...s.decorations.filter((d) => d.id !== filedDeco.id),
      ];
      if (!s.sharedComputer && s.offlineMode) {
        saveOfflineWorkspace(
          {
            branches,
            quests,
            decorations,
            progress: s.progress,
            awards: s.awards,
            pendingCompletions: s.pendingCompletions,
          },
          true,
        );
      }
      return { branches, quests, decorations };
    });
    return branch;
  },

  recordQuestCompletion: async ({ questId, decorationId, topicId, answeredQuestionIds }) => {
    const state = get();
    const user = state.user;
    if (!user || user.role !== 'student') return;

    const applyLocalReward = (queueForSync: boolean) => {
      const now = new Date().toISOString();
      const localProgress: QuestProgress = {
        studentId: user.id,
        schoolId: state.school?.id ?? OFFLINE_SCHOOL.id,
        questId,
        questVersion: 1,
        keysEarned: answeredQuestionIds.length,
        answeredCorrectly: answeredQuestionIds,
        attempts: [],
        completedAt: now,
        decorationAwarded: true,
      };
      set((s) => {
        const nextAwards =
          decorationId && !s.awards.some((a) => a.decorationId === decorationId)
            ? [
                ...s.awards,
                {
                  id: `awd-local-${decorationId}`,
                  schoolId: s.school?.id ?? OFFLINE_SCHOOL.id,
                  studentId: user.id,
                  decorationId,
                  topicId: topicId ?? questId,
                  earnedAt: now,
                },
              ]
            : s.awards;
        const nextProgress = [
          ...s.progress.filter((p) => p.questId !== questId),
          localProgress,
        ];
        const nextPending =
          queueForSync && !s.pendingCompletions.some((p) => p.questId === questId)
            ? [
                ...s.pendingCompletions,
                {
                  userId: user.id,
                  questId,
                  decorationId,
                  topicId,
                  answeredQuestionIds,
                  queuedAt: now,
                },
              ]
            : s.pendingCompletions;
        if (!s.sharedComputer) {
          saveOfflineWorkspace(
            {
              branches: s.branches,
              quests: s.quests,
              decorations: s.decorations,
              progress: nextProgress,
              awards: nextAwards,
              pendingCompletions: nextPending,
            },
            true,
          );
        }
        return {
          progress: nextProgress,
          awards: nextAwards,
          pendingCompletions: nextPending,
        };
      });
    };

    const isLocalQuest = questId.startsWith('qst-local-') || state.offlineMode;
    if (isLocalQuest) {
      applyLocalReward(false);
      return;
    }

    const gen = sessionGeneration;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      applyLocalReward(true);
      return;
    }
    const result = await authAdapter.completeQuest(user.id, questId, answeredQuestionIds);
    if (gen !== sessionGeneration) return;
    if (!result.ok) {
      if (/network/i.test(result.error) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        applyLocalReward(true);
      }
      return;
    }
    set((s) => ({
      progress: [
        ...s.progress.filter((p) => p.questId !== result.progress.questId),
        result.progress,
      ],
      awards: s.awards.some((a) => a.id === result.award.id)
        ? s.awards
        : [...s.awards, result.award],
    }));
  },

  syncPendingCompletions: async () => {
    const state = get();
    if (
      state.offlineMode ||
      !state.user ||
      state.user.role !== 'student' ||
      state.pendingCompletions.length === 0
    ) {
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const gen = sessionGeneration;
    const remaining: PendingCompletion[] = [];
    for (const item of state.pendingCompletions) {
      if (item.userId !== state.user.id) continue;
      const res = await authAdapter.completeQuest(
        item.userId,
        item.questId,
        item.answeredQuestionIds,
      );
      if (gen !== sessionGeneration) return;
      if (res.ok) {
        set((s) => ({
          progress: [
            ...s.progress.filter((p) => p.questId !== res.progress.questId),
            res.progress,
          ],
          awards: s.awards.some((a) => a.id === res.award.id)
            ? s.awards
            : [...s.awards, res.award],
        }));
      } else if (/network/i.test(res.error)) {
        remaining.push(item);
      }
    }
    if (gen !== sessionGeneration) return;
    set((s) => {
      if (!s.sharedComputer) {
        saveOfflineWorkspace(
          {
            branches: s.branches,
            quests: s.quests,
            decorations: s.decorations,
            progress: s.progress,
            awards: s.awards,
            pendingCompletions: remaining,
          },
          true,
        );
      }
      return { pendingCompletions: remaining };
    });
  },

  loginStaffStep1: async (identifier, password, sharedComputer) => {
    set({ isSubmitting: true, loginError: null });
    const result = await authAdapter.loginStaff({
      identifier,
      password,
      sharedComputer,
    });
    if (!result.ok) {
      set({
        isSubmitting: false,
        loginError: result.error,
      });
      return false;
    }
    if (!('mfaRequired' in result)) {
      const { session } = result;
      sessionGeneration += 1;
      const nextScreen = transitionAppScreen(get().screen, {
        type: 'AUTH_SUCCESS_STAFF',
      });
      set({
        user: session.user,
        school: session.school,
        studentProfile: null,
        idleTimeoutMinutes: session.idleTimeoutMinutes,
        sharedComputer: session.sharedComputer,
        mfaChallengeToken: null,
        devTotpHint: null,
        screen: nextScreen,
        isSubmitting: false,
        loginError: null,
        showPolicyNotice: false,
        lastActivityMs: Date.now(),
      });
      pushPath(screenToPath(nextScreen), true);
      await get().refreshAdminData();
      if (session.user.role === 'super_admin') {
        await get().refreshAuditLog();
      }
      return true;
    }
    set({
      isSubmitting: false,
      mfaChallengeToken: result.challengeToken,
      devTotpHint: result.devTotpHint ?? null,
      sharedComputer,
      loginError: null,
    });
    return true;
  },

  verifyStaffMfa: async (totpCode) => {
    const challenge = get().mfaChallengeToken;
    if (!challenge) return false;
    set({ isSubmitting: true, loginError: null });
    const result = await authAdapter.verifyStaffMfa(
      challenge,
      totpCode,
      get().sharedComputer,
    );
    if (!result.ok || 'mfaRequired' in result) {
      set({
        isSubmitting: false,
        loginError: !result.ok ? result.error : 'Check your details and try again',
      });
      return false;
    }
    const { session } = result;
    sessionGeneration += 1;
    const nextScreen = transitionAppScreen(get().screen, {
      type: 'AUTH_SUCCESS_STAFF',
    });
    set({
      user: session.user,
      school: session.school,
      studentProfile: null,
      idleTimeoutMinutes: session.idleTimeoutMinutes,
      sharedComputer: session.sharedComputer,
      mfaChallengeToken: null,
      devTotpHint: null,
      screen: nextScreen,
      isSubmitting: false,
      loginError: null,
      showPolicyNotice: false,
      lastActivityMs: Date.now(),
    });
    pushPath(screenToPath(nextScreen), true);
    await get().refreshAdminData();
    if (session.user.role === 'super_admin') {
      await get().refreshAuditLog();
    }
    return true;
  },

  cancelMfa: () => set({ mfaChallengeToken: null, devTotpHint: null, loginError: null }),

  completePasswordChange: async (currentPassword, newPassword) => {
    const res = await authAdapter.changePassword(currentPassword, newPassword);
    if (!res.ok) return res;
    const updatedProfile = res.studentProfile ?? get().studentProfile;
    const nextScreen = transitionAppScreen(get().screen, {
      type: 'PASSWORD_CHANGED',
    });
    set({
      user: res.user,
      studentProfile: updatedProfile,
      screen: nextScreen,
      showPolicyNotice: updatedProfile?.acceptedPolicyVersion !== POLICY_VERSION,
    });
    pushPath(screenToPath(nextScreen), true);
    await get().refreshStudentData();
    return { ok: true };
  },

  acknowledgePolicy: async () => {
    await authAdapter.acceptPolicy();
    set((s) => ({
      showPolicyNotice: false,
      studentProfile: s.studentProfile
        ? { ...s.studentProfile, acceptedPolicyVersion: POLICY_VERSION }
        : null,
    }));
  },

  logout: async () => {
    sessionGeneration += 1;
    clearOfflineWorkspace();
    await authAdapter.logout();
    set({
      screen: 'LoggedOut',
      user: null,
      school: null,
      studentProfile: null,
      mfaChallengeToken: null,
      devTotpHint: null,
      loginError: null,
      sandboxMode: false,
      offlineMode: false,
      showPolicyNotice: false,
      isLoadingData: false,
      branches: [],
      quests: [],
      decorations: [],
      progress: [],
      awards: [],
      uploads: [],
      pendingCompletions: [],
      roster: [],
      auditLog: [],
    });
    pushPath('/', true);
  },

  logoutEverywhere: async () => {
    sessionGeneration += 1;
    clearOfflineWorkspace();
    await authAdapter.logoutEverywhere();
    set({
      screen: 'LoggedOut',
      user: null,
      school: null,
      studentProfile: null,
      mfaChallengeToken: null,
      devTotpHint: null,
      loginError: null,
      sandboxMode: false,
      offlineMode: false,
      showPolicyNotice: false,
      isLoadingData: false,
      branches: [],
      quests: [],
      decorations: [],
      progress: [],
      awards: [],
      uploads: [],
      pendingCompletions: [],
      roster: [],
      auditLog: [],
    });
    pushPath('/', true);
  },

  refreshStudentData: async () => {
    const user = get().user;
    if (!user || user.role !== 'student') return;
    const gen = sessionGeneration;
    set({ isLoadingData: true });
    try {
      const [branches, catalog, progress, awards, uploads] = await Promise.all([
        authAdapter.fetchBranches(),
        authAdapter.fetchQuests(),
        authAdapter.fetchStudentProgress(user.id),
        authAdapter.fetchStudentAwards(user.id),
        authAdapter.fetchStudentUploads(user.id),
      ]);
      if (gen !== sessionGeneration) return;
      set({
        branches,
        quests: catalog.quests,
        decorations: catalog.decorations,
        progress,
        awards,
        uploads,
        isLoadingData: false,
      });
    } catch {
      if (gen !== sessionGeneration) return;
      set({ isLoadingData: false });
    }
  },

  refreshAdminData: async (filters) => {
    const user = get().user;
    if (!user || !isStaffRole(user.role)) return;
    const gen = sessionGeneration;
    set({ isLoadingData: true });
    try {
      const [branches, catalog, roster] = await Promise.all([
        authAdapter.fetchBranches(),
        authAdapter.fetchQuests(),
        authAdapter.fetchAdminRoster(filters),
      ]);
      if (gen !== sessionGeneration) return;
      set({
        branches,
        quests: catalog.quests,
        decorations: catalog.decorations,
        roster,
        isLoadingData: false,
      });
    } catch {
      if (gen !== sessionGeneration) return;
      set({ isLoadingData: false });
    }
  },

  refreshAuditLog: async () => {
    const user = get().user;
    if (!user || user.role !== 'super_admin') return;
    const gen = sessionGeneration;
    try {
      const entries = await authAdapter.fetchAuditLog();
      if (gen !== sessionGeneration) return;
      set({ auditLog: entries });
    } catch {
      // ignore if forbidden
    }
  },

  registerStudent: async (input) => {
    const res = await authAdapter.createStudentAccount(input);
    if (!res.ok) return res;
    await get().refreshAdminData();
    await get().refreshAuditLog();
    return { ok: true };
  },

  importStudentsCsv: async (csvText, commit, consentGrantedByDefault = false) => {
    const res = await authAdapter.importStudentsCsv(
      csvText,
      commit,
      consentGrantedByDefault,
    );
    if (commit && (res.created?.length ?? 0) > 0) {
      await get().refreshAdminData();
      await get().refreshAuditLog();
    }
    return res;
  },

  resetStudentPassword: async (userId, newPassword) => {
    const res = await authAdapter.resetStudentPassword(userId, newPassword);
    if (res.ok) {
      await get().refreshAuditLog();
    }
    return res;
  },

  setStudentConsent: async (userId, action, guardianReference) => {
    const res = await authAdapter.setStudentConsent(userId, action, guardianReference);
    if (res.ok) {
      await get().refreshAdminData();
      await get().refreshAuditLog();
    }
    return res.ok;
  },

  exportStudentData: (userId, format) => authAdapter.exportStudentData(userId, format),

  deleteStudent: async (userId) => {
    const res = await authAdapter.deleteStudent(userId);
    if (res.ok) {
      await get().refreshAdminData();
      await get().refreshAuditLog();
    }
    return res.ok;
  },

  touchActivity: () => set({ lastActivityMs: Date.now() }),
  clearLoginError: () => set({ loginError: null }),
}));
