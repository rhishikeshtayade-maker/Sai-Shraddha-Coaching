"use server";

import { z } from "zod";
import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/auth/actions";

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface MyNotificationsPayload {
  items: NotificationItem[];
  unreadCount: number;
}

const uuidSchema = z.string().uuid();

export async function getMyNotificationsAction(): Promise<
  ActionResult<MyNotificationsPayload>
> {
  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute) {
    return { success: false, error: "Authentication required." };
  }

  const supabase = await createClient();

  const [listRes, countRes] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, type, title, message, link_url, is_read, created_at")
      .eq("recipient_profile_id", ctx.userId)
      .eq("institute_id", ctx.institute.id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_profile_id", ctx.userId)
      .eq("institute_id", ctx.institute.id)
      .eq("is_read", false),
  ]);

  if (listRes.error || countRes.error) {
    const err = listRes.error ?? countRes.error;
    // Gracefully handle environments where migration 20261224000001 is pending.
    if (err?.code === "42P01" || err?.code === "PGRST205") {
      return { success: true, data: { items: [], unreadCount: 0 } };
    }
    return {
      success: false,
      error: err?.message ?? "Failed to load notifications.",
    };
  }

  return {
    success: true,
    data: {
      items: (listRes.data ?? []) as NotificationItem[],
      unreadCount: countRes.count ?? 0,
    },
  };
}

export async function markNotificationReadAction(
  notificationId: string
): Promise<ActionResult> {
  if (!uuidSchema.safeParse(notificationId).success) {
    return { success: false, error: "Invalid notification ID." };
  }

  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute) {
    return { success: false, error: "Authentication required." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("recipient_profile_id", ctx.userId)
    .eq("institute_id", ctx.institute.id);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute) {
    return { success: false, error: "Authentication required." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("recipient_profile_id", ctx.userId)
    .eq("institute_id", ctx.institute.id)
    .eq("is_read", false);

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}
