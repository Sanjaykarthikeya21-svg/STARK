import { describe, expect, it } from 'vitest';
import {
  resolveGuardedScreen,
  screenToPath,
  transitionAppScreen,
} from '../state/appMachine';

describe('App-level state machine & route guards', () => {
  it('allows valid login and logout transitions', () => {
    let s = transitionAppScreen('LoggedOut', { type: 'OPEN_STUDENT_LOGIN' });
    expect(s).toBe('StudentLogin');
    s = transitionAppScreen(s, { type: 'AUTH_SUCCESS_STUDENT' });
    expect(s).toBe('StudentHome');
    s = transitionAppScreen(s, { type: 'ENTER_QUEST' });
    expect(s).toBe('QuestSandbox');
    s = transitionAppScreen(s, { type: 'EXIT_QUEST_TO_STUDENT' });
    expect(s).toBe('StudentHome');
    s = transitionAppScreen(s, { type: 'LOGOUT' });
    expect(s).toBe('LoggedOut');
  });

  it('supports forced password change flow on first student login', () => {
    let s = transitionAppScreen('StudentLogin', {
      type: 'AUTH_REQUIRE_PASSWORD_CHANGE',
    });
    expect(s).toBe('ForcePasswordChange');
    expect(screenToPath(s)).toBe('/change-password');
    s = transitionAppScreen(s, { type: 'PASSWORD_CHANGED' });
    expect(s).toBe('StudentHome');
  });

  it('throws on illegal role/screen transitions', () => {
    expect(() =>
      transitionAppScreen('StudentLogin', { type: 'AUTH_SUCCESS_STAFF' }),
    ).toThrow(/Illegal app transition/);
    expect(() =>
      transitionAppScreen('AdminLogin', { type: 'AUTH_SUCCESS_STUDENT' }),
    ).toThrow(/Illegal app transition/);
    expect(() =>
      transitionAppScreen('ForcePasswordChange', { type: 'ENTER_QUEST' }),
    ).toThrow(/Illegal app transition/);
    expect(() =>
      transitionAppScreen('LoggedOut', { type: 'ENTER_QUEST' }),
    ).toThrow(/Illegal app transition/);
  });

  it('redirects unauthorised direct URL navigation to the matching login page', () => {
    expect(resolveGuardedScreen('/admin', null)).toBe('AdminLogin');
    expect(resolveGuardedScreen('/admin', 'student')).toBe('AdminLogin');
    expect(resolveGuardedScreen('/student', null)).toBe('StudentLogin');
    expect(resolveGuardedScreen('/student', 'super_admin')).toBe('StudentLogin');
    expect(resolveGuardedScreen('/student', 'teacher')).toBe('StudentLogin');
    expect(resolveGuardedScreen('/admin', 'super_admin')).toBe('AdminDashboard');
    expect(resolveGuardedScreen('/admin', 'teacher')).toBe('AdminDashboard');
    expect(resolveGuardedScreen('/student', 'student')).toBe('StudentHome');
    expect(resolveGuardedScreen('/student', 'student', true)).toBe(
      'ForcePasswordChange',
    );
  });

  it('maps login and signup screens to canonical paths', () => {
    expect(screenToPath('StudentLogin')).toBe('/login/student');
    expect(screenToPath('StudentSignup')).toBe('/signup');
    expect(screenToPath('AdminLogin')).toBe('/login/admin');
  });

  it('supports student signup transitions and route guards', () => {
    let s = transitionAppScreen('LoggedOut', { type: 'OPEN_STUDENT_SIGNUP' });
    expect(s).toBe('StudentSignup');
    s = transitionAppScreen(s, { type: 'OPEN_STUDENT_LOGIN' });
    expect(s).toBe('StudentLogin');
    s = transitionAppScreen(s, { type: 'OPEN_STUDENT_SIGNUP' });
    expect(s).toBe('StudentSignup');
    s = transitionAppScreen(s, { type: 'BACK_TO_GATE' });
    expect(s).toBe('LoggedOut');

    expect(() =>
      transitionAppScreen('StudentSignup', { type: 'AUTH_SUCCESS_STAFF' }),
    ).toThrow(/Illegal app transition/);
    expect(
      transitionAppScreen('StudentSignup', { type: 'AUTH_SUCCESS_STUDENT' }),
    ).toBe('StudentHome');

    expect(resolveGuardedScreen('/signup', null)).toBe('StudentSignup');
    expect(resolveGuardedScreen('/signup/student', null)).toBe('StudentSignup');
    expect(resolveGuardedScreen('/signup', 'student')).toBe('StudentHome');
    expect(resolveGuardedScreen('/signup/student', 'super_admin')).toBe('AdminDashboard');
    expect(resolveGuardedScreen('/signup', 'teacher')).toBe('AdminDashboard');
    expect(resolveGuardedScreen('/signup', 'student', true)).toBe('ForcePasswordChange');
  });
});

