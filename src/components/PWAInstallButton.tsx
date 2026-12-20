import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { Button } from './ui/button';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        variant="secondary"
        size="compact"
        className="pointer-events-auto"
        onClick={() => void install()}
      >
        <Download className="h-4 w-4 text-sand" aria-hidden="true" />
        <span>Install app</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="secondary"
          size="compact"
          className="pointer-events-auto"
          onClick={() => setShowIOSGuide(true)}
        >
          <Share className="h-4 w-4 text-sand" aria-hidden="true" />
          <span>Install on iOS</span>
        </Button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-heading"
            className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-plum/85 p-4 backdrop-blur-sm"
          >
            <div className="stark-glass-panel w-full max-w-sm rounded-2xl p-6 text-ivory">
              <div className="flex items-start justify-between gap-3">
                <h2
                  id="ios-install-heading"
                  className="font-display text-xl font-semibold text-white"
                >
                  Install STARK 2K89 offline
                </h2>
                <button
                  type="button"
                  aria-label="Close install instructions"
                  onClick={() => setShowIOSGuide(false)}
                  className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-lavender/50 bg-plum text-ivory hover:border-sand hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-base text-ivory">
                <li>
                  Tap the <strong className="text-white">Share</strong> button in Safari.
                </li>
                <li>
                  Scroll down and choose <strong className="text-white">Add to Home Screen</strong>.
                </li>
              </ol>
              <Button
                variant="primary"
                className="mt-5 w-full"
                onClick={() => setShowIOSGuide(false)}
              >
                Got it
              </Button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
