"use server";

import { z } from "zod";
import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/auth/actions";

const saveSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  p256dh: z.string().min(10).max(512),
  auth: z.string().min(8).max(256),
  userAgent: z.string().max(512).optional(),
});

const removeSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
});

export async function savePushSubscriptionAction(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}): Promise<ActionResult> {
  const parsed = saveSubscriptionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid browser push subscription details.",
    };
  }

  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute) {
    return { success: false, error: "Authentication required." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: ctx.userId,
      institute_id: ctx.institute.id,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.p256dh,
      auth: parsed.data.auth,
      user_agent: parsed.data.userAgent ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,endpoint" }
  );

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      return {
        success: false,
        error:
          "Push alerts database table is not set up yet. Please try again later.",
      };
    }
    return { success: false, error: error.message };
  }

  return { success: true };
}

export async function removePushSubscriptionAction(
  endpoint: string
): Promise<ActionResult> {
  const parsed = removeSubscriptionSchema.safeParse({ endpoint });
  if (!parsed.success) {
    return { success: false, error: "Invalid push endpoint." };
  }

  const ctx = await getAuthContext();
  if (!ctx) {
    return { success: false, error: "Authentication required." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", ctx.userId)
    .eq("endpoint", parsed.data.endpoint);

  if (error && error.code !== "42P01" && error.code !== "PGRST205") {
    return { success: false, error: error.message };
  }

  return { success: true };
}
