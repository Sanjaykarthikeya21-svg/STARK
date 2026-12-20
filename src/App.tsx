/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { SceneCanvas } from './3d/components/SceneCanvas';
import { PortalGate } from './components/PortalGate';
import { StudentLoginPage } from './components/StudentLoginPage';
import { StudentSignupPage } from './components/StudentSignupPage';
import { AdminLoginPage } from './components/AdminLoginPage';
import { ForcePasswordChangeView } from './components/ForcePasswordChangeView';
import { PolicyNoticeModal } from './components/PolicyNoticeModal';
import { StudentHomeView } from './components/StudentHomeView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { LandingOverlay } from './components/LandingOverlay';
import { QuestOverlay } from './components/QuestOverlay';
import { DevHudDock } from './components/DevHudDock';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PaletteAuditOverlay } from './components/PaletteAuditOverlay';
import { Button } from './components/ui/button';
import { isStaffRole } from './schemas/domain';
import { useAuthStore } from './state/authStore';
import { useQuestStore } from './state/questStore';

export default function App() {
  const screen = useAuthStore((s) => s.screen);
  const user = useAuthStore((s) => s.user);
  const sandboxMode = useAuthStore((s) => s.sandboxMode);
  const idleTimeoutMinutes = useAuthStore((s) => s.idleTimeoutMinutes);
  const syncFromLocation = useAuthStore((s) => s.syncFromLocation);
  const dispatchAppEvent = useAuthStore((s) => s.dispatchAppEvent);
  const touchActivity = useAuthStore((s) => s.touchActivity);
  const logout = useAuthStore((s) => s.logout);
  const recordQuestCompletion = useAuthStore((s) => s.recordQuestCompletion);
  const syncPendingCompletions = useAuthStore((s) => s.syncPendingCompletions);

  const phase = useQuestStore((s) => s.phase);
  const chestOpened = useQuestStore((s) => s.chestOpened);
  const activeQuestId = useQuestStore((s) => s.activeQuestId);
  const activeDecorationId = useQuestStore((s) => s.activeDecorationId);
  const activeTopicId = useQuestStore((s) => s.activeTopicId);
  const answeredCorrectly = useQuestStore((s) => s.answeredCorrectly);
  const reducedMotion = useQuestStore((s) => s.reducedMotion);
  const highContrast = useQuestStore((s) => s.highContrast);
  const liveAnnouncement = useQuestStore((s) => s.liveAnnouncement);
  const hudExpanded = useQuestStore((s) => s.hudExpanded);
  const setHudExpanded = useQuestStore((s) => s.setHudExpanded);
  const moveFocus = useQuestStore((s) => s.moveFocus);
  const selectOption = useQuestStore((s) => s.selectOption);
  const completeTransition = useQuestStore((s) => s.completeTransition);
  const completeUnlock = useQuestStore((s) => s.completeUnlock);
  const replayLock = useQuestStore((s) => s.replayLock);

  useEffect(() => {
    syncFromLocation();
    const onPopState = () => syncFromLocation();
    const onOnline = () => {
      void syncPendingCompletions();
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('online', onOnline);
    };
  }, [syncFromLocation, syncPendingCompletions]);

  useEffect(() => {
    if (!user) return;
    const onActivity = () => touchActivity();
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    const interval = window.setInterval(() => {
      const elapsedMs = Date.now() - useAuthStore.getState().lastActivityMs;
      if (elapsedMs >= idleTimeoutMinutes * 60_000) {
        void logout();
      }
    }, 30_000);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      window.clearInterval(interval);
    };
  }, [user, idleTimeoutMinutes, touchActivity, logout]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    document.documentElement.dataset.highContrast = String(highContrast);
  }, [highContrast]);

  useEffect(() => {
    if (screen !== 'QuestSandbox' && useQuestStore.getState().phase !== 'landing') {
      useQuestStore.getState().resetToLanding();
    }
  }, [screen]);

  // Safety fallback timers so phase progression never stalls if WebGL is lost or throttled
  useEffect(() => {
    if (phase === 'transitioning') {
      const timer = window.setTimeout(() => {
        completeTransition();
      }, 1650);
      return () => window.clearTimeout(timer);
    }
    if (phase === 'unlocking') {
      const timer = window.setTimeout(() => {
        completeUnlock();
      }, 1350);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [phase, completeTransition, completeUnlock]);

  const lastReportedCompletionRef = useRef<string | null>(null);

  useEffect(() => {
    if (phase !== 'unlocked') {
      lastReportedCompletionRef.current = null;
      return;
    }
    if (
      chestOpened &&
      !sandboxMode &&
      user?.role === 'student' &&
      activeQuestId &&
      answeredCorrectly.length > 0
    ) {
      const completionKey = `${activeQuestId}:${answeredCorrectly.join(',')}`;
      if (lastReportedCompletionRef.current === completionKey) return;
      lastReportedCompletionRef.current = completionKey;
      void recordQuestCompletion({
        questId: activeQuestId,
        decorationId: activeDecorationId,
        topicId: activeTopicId,
        answeredQuestionIds: answeredCorrectly,
      });
    }
  }, [
    phase,
    chestOpened,
    sandboxMode,
    user,
    activeQuestId,
    activeDecorationId,
    activeTopicId,
    answeredCorrectly,
    recordQuestCompletion,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextField =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'SELECT');

      if (isTextField) return;

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setHudExpanded(!hudExpanded);
        return;
      }

      if (screen !== 'QuestSandbox') return;
      const state = useQuestStore.getState();

      if (state.phase === 'unlocked' && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        replayLock();
        return;
      }
      if (state.phase !== 'quest') return;

      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (target && target.tagName === 'BUTTON') return;
        e.preventDefault();
        const opt = state.question.options[state.focusedOptionIndex];
        if (opt) selectOption(opt.id);
      } else if (/^[1-4]$/.test(e.key)) {
        const index = Number(e.key) - 1;
        const opt = state.question.options[index];
        if (opt) {
          e.preventDefault();
          selectOption(opt.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [screen, hudExpanded, setHudExpanded, moveFocus, selectOption, replayLock]);

  const handleExitQuest = () => {
    if (user && isStaffRole(user.role)) {
      dispatchAppEvent({ type: 'EXIT_QUEST_TO_ADMIN' });
    } else {
      dispatchAppEvent({ type: 'EXIT_QUEST_TO_STUDENT' });
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-plum text-ivory">
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      <SceneCanvas />

      {screen === 'LoggedOut' && <PortalGate />}
      {screen === 'StudentLogin' && <StudentLoginPage />}
      {screen === 'StudentSignup' && <StudentSignupPage />}
      {screen === 'AdminLogin' && <AdminLoginPage />}
      {screen === 'ForcePasswordChange' && <ForcePasswordChangeView />}
      {screen === 'StudentHome' && <StudentHomeView />}
      {screen === 'AdminDashboard' && <AdminDashboardView />}

      {screen === 'QuestSandbox' && (
        <>
          {(phase === 'landing' || phase === 'transitioning') && <LandingOverlay />}
          <QuestOverlay />
          <div className="pointer-events-auto fixed right-5 bottom-20 z-30 flex items-center gap-2">
            {sandboxMode && (
              <span className="rounded-lg border border-sand bg-plum px-3 py-2 text-sm font-medium text-white">
                Sandbox preview (no progress saved)
              </span>
            )}
            <Button variant="secondary" size="compact" onClick={handleExitQuest}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{user && isStaffRole(user.role) ? 'Back to console' : 'Back to library'}</span>
            </Button>
          </div>
        </>
      )}

      {(screen === 'StudentHome' || screen === 'QuestSandbox') && <PolicyNoticeModal />}
      <OfflineIndicator />
      <PaletteAuditOverlay />
      <DevHudDock />
    </div>
  );
}
