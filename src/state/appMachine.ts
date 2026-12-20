import { isStaffRole, type UserRole } from '../schemas/domain';

/**
 * Explicit typed app-level state machine wrapping the Treasure Quest machine.
 * Illegal transitions throw immediately in development.
 */

export type AppScreen =
  | 'LoggedOut'
  | 'StudentLogin'
  | 'StudentSignup'
  | 'AdminLogin'
  | 'ForcePasswordChange'
  | 'StudentHome'
  | 'AdminDashboard'
  | 'QuestSandbox';

export type AppEvent =
  | { type: 'OPEN_STUDENT_LOGIN' }
  | { type: 'OPEN_STUDENT_SIGNUP' }
  | { type: 'OPEN_ADMIN_LOGIN' }
  | { type: 'AUTH_SUCCESS_STUDENT' }
  | { type: 'AUTH_REQUIRE_PASSWORD_CHANGE' }
  | { type: 'PASSWORD_CHANGED' }
  | { type: 'AUTH_SUCCESS_STAFF' }
  | { type: 'ENTER_QUEST' }
  | { type: 'EXIT_QUEST_TO_STUDENT' }
  | { type: 'EXIT_QUEST_TO_ADMIN' }
  | { type: 'LOGOUT' }
  | { type: 'BACK_TO_GATE' };

const ALLOWED_TRANSITIONS: Record<AppScreen, Partial<Record<AppEvent['type'], AppScreen>>> = {
  LoggedOut: {
    OPEN_STUDENT_LOGIN: 'StudentLogin',
    OPEN_STUDENT_SIGNUP: 'StudentSignup',
    OPEN_ADMIN_LOGIN: 'AdminLogin',
    AUTH_SUCCESS_STUDENT: 'StudentHome',
    AUTH_REQUIRE_PASSWORD_CHANGE: 'ForcePasswordChange',
    AUTH_SUCCESS_STAFF: 'AdminDashboard',
  },
  StudentLogin: {
    BACK_TO_GATE: 'LoggedOut',
    OPEN_STUDENT_SIGNUP: 'StudentSignup',
    OPEN_ADMIN_LOGIN: 'AdminLogin',
    AUTH_SUCCESS_STUDENT: 'StudentHome',
    AUTH_REQUIRE_PASSWORD_CHANGE: 'ForcePasswordChange',
  },
  StudentSignup: {
    BACK_TO_GATE: 'LoggedOut',
    OPEN_STUDENT_LOGIN: 'StudentLogin',
    AUTH_SUCCESS_STUDENT: 'StudentHome',
  },
  AdminLogin: {
    BACK_TO_GATE: 'LoggedOut',
    OPEN_STUDENT_LOGIN: 'StudentLogin',
    AUTH_SUCCESS_STAFF: 'AdminDashboard',
  },
  ForcePasswordChange: {
    PASSWORD_CHANGED: 'StudentHome',
    LOGOUT: 'LoggedOut',
  },
  StudentHome: {
    ENTER_QUEST: 'QuestSandbox',
    LOGOUT: 'LoggedOut',
  },
  AdminDashboard: {
    ENTER_QUEST: 'QuestSandbox',
    LOGOUT: 'LoggedOut',
  },
  QuestSandbox: {
    EXIT_QUEST_TO_STUDENT: 'StudentHome',
    EXIT_QUEST_TO_ADMIN: 'AdminDashboard',
    LOGOUT: 'LoggedOut',
  },
};

export function transitionAppScreen(current: AppScreen, event: AppEvent): AppScreen {
  const next = ALLOWED_TRANSITIONS[current][event.type];
  if (!next) {
    throw new Error(
      `Illegal app transition: cannot handle "${event.type}" while in "${current}".`,
    );
  }
  return next;
}

export function screenToPath(screen: AppScreen): string {
  switch (screen) {
    case 'LoggedOut':
      return '/';
    case 'StudentLogin':
      return '/login/student';
    case 'StudentSignup':
      return '/signup';
    case 'AdminLogin':
      return '/login/admin';
    case 'ForcePasswordChange':
      return '/change-password';
    case 'StudentHome':
      return '/student';
    case 'AdminDashboard':
      return '/admin';
    case 'QuestSandbox':
      return '/quest';
  }
}

export function resolveGuardedScreen(
  pathname: string,
  role: UserRole | null,
  mustChangePassword = false,
): AppScreen {
  if (role === 'student' && mustChangePassword) {
    return 'ForcePasswordChange';
  }
  if (pathname === '/signup' || pathname === '/signup/student') {
    if (role === 'student') return 'StudentHome';
    if (role && isStaffRole(role)) return 'AdminDashboard';
    return 'StudentSignup';
  }
  if (pathname === '/login/student') {
    if (role === 'student') return 'StudentHome';
    return 'StudentLogin';
  }
  if (pathname === '/login/admin') {
    if (role && isStaffRole(role)) return 'AdminDashboard';
    return 'AdminLogin';
  }
  if (pathname.startsWith('/admin')) {
    return role && isStaffRole(role) ? 'AdminDashboard' : 'AdminLogin';
  }
  if (pathname.startsWith('/student')) {
    return role === 'student' ? 'StudentHome' : 'StudentLogin';
  }
  if (pathname === '/quest') {
    return role ? 'QuestSandbox' : 'StudentLogin';
  }
  if (role && isStaffRole(role)) return 'AdminDashboard';
  if (role === 'student') return 'StudentHome';
  return 'LoggedOut';
}
