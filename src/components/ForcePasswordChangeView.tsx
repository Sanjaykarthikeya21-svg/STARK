import { useState, type FormEvent } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { Button } from './ui/button';
import { useAuthStore } from '../state/authStore';

/**
 * Mandatory password-change gate shown on a student's first login
 * or immediately after an administrator password reset.
 */
export function ForcePasswordChangeView() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const user = useAuthStore((s) => s.user);
  const completePasswordChange = useAuthStore((s) => s.completePasswordChange);
  const logout = useAuthStore((s) => s.logout);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await completePasswordChange(currentPassword, newPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center p-6">
      <form
        onSubmit={handleSubmit}
        className="stark-glass-input pointer-events-auto w-full max-w-md rounded-2xl p-6 sm:p-8"
        aria-labelledby="force-pw-heading"
        noValidate
      >
        <div className="flex items-center gap-3">
          <KeyRound className="h-7 w-7 text-sand" aria-hidden="true" />
          <h1 id="force-pw-heading" className="font-display text-2xl font-semibold text-white">
            Choose your password
          </h1>
        </div>
        <p className="mt-2 text-base text-ivory">
          Welcome, {user?.name ?? 'student'}. Please replace your temporary password before entering your quests.
        </p>

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="pw-current" className="block text-base font-medium text-white">
              Temporary password
            </label>
            <input
              id="pw-current"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 text-base text-ivory focus:border-sand"
            />
          </div>
          <div>
            <label htmlFor="pw-new" className="block text-base font-medium text-white">
              New password (8+ chars, letter & number)
            </label>
            <input
              id="pw-new"
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 text-base text-ivory focus:border-sand"
            />
          </div>
          <div>
            <label htmlFor="pw-confirm" className="block text-base font-medium text-white">
              Confirm new password
            </label>
            <input
              id="pw-confirm"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-lavender/65 bg-plum px-4 text-base text-ivory focus:border-sand"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-xl border border-sand bg-plum p-3 text-base font-medium text-white">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center gap-3">
          <Button variant="secondary" onClick={() => void logout()}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign out</span>
          </Button>
          <Button type="submit" variant="primary" disabled={submitting} className="flex-1">
            <span>{submitting ? 'Saving…' : 'Save & continue'}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}
