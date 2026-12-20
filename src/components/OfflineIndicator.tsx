import { CloudOff, RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useAuthStore } from '../state/authStore';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const offlineMode = useAuthStore((s) => s.offlineMode);
  const pendingCount = useAuthStore((s) => s.pendingCompletions.length);

  if (isOnline && !offlineMode && pendingCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 left-5 z-30 flex items-center gap-2 rounded-xl border border-sand bg-plum/95 px-3.5 py-2 text-sm font-medium text-white shadow-lg"
    >
      {!isOnline ? (
        <>
          <WifiOff className="h-4 w-4 shrink-0 text-sand" aria-hidden="true" />
          <span>
            Offline mode — cached quests &amp; local builder active
            {pendingCount > 0 ? ` (${pendingCount} queued)` : ''}
          </span>
        </>
      ) : pendingCount > 0 ? (
        <>
          <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-sand" aria-hidden="true" />
          <span>Syncing {pendingCount} saved quest{pendingCount === 1 ? '' : 's'}…</span>
        </>
      ) : (
        <>
          <CloudOff className="h-4 w-4 shrink-0 text-sand" aria-hidden="true" />
          <span>Offline quest session — saved on this device</span>
        </>
      )}
    </div>
  );
}
