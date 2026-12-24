import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAttendanceActor } from "@/lib/auth/session";
import {
  generateOfflineMarksTemplateXlsx,
  generateQuestionTemplateXlsx,
} from "@/lib/tests/excel-questions";

async function toWebBody(output: unknown): Promise<ArrayBuffer> {
  if (output instanceof Blob) {
    return output.arrayBuffer();
  }
  if (output instanceof Uint8Array) {
    return output.buffer.slice(
      output.byteOffset,
      output.byteOffset + output.byteLength
    ) as ArrayBuffer;
  }
  const chunks: Uint8Array[] = [];
  for await (const chunk of output as AsyncIterable<Uint8Array>) {
    chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
  }
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged.buffer;
}

export async function GET(request: Request) {
  const auth = await getAuthorizedAttendanceActor();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const type = (searchParams.get("type") ?? "questions").trim();
  const testId = (searchParams.get("testId") ?? "").trim();

  if (type !== "questions" && type !== "offline") {
    return NextResponse.json(
      { error: "Invalid template type. Expected 'questions' or 'offline'." },
      { status: 400 }
    );
  }

  if (type === "offline") {
    if (!testId) {
      return NextResponse.json(
        { error: "testId is required for offline template requests." },
        { status: 400 }
      );
    }

    if (!z.string().uuid().safeParse(testId).success) {
      return NextResponse.json(
        { error: "Invalid testId format." },
        { status: 400 }
      );
    }

    const { data: test, error: testError } = await auth.supabase
      .from("tests")
      .select("id, title, batch_id")
      .eq("id", testId)
      .eq("institute_id", auth.instituteId)
      .is("deleted_at", null)
      .maybeSingle();

    if (testError) {
      return NextResponse.json(
        { error: "Failed to verify test." },
        { status: 500 }
      );
    }

    if (!test) {
      return NextResponse.json({ error: "Test not found." }, { status: 404 });
    }

    if (auth.role === "tutor") {
      const { data: assigned, error: assignErr } = await auth.supabase.rpc(
        "is_tutor_assigned_to_batch",
        { p_batch_id: test.batch_id }
      );
      if (assignErr || !assigned) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
    }

    const { data: enrollments, error: enrollError } = await auth.supabase
      .from("batch_students")
      .select(
        "students!inner ( student_code, full_name, status, deleted_at )"
      )
      .eq("batch_id", test.batch_id)
      .eq("institute_id", auth.instituteId)
      .eq("status", "active");

    if (enrollError) {
      return NextResponse.json(
        { error: "Failed to load enrolled students." },
        { status: 500 }
      );
    }

    const students = (enrollments ?? [])
      .map((r) => {
        const s = Array.isArray(r.students) ? r.students[0] : r.students;
        if (!s || s.deleted_at || s.status === "archived") return null;
        return {
          studentCode: String(s.student_code),
          fullName: String(s.full_name),
        };
      })
      .filter((x): x is { studentCode: string; fullName: string } => x !== null)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    const output = await generateOfflineMarksTemplateXlsx(students);
    const body = await toWebBody(output);

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="offline-marks-template.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const output = await generateQuestionTemplateXlsx();
  const body = await toWebBody(output);

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="sai-shraddha-mcq-template.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
