import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "test-question-images";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: testId } = await context.params;
  if (!z.string().uuid().safeParse(testId).success) {
    return NextResponse.json({ error: "Invalid test ID" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const objectPath = searchParams.get("path")?.trim() ?? "";
  if (!objectPath || objectPath.includes("..")) {
    return NextResponse.json({ error: "Invalid image path" }, { status: 400 });
  }

  const ctx = await getAuthContext();
  if (!ctx || !ctx.institute) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const expectedPrefix = `${ctx.institute.id}/${testId}/`;
  if (!objectPath.startsWith(expectedPrefix)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const supabase = await createClient();

  if (ctx.profile.role === "student") {
    const { data: allowed } = await supabase.rpc("can_student_access_test", {
      p_test_id: testId,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  } else if (ctx.profile.role === "tutor") {
    const { data: allowed } = await supabase.rpc("can_tutor_access_test", {
      p_test_id: testId,
    });
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  } else if (ctx.profile.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: signed, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(objectPath, 300);

  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { error: error?.message ?? "Image not found" },
      { status: 404 }
    );
  }

  return NextResponse.redirect(signed.signedUrl, {
    headers: {
      "Cache-Control": "private, no-store",
    },
  });
}
