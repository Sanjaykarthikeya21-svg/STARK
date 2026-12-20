import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, GraduationCap, WifiOff } from 'lucide-react';
import { authAdapter } from '../auth/authAdapter';
import { Button } from './ui/button';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAuthStore } from '../state/authStore';

/**
 * Dedicated Student Login page (/login/student).
 * Centered single-column glass card layout; no role toggle.
 * Rejects staff credentials and unconsented/inactive accounts neutrally.
 */
export function StudentLoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [sharedComputer, setSharedComputer] = useState(true);
  const [openLoginMode, setOpenLoginMode] = useState(false);
  const isOnline = useOnlineStatus();
  const loginStudent = useAuthStore((s) => s.loginStudent);
  const enterOfflineMode = useAuthStore((s) => s.enterOfflineMode);
  const loginError = useAuthStore((s) => s.loginError);
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const clearLoginError = useAuthStore((s) => s.clearLoginError);
  const dispatchAppEvent = useAuthStore((s) => s.dispatchAppEvent);

  useEffect(() => {
    let active = true;
    void authAdapter.fetchOpenLoginMode().then((enabled) => {
      if (active) setOpenLoginMode(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await loginStudent(identifier.trim(), password, sharedComputer);
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-6 sm:p-8">
      <header className="flex items-center justify-between gap-6">
        <span className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          STARK 2K89
        </span>
        <Button
          variant="ghost"
          size="compact"
          className="pointer-events-auto"
          onClick={() => dispatchAppEvent({ type: 'BACK_TO_GATE' })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </Button>
      </header>

      <main className="mx-auto w-full max-w-md pb-12">
        <form
          onSubmit={handleSubmit}
          className="stark-glass-input pointer-events-auto rounded-2xl p-6 sm:p-8"
          aria-labelledby="student-login-heading"
          noValidate
        >
          <div className="flex items-center gap-3">
            <GraduationCap className="h-7 w-7 text-sand" aria-hidden="true" />
            <h1
              id="student-login-heading"
              className="font-display text-3xl font-semibold text-white"
            >
              Student sign in
            </h1>
          </div>
          <p className="mt-2 text-base text-ivory">
            Use your school username and password to open your Quest Library.
          </p>

          {openLoginMode && (
            <p className="mt-3 rounded-xl border border-lavender/55 bg-plum px-3.5 py-2.5 text-sm text-ivory">
              Preview mode: enter any username and password (or leave blank) to sign in.
            </p>
          )}

          <div className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="student-username"
                className="block text-base font-medium text-white"
              >
                Username
              </label>
              <input
                id="student-username"
                name="identifier"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  clearLoginError();
                }}
                placeholder="e.g. aarav.patel"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
              />
            </div>

            <div>
              <label
                htmlFor="student-password"
                className="block text-base font-medium text-white"
              >
                Password
              </label>
              <input
                id="student-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearLoginError();
                }}
                placeholder="Enter your password"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
              />
            </div>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-base text-ivory">
              <input
                type="checkbox"
                checked={sharedComputer}
                onChange={(e) => setSharedComputer(e.target.checked)}
                className="h-5 w-5 rounded border-lavender accent-sand"
              />
              <span>This is a shared computer (shorter timeout)</span>
            </label>
          </div>

          {loginError && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-sand bg-plum p-3.5 text-base font-medium text-white"
            >
              {loginError}
            </p>
          )}

          <Button
            type="submit"
            variant="primary"
            disabled={isSubmitting || !isOnline}
            className="mt-6 w-full"
          >
            <span>
              {!isOnline
                ? 'Sign in unavailable offline'
                : isSubmitting
                  ? 'Signing in…'
                  : 'Open Quest Library'}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="secondary"
            className="mt-3 w-full"
            onClick={() => enterOfflineMode(identifier.trim() || 'Offline Explorer', sharedComputer)}
          >
            <WifiOff className="h-4 w-4 text-sand" aria-hidden="true" />
            <span>Continue offline instead</span>
          </Button>

          <p className="mt-5 text-center text-sm text-ivory">
            New student?{' '}
            <button
              type="button"
              onClick={() => dispatchAppEvent({ type: 'OPEN_STUDENT_SIGNUP' })}
              className="cursor-pointer font-medium text-white underline decoration-sand underline-offset-4 hover:text-sand"
            >
              Create an account
            </button>
          </p>
        </form>
      </main>

      <div className="h-14" aria-hidden="true" />
    </div>
  );
}
