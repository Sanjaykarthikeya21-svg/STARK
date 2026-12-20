import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Shield, ShieldCheck } from 'lucide-react';
import { authAdapter } from '../auth/authAdapter';
import { Button } from './ui/button';
import { useAuthStore } from '../state/authStore';

/**
 * Dedicated Staff / Admin Login page (/login/admin).
 * Distinct asymmetric two-column layout; zero role toggle.
 * Mandatory Step 2 TOTP MFA verification for super_admin and teacher accounts.
 */
export function AdminLoginPage() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [sharedComputer, setSharedComputer] = useState(false);
  const [openLoginMode, setOpenLoginMode] = useState(false);

  const loginStaffStep1 = useAuthStore((s) => s.loginStaffStep1);
  const verifyStaffMfa = useAuthStore((s) => s.verifyStaffMfa);
  const cancelMfa = useAuthStore((s) => s.cancelMfa);
  const mfaChallengeToken = useAuthStore((s) => s.mfaChallengeToken);
  const devTotpHint = useAuthStore((s) => s.devTotpHint);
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

  const handlePasswordStep = async (e: FormEvent) => {
    e.preventDefault();
    await loginStaffStep1(identifier.trim(), password, sharedComputer);
  };

  const handleMfaStep = async (e: FormEvent) => {
    e.preventDefault();
    await verifyStaffMfa(totpCode.trim());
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

      <main className="mx-auto w-full max-w-4xl pb-12">
        <div className="stark-glass-panel pointer-events-auto grid grid-cols-1 overflow-hidden rounded-2xl md:grid-cols-12">
          <section className="flex flex-col justify-between border-b border-lavender/45 bg-plum/95 p-7 md:col-span-5 md:border-b-0 md:border-r">
            <div>
              <Shield className="h-8 w-8 text-lavender" aria-hidden="true" />
              <h1
                id="admin-login-heading"
                className="mt-5 font-display text-3xl font-semibold text-white"
                style={{ textWrap: 'balance' }}
              >
                Educator console
              </h1>
              <p className="mt-3 text-base leading-relaxed text-ivory">
                Restricted portal for school administrators and teachers. Multi-factor authentication is required on every sign-in.
              </p>
            </div>
            <div className="mt-8 space-y-1.5 border-t border-lavender/35 pt-4 text-sm text-ivory">
              <p>School-scoped access control</p>
              <p>Mandatory TOTP multi-factor check</p>
              <p>Separate from student sign-in</p>
            </div>
          </section>

          {!mfaChallengeToken ? (
            <form
              onSubmit={handlePasswordStep}
              className="p-7 sm:p-8 md:col-span-7"
              aria-labelledby="admin-login-heading"
              noValidate
            >
              <h2 className="font-display text-xl font-semibold text-white">
                {openLoginMode ? 'Staff credentials' : 'Step 1 of 2 · Staff credentials'}
              </h2>

              {openLoginMode && (
                <p className="mt-3 rounded-xl border border-lavender/55 bg-plum px-3.5 py-2.5 text-sm text-ivory">
                  Preview mode: enter any email and password (or leave blank) to open the console.
                </p>
              )}

              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="admin-email"
                    className="block text-base font-medium text-white"
                  >
                    Staff email
                  </label>
                  <input
                    id="admin-email"
                    name="identifier"
                    type="email"
                    autoComplete="email"
                    required
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      clearLoginError();
                    }}
                    placeholder="name@school.edu"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-base font-medium text-white"
                  >
                    Password
                  </label>
                  <input
                    id="admin-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearLoginError();
                    }}
                    placeholder="Enter educator password"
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
                  <span>Shared classroom computer</span>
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
                disabled={isSubmitting}
                className="mt-6 w-full"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSubmitting
                    ? 'Checking…'
                    : openLoginMode
                      ? 'Open educator console'
                      : 'Continue to MFA verification'}
                </span>
              </Button>
            </form>
          ) : (
            <form
              onSubmit={handleMfaStep}
              className="p-7 sm:p-8 md:col-span-7"
              aria-labelledby="mfa-heading"
              noValidate
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-6 w-6 text-sand" aria-hidden="true" />
                <h2 id="mfa-heading" className="font-display text-xl font-semibold text-white">
                  Step 2 of 2 · Authenticator code
                </h2>
              </div>
              <p className="mt-2 text-base text-ivory">
                Enter the 6-digit code from your authenticator app to open the console.
              </p>

              <div className="mt-5">
                <label htmlFor="totp-code" className="block text-base font-medium text-white">
                  6-digit TOTP code
                </label>
                <input
                  id="totp-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => {
                    setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    clearLoginError();
                  }}
                  placeholder="000000"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 font-mono text-xl tracking-widest text-white placeholder:text-ivory/50 focus:border-sand"
                />
              </div>

              {devTotpHint && (
                <p className="mt-3 rounded-lg border border-lavender/50 bg-plum p-3 text-sm text-ivory">
                  DEV ONLY preview code: <span className="font-mono text-white">{devTotpHint}</span>
                </p>
              )}

              {loginError && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-sand bg-plum p-3.5 text-base font-medium text-white"
                >
                  {loginError}
                </p>
              )}

              <div className="mt-6 flex items-center gap-3">
                <Button variant="secondary" onClick={cancelMfa}>
                  Start over
                </Button>
                <Button type="submit" variant="primary" disabled={isSubmitting} className="flex-1">
                  <span>{isSubmitting ? 'Verifying…' : 'Verify & sign in'}</span>
                </Button>
              </div>
            </form>
          )}
        </div>
      </main>

      <div className="h-14" aria-hidden="true" />
    </div>
  );
}
