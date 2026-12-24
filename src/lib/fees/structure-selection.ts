export interface AssignableStudent {
  id: string;
  student_code: string;
  full_name: string;
  class_grade: string;
}

/**
 * Deduplicate student IDs while preserving insertion order.
 */
export function dedupeStudentIds(ids: readonly string[]): string[] {
  return Array.from(new Set(ids.filter((id) => typeof id === "string" && id.length > 0)));
}

/**
 * Filter students by name, student code, or class grade (case-insensitive).
 */
export function filterStudentsForAssignment<T extends AssignableStudent>(
  students: readonly T[],
  query: string
): T[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...students];

  return students.filter((student) => {
    const name = student.full_name.toLowerCase();
    const code = student.student_code.toLowerCase();
    const grade = student.class_grade.toLowerCase();
    return (
      name.includes(normalized) ||
      code.includes(normalized) ||
      grade.includes(normalized)
    );
  });
}

/**
 * Add every student in `filteredStudents` to the current selection without
 * dropping previously selected students outside the current filter and without
 * introducing duplicate IDs.
 */
export function selectFilteredStudentIds<T extends Pick<AssignableStudent, "id">>(
  currentSelectedIds: readonly string[],
  filteredStudents: readonly T[]
): string[] {
  return dedupeStudentIds([
    ...currentSelectedIds,
    ...filteredStudents.map((student) => student.id),
  ]);
}
