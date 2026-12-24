"use client";

import * as React from "react";
import { Download, Share, X } from "lucide-react";

const DISMISS_KEY = "ssc_pwa_install_dismissed_v1";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
      true
  );
}

function isIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return isIos && isSafari;
}

export function InstallAppBanner() {
  const [deferredPrompt, setDeferredPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(true);

  React.useEffect(() => {
    if (typeof window === "undefined" || isStandaloneMode()) {
      return;
    }

    try {
      if (window.localStorage.getItem(DISMISS_KEY) === "1") {
        return;
      }
    } catch {
      // Ignore storage access errors in restricted browsers.
    }

    function handleBeforeInstall(event: Event) {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setDismissed(false);
    }

    function handleAppInstalled() {
      setDeferredPrompt(null);
      setShowIosHint(false);
      setDismissed(true);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);

    let timer: number | undefined;
    if (isIosSafari()) {
      timer = window.setTimeout(() => {
        setShowIosHint(true);
        setDismissed(false);
      }, 0);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  function handleDismiss() {
    setDismissed(true);
    setDeferredPrompt(null);
    setShowIosHint(false);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Ignore storage access errors.
    }
  }

  async function handleInstall() {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDismissed(true);
      }
    } catch {
      // Ignore cancelled prompt errors.
    } finally {
      setDeferredPrompt(null);
    }
  }

  if (dismissed || (!deferredPrompt && !showIosHint)) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Install app"
      className="mb-4 rounded-xl border border-sage-border bg-forest-soft px-3.5 py-2.5 flex items-center justify-between gap-3"
    >
      <div className="min-w-0 flex items-center gap-2.5">
        <div className="h-8 w-8 rounded-lg bg-forest text-white flex items-center justify-center shrink-0">
          {deferredPrompt ? (
            <Download className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Share className="h-4 w-4" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-forest truncate">
            Install Sai Shraddha App
          </p>
          <p className="text-[11px] text-foreground-secondary leading-snug">
            {deferredPrompt
              ? "Add to your home screen for faster access."
              : "Tap Share → Add to Home Screen in Safari."}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {deferredPrompt && (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="h-8 px-3 rounded-lg bg-forest text-white text-xs font-semibold hover:bg-forest-hover transition-colors cursor-pointer"
          >
            Install
          </button>
        )}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install app banner"
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-foreground-muted hover:text-foreground hover:bg-white/60 transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
