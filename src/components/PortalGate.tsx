import { ArrowRight, GraduationCap, Shield, WifiOff } from 'lucide-react';
import { Button } from './ui/button';
import { PWAInstallButton } from './PWAInstallButton';
import { useAuthStore } from '../state/authStore';

/**
 * Unauthenticated entry gate offering two explicit, separate doors
 * plus direct offline quest mode for no-internet classrooms.
 */
export function PortalGate() {
  const dispatchAppEvent = useAuthStore((s) => s.dispatchAppEvent);
  const enterOfflineMode = useAuthStore((s) => s.enterOfflineMode);

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-6 sm:p-8">
      <header className="flex items-center justify-between gap-4">
        <span className="font-display text-2xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          STARK 2K89
        </span>
        <div className="flex items-center gap-3">
          <PWAInstallButton />
          <span className="hidden text-sm text-ivory sm:inline whitespace-nowrap shrink-0">
            QuestForge Learn
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl pb-12 text-center">
        <h1
          className="font-display text-4xl font-semibold tracking-tight text-white sm:text-5xl"
          style={{ textWrap: 'balance' }}
        >
          Turn every lesson into a 3D treasure quest
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-base text-ivory sm:text-lg">
          Choose your portal to sign in, or launch Offline Quest Mode with no internet needed.
        </p>

        <div className="pointer-events-auto mx-auto mt-8 grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="stark-glass-input flex flex-col justify-between rounded-2xl p-6 text-left">
            <div>
              <GraduationCap className="h-7 w-7 text-sand" aria-hidden="true" />
              <h2 className="mt-4 font-display text-2xl font-semibold text-white">
                Student portal
              </h2>
              <p className="mt-2 text-base text-ivory">
                Explore branch quests, collect padlock keys, and earn topic decorations.
              </p>
            </div>
            <div className="mt-6 space-y-2">
              <Button
                variant="primary"
                className="w-full justify-between"
                onClick={() => dispatchAppEvent({ type: 'OPEN_STUDENT_LOGIN' })}
              >
                <span>Student sign in</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <button
                type="button"
                onClick={() => dispatchAppEvent({ type: 'OPEN_STUDENT_SIGNUP' })}
                className="min-h-[44px] w-full cursor-pointer text-center text-sm font-medium text-ivory underline decoration-sand underline-offset-4 hover:text-white"
              >
                New student? Create an account
              </button>
            </div>
          </div>

          <div className="stark-glass-panel flex flex-col justify-between rounded-2xl p-6 text-left">
            <div>
              <Shield className="h-7 w-7 text-lavender" aria-hidden="true" />
              <h2 className="mt-4 font-display text-2xl font-semibold text-white">
                Educator portal
              </h2>
              <p className="mt-2 text-base text-ivory">
                Manage class rosters, publish branch quests, and preview locks in sandbox mode.
              </p>
            </div>
            <Button
              variant="secondary"
              className="mt-6 w-full justify-between"
              onClick={() => dispatchAppEvent({ type: 'OPEN_ADMIN_LOGIN' })}
            >
              <span>Admin sign in</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="pointer-events-auto mt-5 flex justify-center">
          <Button
            variant="secondary"
            onClick={() => enterOfflineMode('Offline Explorer', false)}
          >
            <WifiOff className="h-4 w-4 text-sand" aria-hidden="true" />
            <span>Play offline (no internet needed)</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </main>

      <div className="h-14" aria-hidden="true" />
    </div>
  );
}
