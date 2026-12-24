"use client";

import * as React from "react";
import { Bell, BellOff } from "lucide-react";
import {
  removePushSubscriptionAction,
  savePushSubscriptionAction,
} from "@/lib/actions/push-subscriptions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PushAlertsToggle() {
  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
  const isVapidConfigured = vapidPublicKey.trim().length > 0;
  const [supported, setSupported] = React.useState(false);
  const [enabled, setEnabled] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  React.useEffect(() => {
    const canPush =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;

    let active = true;
    Promise.resolve()
      .then(() => {
        if (!active) return null;
        setSupported(canPush);
        if (!canPush || !isVapidConfigured) return null;
        return navigator.serviceWorker.ready.then((reg) =>
          reg.pushManager.getSubscription()
        );
      })
      .then((sub) => {
        if (active && sub !== null) {
          setEnabled(Boolean(sub));
        }
      })
      .catch(() => {
        // Ignore registration check errors silently on mount.
      });
    return () => {
      active = false;
    };
  }, [isVapidConfigured]);

  async function handleEnable() {
    if (!isVapidConfigured) return;
    setFeedback(null);
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setFeedback({
          type: "error",
          text: "Notification permission was denied. Enable notifications in your browser settings.",
        });
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
      });

      const json = subscription.toJSON();
      const endpoint = json.endpoint ?? subscription.endpoint;
      const p256dh = json.keys?.p256dh ?? "";
      const auth = json.keys?.auth ?? "";

      const res = await savePushSubscriptionAction({
        endpoint,
        p256dh,
        auth,
        userAgent: navigator.userAgent,
      });

      if (!res.success) {
        await subscription.unsubscribe().catch(() => undefined);
        setFeedback({
          type: "error",
          text: res.error ?? "Unable to save push subscription.",
        });
        return;
      }

      setEnabled(true);
      setFeedback({
        type: "success",
        text: "Push alerts enabled on this device.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not enable push alerts on this device.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setFeedback(null);
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe().catch(() => undefined);
        await removePushSubscriptionAction(endpoint);
      }
      setEnabled(false);
      setFeedback({
        type: "success",
        text: "Push alerts turned off for this device.",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Could not disable push alerts right now.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-forest-soft text-forest flex items-center justify-center shrink-0">
            {enabled ? (
              <Bell className="h-4 w-4" aria-hidden="true" />
            ) : (
              <BellOff className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground">
              Push Alerts
            </p>
            <p className="text-xs text-foreground-muted mt-0.5 leading-snug">
              {!isVapidConfigured
                ? "In-app alerts are active in the notification bell at the top of the screen. Lock-screen push alerts are not enabled by the institute yet."
                : supported
                ? enabled
                  ? "Lock-screen alerts are enabled for attendance, fees, and test results."
                  : "Get optional lock-screen alerts on your phone for attendance, fees, and test results."
                : "Your browser does not support Web Push alerts. In-app notifications remain active in the bell menu."}
            </p>
            {feedback && (
              <p
                className={`text-xs mt-1.5 font-medium ${
                  feedback.type === "success"
                    ? "text-success"
                    : feedback.type === "error"
                    ? "text-danger"
                    : "text-foreground-secondary"
                }`}
              >
                {feedback.text}
              </p>
            )}
          </div>
        </div>

        {!isVapidConfigured ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled
            className="shrink-0 w-full sm:w-auto"
          >
            In-App Bell Active
          </Button>
        ) : (
          supported && (
            <Button
              type="button"
              size="sm"
              variant={enabled ? "outline" : "primary"}
              isLoading={busy}
              onClick={enabled ? handleDisable : handleEnable}
              className="shrink-0 w-full sm:w-auto"
            >
              {enabled ? "Disable Push Alerts" : "Enable Push Alerts"}
            </Button>
          )
        )}
      </CardContent>
    </Card>
  );
}
