import test from "node:test";
import assert from "node:assert/strict";

interface ClassRow {
  id: string;
  institute_id: string;
  name: string;
  section: string | null;
  academic_year: string;
  status: "active" | "archived";
  deleted_at: string | null;
}

interface MockClassDb {
  classes: ClassRow[];
  class_students: {
    id: string;
    institute_id: string;
    class_id: string;
    student_id: string;
    status: "active" | "removed";
  }[];
  batches: {
    id: string;
    institute_id: string;
    class_id: string | null;
    status: "active" | "inactive";
    deleted_at: string | null;
  }[];
  attendance_sessions: { id: string; institute_id: string; batch_id: string }[];
  tests: { id: string; institute_id: string; class_id: string }[];
  fee_structures: { id: string; institute_id: string; class_id: string }[];
  payments: { id: string; institute_id: string; amount: number }[];
  students: { id: string; institute_id: string }[];
  audit_logs: {
    institute_id: string;
    actor_id: string;
    action: string;
    entity_id: string;
  }[];
  financial_audit_logs: { id: string; institute_id: string }[];
}

function deleteClassSafelyTx(
  db: MockClassDb,
  actor: { id: string; institute_id: string; role: "admin" | "teacher" | "student" },
  classId: string,
  confirmationName: string,
  simulateFailure = false
) {
  const snapshot: MockClassDb = JSON.parse(JSON.stringify(db));
  try {
    if (actor.role !== "admin") {
      throw new Error("Unauthorized: admin access required");
    }

    const cls = db.classes.find(
      (c) =>
        c.id === classId &&
        c.institute_id === actor.institute_id &&
        c.deleted_at === null
    );
    if (!cls) {
      throw new Error("Class not found or already deleted");
    }

    if (confirmationName.trim() !== cls.name.trim()) {
      throw new Error("Confirmation class name does not match");
    }

    const activeBatchCount = db.batches.filter(
      (b) =>
        b.class_id === classId &&
        b.institute_id === actor.institute_id &&
        b.status === "active" &&
        b.deleted_at === null
    ).length;

    if (activeBatchCount > 0) {
      throw new Error(
        `Cannot delete class with ${activeBatchCount} active batch(es). Please archive, reassign, or delete the active batches first.`
      );
    }

    const totalBatchCount = db.batches.filter(
      (b) => b.class_id === classId && b.institute_id === actor.institute_id
    ).length;

    const enrolledCount = db.class_students.filter(
      (cs) =>
        cs.class_id === classId &&
        cs.institute_id === actor.institute_id &&
        cs.status === "active"
    ).length;

    const historicalStudentCount = db.class_students.filter(
      (cs) => cs.class_id === classId && cs.institute_id === actor.institute_id
    ).length;

    const batchIdsForClass = new Set(
      db.batches
        .filter((b) => b.class_id === classId && b.institute_id === actor.institute_id)
        .map((b) => b.id)
    );
    const attendanceCount = db.attendance_sessions.filter(
      (att) =>
        att.institute_id === actor.institute_id && batchIdsForClass.has(att.batch_id)
    ).length;

    const testsCount = db.tests.filter(
      (t) => t.class_id === classId && t.institute_id === actor.institute_id
    ).length;

    const feeCount = db.fee_structures.filter(
      (f) => f.class_id === classId && f.institute_id === actor.institute_id
    ).length;

    if (simulateFailure) {
      throw new Error("Simulated mid-transaction DB failure");
    }

    let mode: "hard_delete" | "soft_delete";
    if (
      totalBatchCount === 0 &&
      historicalStudentCount === 0 &&
      attendanceCount === 0 &&
      testsCount === 0 &&
      feeCount === 0
    ) {
      db.classes = db.classes.filter(
        (c) => !(c.id === classId && c.institute_id === actor.institute_id)
      );
      mode = "hard_delete";
    } else {
      for (const cs of db.class_students) {
        if (
          cs.class_id === classId &&
          cs.institute_id === actor.institute_id &&
          cs.status === "active"
        ) {
          cs.status = "removed";
        }
      }
      cls.deleted_at = "2026-12-02T19:48:00Z";
      cls.status = "archived";
      mode = "soft_delete";
    }

    db.audit_logs.push({
      institute_id: actor.institute_id,
      actor_id: actor.id,
      action: "class.deleted",
      entity_id: classId,
    });

    return {
      ok: true,
      mode,
      removedEnrollments: enrolledCount,
      preservedBatches: totalBatchCount,
      preservedAttendanceSessions: attendanceCount,
      preservedTests: testsCount,
      preservedFeeStructures: feeCount,
    };
  } catch (err) {
    Object.assign(db, snapshot);
    throw err;
  }
}

