"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import {
  getMyNotificationsAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
  type NotificationItem,
} from "@/lib/actions/notifications";
import { formatDateTimeIST } from "@/lib/date-format";

interface NotificationBellProps {
  /** Use light styling on dark forest headers (e.g. mobile top bar). */
  inverted?: boolean;
}

export function NotificationBell({ inverted = false }: NotificationBellProps) {
  const router = useRouter();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [items, setItems] = React.useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [markingAll, setMarkingAll] = React.useState(false);

  const loadNotifications = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getMyNotificationsAction();
      if (!res.success || !res.data) {
        setError(res.error ?? "Unable to load notifications.");
        return;
      }
      setItems(res.data.items);
      setUnreadCount(res.data.unreadCount);
    } catch {
      setError("Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    getMyNotificationsAction()
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setItems(res.data.items);
          setUnreadCount(res.data.unreadCount);
        }
      })
      .catch(() => {
        // Defer error display until the user opens the notification dropdown.
      });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleToggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      void loadNotifications();
    }
  }

  async function handleItemClick(item: NotificationItem) {
    if (!item.is_read) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      try {
        await markNotificationReadAction(item.id);
      } catch {
        // Re-sync on next open if network fails.
      }
    }
    setOpen(false);
    router.push(item.link_url || "/student/attendance");
  }

  async function handleMarkAllRead() {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    setError(null);
    try {
      const res = await markAllNotificationsReadAction();
      if (!res.success) {
        setError(res.error ?? "Failed to mark notifications as read.");
        return;
      }
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      setError("Failed to mark notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  }

  const badgeLabel = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="menu"
        className={`relative h-9 w-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
          inverted
            ? "border-white/20 text-white hover:bg-white/10"
            : "border-border bg-surface text-forest hover:bg-sage-soft/50"
        }`}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Notifications list"
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface shadow-lg z-50 overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-border bg-forest-soft/60 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-forest">
              Notifications
              {unreadCount > 0 ? ` (${unreadCount} unread)` : ""}
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={() => void handleMarkAllRead()}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-forest hover:underline disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mark all as read</span>
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-border">
            {loading && items.length === 0 ? (
              <p className="px-4 py-6 text-xs text-foreground-muted text-center">
                Loading notifications...
              </p>
            ) : error ? (
              <p className="px-4 py-5 text-xs text-danger text-center">
                {error}
              </p>
            ) : items.length === 0 ? (
              <p className="px-4 py-6 text-xs text-foreground-muted text-center">
                No notifications yet.
              </p>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => void handleItemClick(item)}
                  className={`w-full text-left px-3.5 py-3 transition-colors cursor-pointer hover:bg-surface-muted/60 ${
                    item.is_read ? "bg-surface" : "bg-sage-soft/40"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                        item.is_read ? "bg-transparent" : "bg-forest"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-foreground-secondary mt-0.5 leading-snug">
                        {item.message}
                      </p>
                      <p className="text-[11px] text-foreground-muted mt-1">
                        {formatDateTimeIST(item.created_at)}
                      </p>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
