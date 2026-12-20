import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
} from 'lucide-react';
import { authAdapter } from '../auth/authAdapter';
import { Button } from './ui/button';
import { useAuthStore } from '../state/authStore';

/**
 * Dedicated Student Sign Up page (/signup).
 * Invite-code gated, strictly creates student accounts (never staff/admin).
 * Accounts remain pending until the school records guardian consent.
 */
export function StudentSignupPage() {
  const [inviteCode, setInviteCode] = useState('');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [className, setClassName] = useState('');
  const [section, setSection] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [devHintCode, setDevHintCode] = useState<string | null>(null);
  const [openLoginMode, setOpenLoginMode] = useState(false);
  const [created, setCreated] = useState<{
    username: string;
    schoolName: string;
    pendingConsent: boolean;
  } | null>(null);

  const signupStudent = useAuthStore((s) => s.signupStudent);
  const loginError = useAuthStore((s) => s.loginError);
  const isSubmitting = useAuthStore((s) => s.isSubmitting);
  const clearLoginError = useAuthStore((s) => s.clearLoginError);
  const dispatchAppEvent = useAuthStore((s) => s.dispatchAppEvent);

  useEffect(() => {
    let active = true;
    void authAdapter.fetchDemoInviteHint().then((hint) => {
      if (active && hint) setDevHintCode(hint);
    });
    void authAdapter.fetchOpenLoginMode().then((enabled) => {
      if (active) setOpenLoginMode(enabled);
    });
    return () => {
      active = false;
    };
  }, []);

  const displayedError = localError ?? loginError;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearLoginError();

    if (!openLoginMode && password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }

    const res = await signupStudent({
      inviteCode: inviteCode.trim().toUpperCase(),
      name: name.trim(),
      identifier: identifier.trim().toLowerCase(),
      className: className.trim(),
      section: section.trim().toUpperCase(),
      rollNumber: rollNumber.trim(),
      password,
    });

    if (res.ok && !res.session) {
      setCreated({
        username: res.username,
        schoolName: res.schoolName,
        pendingConsent: res.pendingConsent,
      });
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between overflow-y-auto p-5 sm:p-8">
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

      <main className="mx-auto my-6 w-full max-w-lg pb-12">
        {created ? (
          <section
            className="stark-glass-input pointer-events-auto rounded-2xl p-6 text-center sm:p-8"
            aria-labelledby="signup-success-heading"
          >
            <CheckCircle2 className="mx-auto h-10 w-10 text-sand" aria-hidden="true" />
            <h1
              id="signup-success-heading"
              className="mt-4 font-display text-3xl font-semibold text-white"
            >
              Account created
            </h1>
            <p className="mt-3 text-base text-ivory">
              Welcome! Your student username{' '}
              <span className="font-mono font-medium text-white">{created.username}</span>{' '}
              has been registered for <span className="text-white">{created.schoolName}</span>.
            </p>
            {created.pendingConsent ? (
              <p className="mt-3 rounded-xl border border-sand bg-plum p-3.5 text-sm text-white">
                Your account is pending guardian consent approval. Ask your teacher or school office to activate it before you sign in.
              </p>
            ) : (
              <p className="mt-3 rounded-xl border border-lavender/55 bg-plum p-3.5 text-sm text-ivory">
                Your account is ready immediately. Continue to student sign in to open your Quest Library.
              </p>
            )}
            <Button
              variant="primary"
              className="mt-6 w-full"
              onClick={() => dispatchAppEvent({ type: 'OPEN_STUDENT_LOGIN' })}
            >
              <span>Go to student sign in</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </section>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="stark-glass-input pointer-events-auto rounded-2xl p-6 sm:p-8"
            aria-labelledby="student-signup-heading"
            noValidate
          >
            <div className="flex items-center gap-3">
              <GraduationCap className="h-7 w-7 text-sand" aria-hidden="true" />
              <h1
                id="student-signup-heading"
                className="font-display text-3xl font-semibold text-white"
              >
                Create student account
              </h1>
            </div>
            <p className="mt-2 text-base text-ivory">
              {openLoginMode
                ? 'Create your account to jump straight into your Quest Library and upload notes, PDFs, or images.'
                : 'Use your school invite code to join your class quest library. No email is required.'}
            </p>
            {openLoginMode && (
              <p className="mt-3 rounded-xl border border-lavender/55 bg-plum px-3.5 py-2.5 text-sm text-ivory">
                Preview mode: invite code and password rules are optional — create an account and start right away.
              </p>
            )}

            <div className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="signup-invite"
                  className="block text-base font-medium text-white"
                >
                  School invite code
                </label>
                <input
                  id="signup-invite"
                  name="inviteCode"
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => {
                    setInviteCode(e.target.value.toUpperCase());
                    setLocalError(null);
                    clearLoginError();
                  }}
                  placeholder="Enter class invite code"
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 font-mono text-base uppercase tracking-wider text-ivory placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-ivory/60 focus:border-sand"
                />
                {devHintCode && (
                  <p className="mt-1.5 text-sm text-ivory">
                    DEV ONLY invite code: <span className="font-mono text-white">{devHintCode}</span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="signup-name" className="block text-base font-medium text-white">
                    Full name
                  </label>
                  <input
                    id="signup-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setLocalError(null);
                      clearLoginError();
                    }}
                    placeholder="e.g. Riya Sharma"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
                  />
                </div>

                <div>
                  <label htmlFor="signup-username" className="block text-base font-medium text-white">
                    Username
                  </label>
                  <input
                    id="signup-username"
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      setLocalError(null);
                      clearLoginError();
                    }}
                    placeholder="e.g. riya.sharma"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="signup-class" className="block text-base font-medium text-white">
                    Class
                  </label>
                  <input
                    id="signup-class"
                    name="className"
                    type="text"
                    required
                    value={className}
                    onChange={(e) => {
                      setClassName(e.target.value);
                      setLocalError(null);
                      clearLoginError();
                    }}
                    placeholder="8"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-3 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
                  />
                </div>
                <div>
                  <label htmlFor="signup-section" className="block text-base font-medium text-white">
                    Section
                  </label>
                  <input
                    id="signup-section"
                    name="section"
                    type="text"
                    required
                    value={section}
                    onChange={(e) => {
                      setSection(e.target.value.toUpperCase());
                      setLocalError(null);
                      clearLoginError();
                    }}
                    placeholder="A"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-3 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
                  />
                </div>
                <div>
                  <label htmlFor="signup-roll" className="block text-base font-medium text-white">
                    Roll no.
                  </label>
                  <input
                    id="signup-roll"
                    name="rollNumber"
                    type="text"
                    required
                    value={rollNumber}
                    onChange={(e) => {
                      setRollNumber(e.target.value);
                      setLocalError(null);
                      clearLoginError();
                    }}
                    placeholder="105"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-3 py-2.5 font-mono text-base text-ivory placeholder:font-sans placeholder:text-ivory/60 focus:border-sand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="signup-password" className="block text-base font-medium text-white">
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="signup-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setLocalError(null);
                        clearLoginError();
                      }}
                      placeholder="8+ chars, letter & number"
                      className="min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 pr-11 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-ivory hover:text-white"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="signup-confirm" className="block text-base font-medium text-white">
                    Confirm password
                  </label>
                  <input
                    id="signup-confirm"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setLocalError(null);
                      clearLoginError();
                    }}
                    placeholder="Repeat password"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 py-2.5 text-base text-ivory placeholder:text-ivory/60 focus:border-sand"
                  />
                </div>
              </div>
            </div>

            {displayedError && (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-sand bg-plum p-3.5 text-base font-medium text-white"
              >
                {displayedError}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              disabled={isSubmitting}
              className="mt-6 w-full"
            >
              <span>
                {isSubmitting
                  ? 'Creating account…'
                  : openLoginMode
                    ? 'Create account & start'
                    : 'Create account'}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>

            <p className="mt-5 text-center text-sm text-ivory">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => dispatchAppEvent({ type: 'OPEN_STUDENT_LOGIN' })}
                className="cursor-pointer font-medium text-white underline decoration-sand underline-offset-4 hover:text-sand"
              >
                Sign in
              </button>
            </p>
          </form>
        )}
      </main>

      <div className="h-14" aria-hidden="true" />
    </div>
  );
}