function createSampleDb(): MockClassDb {
  return {
    classes: [
      { id: "cls-empty", institute_id: "inst-1", name: "Class 6", section: "A", academic_year: "2026-27", status: "active", deleted_at: null },
      { id: "cls-students", institute_id: "inst-1", name: "Class 7", section: "B", academic_year: "2026-27", status: "active", deleted_at: null },
      { id: "cls-active-batch", institute_id: "inst-1", name: "Class 8", section: null, academic_year: "2026-27", status: "active", deleted_at: null },
      { id: "cls-history", institute_id: "inst-1", name: "Class 9", section: "A", academic_year: "2026-27", status: "active", deleted_at: null },
      { id: "cls-other", institute_id: "inst-2", name: "Class 10", section: "A", academic_year: "2026-27", status: "active", deleted_at: null },
    ],
    class_students: [
      { id: "cs-1", institute_id: "inst-1", class_id: "cls-students", student_id: "stu-1", status: "active" },
      { id: "cs-2", institute_id: "inst-1", class_id: "cls-history", student_id: "stu-1", status: "active" },
    ],
    batches: [
      { id: "b-active", institute_id: "inst-1", class_id: "cls-active-batch", status: "active", deleted_at: null },
      { id: "b-archived", institute_id: "inst-1", class_id: "cls-history", status: "inactive", deleted_at: "2026-11-01T00:00:00Z" },
    ],
    attendance_sessions: [
      { id: "att-1", institute_id: "inst-1", batch_id: "b-archived" },
    ],
    tests: [{ id: "tst-1", institute_id: "inst-1", class_id: "cls-history" }],
    fee_structures: [{ id: "fs-1", institute_id: "inst-1", class_id: "cls-history" }],
    payments: [{ id: "pay-1", institute_id: "inst-1", amount: 7500 }],
    students: [{ id: "stu-1", institute_id: "inst-1" }],
    audit_logs: [],
    financial_audit_logs: [{ id: "fal-1", institute_id: "inst-1" }],
  };
}

test("deleteClassSafely rejects teachers, students, cross-institute, wrong name, and active batches", () => {
  const db = createSampleDb();

  assert.throws(
    () =>
      deleteClassSafelyTx(
        db,
        { id: "tch-1", institute_id: "inst-1", role: "teacher" },
        "cls-empty",
        "Class 6"
      ),
    /Unauthorized/
  );

  assert.throws(
    () =>
      deleteClassSafelyTx(
        db,
        { id: "stu-1", institute_id: "inst-1", role: "student" },
        "cls-empty",
        "Class 6"
      ),
    /Unauthorized/
  );

  assert.throws(
    () =>
      deleteClassSafelyTx(
        db,
        { id: "adm-1", institute_id: "inst-1", role: "admin" },
        "cls-other",
        "Class 10"
      ),
    /Class not found/
  );

  assert.throws(
    () =>
      deleteClassSafelyTx(
        db,
        { id: "adm-1", institute_id: "inst-1", role: "admin" },
        "cls-empty",
        "Wrong Class"
      ),
    /does not match/
  );

  assert.throws(
    () =>
      deleteClassSafelyTx(
        db,
        { id: "adm-1", institute_id: "inst-1", role: "admin" },
        "cls-active-batch",
        "Class 8"
      ),
    /1 active batch/
  );
});

test("deleteClassSafely rolls back completely on failure", () => {
  const db = createSampleDb();
  assert.throws(
    () =>
      deleteClassSafelyTx(
        db,
        { id: "adm-1", institute_id: "inst-1", role: "admin" },
        "cls-students",
        "Class 7",
        true
      ),
    /Simulated mid-transaction/
  );

  assert.equal(db.classes.length, 5);
  assert.equal(db.class_students[0].status, "active");
  assert.equal(db.audit_logs.length, 0);
});

test("deleteClassSafely handles empty class, student memberships, and full historical record preservation", () => {
  const db = createSampleDb();
  const admin = { id: "adm-1", institute_id: "inst-1", role: "admin" as const };

  // 1. Empty class -> hard delete
  const resEmpty = deleteClassSafelyTx(db, admin, "cls-empty", "Class 6");
  assert.equal(resEmpty.mode, "hard_delete");
  assert.equal(db.classes.some((c) => c.id === "cls-empty"), false);

  // 2. Class with enrolled student -> soft delete, membership marked removed, student account preserved
  const resStudents = deleteClassSafelyTx(db, admin, "cls-students", "Class 7");
  assert.equal(resStudents.mode, "soft_delete");
  assert.equal(resStudents.removedEnrollments, 1);
  assert.equal(db.class_students[0].status, "removed");
  assert.equal(db.students.length, 1);

  // 3. Class with archived batch, attendance, tests, and fee structures -> soft delete + full preservation
  const resHistory = deleteClassSafelyTx(db, admin, "cls-history", "Class 9");
  assert.equal(resHistory.mode, "soft_delete");
  assert.equal(resHistory.preservedBatches, 1);
  assert.equal(resHistory.preservedAttendanceSessions, 1);
  assert.equal(resHistory.preservedTests, 1);
  assert.equal(resHistory.preservedFeeStructures, 1);

  const archivedCls = db.classes.find((c) => c.id === "cls-history");
  assert.ok(archivedCls);
  assert.equal(archivedCls.status, "archived");
  assert.ok(archivedCls.deleted_at !== null);

  assert.equal(db.batches.length, 2);
  assert.equal(db.attendance_sessions.length, 1);
  assert.equal(db.tests.length, 1);
  assert.equal(db.fee_structures.length, 1);
  assert.equal(db.payments.length, 1);
  assert.equal(db.financial_audit_logs.length, 1);
  assert.equal(db.students.length, 1);
  assert.equal(db.audit_logs.length, 3);
});
