import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAttendanceActor } from "@/lib/auth/session";
import {
  MAX_QUESTION_IMAGE_BYTES,
  sanitizeImageFilename,
  validateQuestionImageBytes,
} from "@/lib/tests/image-security";

const BUCKET = "test-question-images";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: testId } = await context.params;
  if (!z.string().uuid().safeParse(testId).success) {
    return NextResponse.json({ error: "Invalid test ID" }, { status: 400 });
  }

  const auth = await getAuthorizedAttendanceActor();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const { data: test } = await auth.supabase
    .from("tests")
    .select("id, batch_id")
    .eq("id", testId)
    .eq("institute_id", auth.instituteId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!test) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  if (auth.role === "tutor") {
    const { data: assigned } = await auth.supabase.rpc(
      "is_tutor_assigned_to_batch",
      { p_batch_id: test.batch_id }
    );
    if (!assigned) {
      return NextResponse.json(
        { error: "Not authorized for this batch" },
        { status: 403 }
      );
    }
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Invalid form data" }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Image file is required" }, { status: 400 });
  }

  if (file.size <= 0) {
    return NextResponse.json({ error: "Image file is empty" }, { status: 400 });
  }
  if (file.size > MAX_QUESTION_IMAGE_BYTES) {
    return NextResponse.json(
      {
        error: `Image exceeds ${Math.round(MAX_QUESTION_IMAGE_BYTES / (1024 * 1024))} MB limit`,
      },
      { status: 413 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  const validation = validateQuestionImageBytes({
    filename: file.name,
    declaredMime: file.type || undefined,
    bytes,
  });

  if (!validation.valid || !validation.detectedMime) {
    return NextResponse.json(
      { error: validation.error ?? "Invalid image file" },
      { status: 400 }
    );
  }

  const safeName = sanitizeImageFilename(file.name);
  const objectPath = `${auth.instituteId}/${testId}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await auth.supabase.storage
    .from(BUCKET)
    .upload(objectPath, bytes, {
      contentType: validation.detectedMime,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: uploadError.message || "Failed to upload image to storage" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    path: objectPath,
    previewUrl: `/api/tests/${testId}/images/signed-url?path=${encodeURIComponent(
      objectPath
    )}`,
    metadata: {
      originalName: file.name,
      mimeType: validation.detectedMime,
      sizeBytes: bytes.byteLength,
    },
  });
}
