import { ShieldCheck } from 'lucide-react';
import { Button } from './ui/button';
import { useAuthStore } from '../state/authStore';

/**
 * Plain-language Privacy Notice & Acceptable Use Policy shown on first login.
 * Explicitly marked for legal review before production school launch.
 */
export function PolicyNoticeModal() {
  const show = useAuthStore((s) => s.showPolicyNotice);
  const acknowledgePolicy = useAuthStore((s) => s.acknowledgePolicy);
  const school = useAuthStore((s) => s.school);

  if (!show) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-modal-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-plum/90 p-6"
    >
      <div className="stark-glass-input max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 sm:p-8 text-ivory">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-7 w-7 text-sand" aria-hidden="true" />
          <h2 id="policy-modal-heading" className="font-display text-2xl font-semibold text-white">
            Privacy Notice & Acceptable Use
          </h2>
        </div>

        <p className="mt-2 rounded-lg border border-sand bg-plum p-3 text-sm font-medium text-white">
          REVIEW WITH LEGAL BEFORE USE — Template draft for {school?.name ?? 'your school'}.
        </p>

        <section className="mt-4 space-y-3 text-base leading-relaxed text-ivory">
          <h3 className="font-display text-lg font-semibold text-white">What we save</h3>
          <p>
            We only save your name, class, section, roll number, username, quiz keys, and earned decorations so your teacher can see your progress. We never save photos of you, track ads, or show your name in public.
          </p>

          <h3 className="font-display text-lg font-semibold text-white">How to stay safe</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>Keep your password secret and sign out on shared classroom computers.</li>
            <li>Only upload school study notes that are safe and belong to your lesson.</li>
            <li>If anything looks wrong, tell your teacher right away.</li>
          </ul>

          <h3 className="font-display text-lg font-semibold text-white">Parent & school rights</h3>
          <p>
            Your parent or guardian can ask the school office to see or delete your learning data at any time.
          </p>
        </section>

        <div className="mt-6 flex justify-end">
          <Button variant="primary" onClick={() => void acknowledgePolicy()}>
            I understand — continue
          </Button>
        </div>
      </div>
    </div>
  );
}
