import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthorizedAdminForAction } from "@/lib/auth/session";

function escapeCsvCell(value: string | null | undefined): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid class ID" }, { status: 400 });
  }

  const auth = await getAuthorizedAdminForAction();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 401 });
  }

  const { data: cls } = await auth.supabase
    .from("classes")
    .select("id, name, section, academic_year")
    .eq("id", id)
    .eq("institute_id", auth.instituteId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!cls) {
    return NextResponse.json({ error: "Class not found" }, { status: 404 });
  }

  const { data: rows } = await auth.supabase
    .from("class_students")
    .select(
      `
      assigned_at,
      students!inner (
        student_code,
        full_name,
        class_grade,
        student_phone,
        parent_name,
        parent_phone,
        status,
        deleted_at
      )
    `
    )
    .eq("class_id", cls.id)
    .eq("institute_id", auth.instituteId)
    .eq("status", "active")
    .order("assigned_at", { ascending: false });

  const header = [
    "Student ID",
    "Full Name",
    "Class/Grade",
    "Student Phone",
    "Parent Name",
    "Parent Phone",
    "Status",
    "Assigned On",
  ].join(",");

  const lines = (rows ?? [])
    .map((r) => {
      const s = Array.isArray(r.students) ? r.students[0] : r.students;
      if (!s || s.deleted_at || s.status === "archived") return null;
      return [
        escapeCsvCell(s.student_code),
        escapeCsvCell(s.full_name),
        escapeCsvCell(s.class_grade),
        escapeCsvCell(s.student_phone),
        escapeCsvCell(s.parent_name),
        escapeCsvCell(s.parent_phone),
        escapeCsvCell(s.status),
        escapeCsvCell(String(r.assigned_at).slice(0, 10)),
      ].join(",");
    })
    .filter((line): line is string => line !== null);

  const csv = [header, ...lines].join("\r\n");
  const safeFileName = `${cls.name}${cls.section ? `-${cls.section}` : ""}-${cls.academic_year}`
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-");

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeFileName}-students.csv"`,
    },
  });
}
