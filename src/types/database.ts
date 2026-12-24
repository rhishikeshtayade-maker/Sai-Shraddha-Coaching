export type UserRole = "admin" | "tutor" | "student" | "parent" | "pending";
export type InstituteStatus = "active" | "suspended";
export type StudentStatus = "active" | "inactive" | "archived";
export type BatchStatus = "active" | "inactive";
export type EnrollmentStatus = "active" | "removed";
export type ClassStatus = "active" | "archived";
export type DayOfWeek = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface Institute {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  timezone: string;
  currency: string;
  academic_year: string;
  status: InstituteStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Profile {
  id: string;
  institute_id: string | null;
  role: UserRole;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: string;
  institute_id: string | null;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Subject {
  id: string;
  institute_id: string;
  name: string;
  code: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Parent {
  id: string;
  institute_id: string;
  profile_id: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Student {
  id: string;
  institute_id: string;
  profile_id: string | null;
  student_code: string;
  full_name: string;
  class_grade: string;
  school: string | null;
  student_phone: string | null;
  parent_name: string;
  parent_phone: string;
  parent_email: string | null;
  address: string | null;
  admission_date: string;
  photo_url: string | null;
  notes: string | null;
  status: StudentStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Batch {
  id: string;
  institute_id: string;
  subject_id: string;
  class_id: string | null;
  name: string;
  class_grade: string;
  days_of_week: DayOfWeek[];
  start_time: string;
  end_time: string;
  room: string | null;
  capacity: number | null;
  status: BatchStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface BatchWithSubject extends Batch {
  subjects: { id: string; name: string } | null;
}

export interface BatchStudent {
  id: string;
  institute_id: string;
  batch_id: string;
  student_id: string;
  enrolled_at: string;
  status: EnrollmentStatus;
  created_at: string;
  updated_at: string;
}

export interface EnrollmentCode {
  id: string;
  institute_id: string;
  target_role: "student" | "parent" | "tutor";
  student_id: string | null;
  batch_id: string | null;
  code: string;
  created_by: string | null;
  expires_at: string;
  used_at: string | null;
  used_by: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface BatchTeacher {
  id: string;
  institute_id: string;
  batch_id: string;
  teacher_id: string;
  assigned_by: string | null;
  status: EnrollmentStatus;
  assigned_at: string;
  created_at: string;
  updated_at: string;
}

export type EducationBoard = "CBSE" | "STATE";

export interface AcademicClass {
  id: string;
  institute_id: string;
  name: string;
  board: EducationBoard | null;
  section: string | null;
  academic_year: string;
  status: ClassStatus;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ClassStudent {
  id: string;
  institute_id: string;
  class_id: string;
  student_id: string;
  academic_year: string;
  status: EnrollmentStatus;
  assigned_at: string;
  created_at: string;
  updated_at: string;
}

export interface AuthenticatedContext {
  userId: string;
  email: string;
  profile: Profile;
  institute: Institute | null;
}
