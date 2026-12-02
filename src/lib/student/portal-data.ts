import { requireStudentPortal } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { Institute, Profile, Student } from "@/types/database";

export interface StudentEnrolledBatch {
  id: string;
  name: string;
  class_grade: string;
  subject_name: string;
  days_of_week: string[];
  start_time: string;
  end_time: string;
  room: string | null;
  enrolled_at: string;
  teacher_names: string[];
}

export interface StudentPortalData {
  userId: string;
  email: string;
  profile: Profile;
  institute: Institute;
  student: Student | null;
  enrolledBatches: StudentEnrolledBatch[];
}

export async function getStudentPortalData(): Promise<StudentPortalData> {
  const ctx = await requireStudentPortal();
  const supabase = await createClient();

  const { data: studentData } = await supabase
    .from("students")
    .select("*")
    .eq("profile_id", ctx.userId)
    .eq("institute_id", ctx.institute.id)
    .is("deleted_at", null)
    .maybeSingle();

  const student = studentData as Student | null;

  if (!student) {
    return {
      userId: ctx.userId,
      email: ctx.email,
      profile: ctx.profile,
      institute: ctx.institute,
      student: null,
      enrolledBatches: [],
    };
  }

  const { data: enrollmentRows } = await supabase
    .from("batch_students")
    .select(
      `
      enrolled_at,
      batches!inner (
        id,
        name,
        class_grade,
        days_of_week,
        start_time,
        end_time,
        room,
        deleted_at,
        subjects ( name )
      )
    `
    )
    .eq("student_id", student.id)
    .eq("institute_id", ctx.institute.id)
    .eq("status", "active")
    .order("enrolled_at", { ascending: false });

  const baseBatches = (enrollmentRows ?? [])
    .map((row) => {
      const b = Array.isArray(row.batches) ? row.batches[0] : row.batches;
      if (!b || b.deleted_at) return null;
      const subj = Array.isArray(b.subjects) ? b.subjects[0] : b.subjects;
      return {
        id: b.id as string,
        name: b.name as string,
        class_grade: b.class_grade as string,
        subject_name: (subj?.name as string) ?? "Subject",
        days_of_week: (b.days_of_week as string[]) ?? [],
        start_time: b.start_time as string,
        end_time: b.end_time as string,
        room: (b.room as string | null) ?? null,
        enrolled_at: row.enrolled_at as string,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const teacherMap = new Map<string, string[]>();
  if (baseBatches.length > 0) {
    try {
      const { data: teacherRows } = await supabase.rpc(
        "get_student_batch_teachers",
        { p_batch_ids: baseBatches.map((b) => b.id) }
      );
      if (Array.isArray(teacherRows)) {
        for (const row of teacherRows as {
          batch_id: string;
          teacher_name: string | null;
        }[]) {
          if (row.batch_id && row.teacher_name) {
            const list = teacherMap.get(row.batch_id) ?? [];
            if (!list.includes(row.teacher_name)) {
              list.push(row.teacher_name);
            }
            teacherMap.set(row.batch_id, list);
          }
        }
      }
    } catch {
      // Non-fatal if teacher-name RPC migration has not yet been applied
    }
  }

  const enrolledBatches: StudentEnrolledBatch[] = baseBatches.map((b) => ({
    ...b,
    teacher_names: teacherMap.get(b.id) ?? [],
  }));

  return {
    userId: ctx.userId,
    email: ctx.email,
    profile: ctx.profile,
    institute: ctx.institute,
    student,
    enrolledBatches,
  };
}
