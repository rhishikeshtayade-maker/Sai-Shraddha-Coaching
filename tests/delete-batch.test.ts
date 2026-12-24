import test from "node:test";
import assert from "node:assert/strict";

interface BatchRow {
  id: string;
  institute_id: string;
  class_id: string | null;
  name: string;
  status: "active" | "inactive";
  deleted_at: string | null;
}

interface MockDb {
  batches: BatchRow[];
  batch_students: { id: string; institute_id: string; batch_id: string; student_id: string; status: "active" | "removed" }[];
  batch_teachers: { id: string; institute_id: string; batch_id: string; teacher_id: string; status: "active" | "removed" }[];
  attendance_sessions: { id: string; institute_id: string; batch_id: string }[];
  classes: { id: string; institute_id: string }[];
  students: { id: string; institute_id: string }[];
  payments: { id: string; institute_id: string; amount: number }[];
  audit_logs: { institute_id: string; actor_id: string; action: string; entity_id: string }[];
}

function deleteBatchSafelyTx(
  db: MockDb,
  actor: { id: string; institute_id: string; role: "admin" | "teacher" | "student" },
  batchId: string,
  confirmationName: string,
  simulateFailure = false
) {
  const snapshot: MockDb = JSON.parse(JSON.stringify(db));
  try {
    if (actor.role !== "admin") {
      throw new Error("Unauthorized: admin access required");
    }

    const batch = db.batches.find(
      (b) =>
        b.id === batchId &&
        b.institute_id === actor.institute_id &&
        b.deleted_at === null
    );
    if (!batch) {
      throw new Error("Batch not found or already deleted");
    }

    if (confirmationName.trim() !== batch.name.trim()) {
      throw new Error("Confirmation batch name does not match");
    }

    const enrolledCount = db.batch_students.filter(
      (bs) =>
        bs.batch_id === batchId &&
        bs.institute_id === actor.institute_id &&
        bs.status === "active"
    ).length;

    const attendanceCount = db.attendance_sessions.filter(
      (att) => att.batch_id === batchId && att.institute_id === actor.institute_id
    ).length;

    for (const bs of db.batch_students) {
      if (
        bs.batch_id === batchId &&
        bs.institute_id === actor.institute_id &&
        bs.status === "active"
      ) {
        bs.status = "removed";
      }
    }

    for (const bt of db.batch_teachers) {
      if (
        bt.batch_id === batchId &&
        bt.institute_id === actor.institute_id &&
        bt.status === "active"
      ) {
        bt.status = "removed";
      }
    }

    if (simulateFailure) {
      throw new Error("Simulated DB failure before commit");
    }

    let mode: "hard_delete" | "soft_delete";
    if (attendanceCount === 0) {
      db.batch_students = db.batch_students.filter(
        (bs) => !(bs.batch_id === batchId && bs.institute_id === actor.institute_id)
      );
      db.batch_teachers = db.batch_teachers.filter(
        (bt) => !(bt.batch_id === batchId && bt.institute_id === actor.institute_id)
      );
      db.batches = db.batches.filter(
        (b) => !(b.id === batchId && b.institute_id === actor.institute_id)
      );
      mode = "hard_delete";
    } else {
      batch.deleted_at = "2026-12-02T19:15:00Z";
      batch.status = "inactive";
      batch.class_id = null;
      mode = "soft_delete";
    }

    db.audit_logs.push({
      institute_id: actor.institute_id,
      actor_id: actor.id,
      action: "batch.deleted",
      entity_id: batchId,
    });

    return {
      ok: true,
      mode,
      removedEnrollments: enrolledCount,
      preservedAttendanceSessions: attendanceCount,
    };
  } catch (err) {
    Object.assign(db, snapshot);
    throw err;
  }
}

function createSampleDb(): MockDb {
  return {
    batches: [
      { id: "b-empty", institute_id: "inst-1", class_id: "cls-1", name: "Empty Batch", status: "active", deleted_at: null },
      { id: "b-enrolled", institute_id: "inst-1", class_id: "cls-1", name: "Enrolled Batch", status: "active", deleted_at: null },
      { id: "b-history", institute_id: "inst-1", class_id: "cls-1", name: "History Batch", status: "active", deleted_at: null },
      { id: "b-other", institute_id: "inst-2", class_id: "cls-2", name: "Other Inst Batch", status: "active", deleted_at: null },
    ],
    batch_students: [
      { id: "bs-1", institute_id: "inst-1", batch_id: "b-enrolled", student_id: "stu-1", status: "active" },
      { id: "bs-2", institute_id: "inst-1", batch_id: "b-history", student_id: "stu-1", status: "active" },
    ],
    batch_teachers: [
      { id: "bt-1", institute_id: "inst-1", batch_id: "b-history", teacher_id: "tch-1", status: "active" },
    ],
    attendance_sessions: [
      { id: "att-1", institute_id: "inst-1", batch_id: "b-history" },
      { id: "att-2", institute_id: "inst-1", batch_id: "b-history" },
    ],
    classes: [
      { id: "cls-1", institute_id: "inst-1" },
      { id: "cls-2", institute_id: "inst-2" },
    ],
    students: [{ id: "stu-1", institute_id: "inst-1" }],
    payments: [{ id: "pay-1", institute_id: "inst-1", amount: 5000 }],
    audit_logs: [],
  };
}

test("deleteBatchSafely rejects teachers, students, wrong confirmation name, and cross-institute targets", () => {
  const db = createSampleDb();

  assert.throws(
    () =>
      deleteBatchSafelyTx(
        db,
        { id: "tch-1", institute_id: "inst-1", role: "teacher" },
        "b-empty",
        "Empty Batch"
      ),
    /Unauthorized/
  );

  assert.throws(
    () =>
      deleteBatchSafelyTx(
        db,
        { id: "stu-1", institute_id: "inst-1", role: "student" },
        "b-empty",
        "Empty Batch"
      ),
    /Unauthorized/
  );

  assert.throws(
    () =>
      deleteBatchSafelyTx(
        db,
        { id: "adm-1", institute_id: "inst-1", role: "admin" },
        "b-other",
        "Other Inst Batch"
      ),
    /Batch not found/
  );

  assert.throws(
    () =>
      deleteBatchSafelyTx(
        db,
        { id: "adm-1", institute_id: "inst-1", role: "admin" },
        "b-empty",
        "Wrong Name"
      ),
    /does not match/
  );
});

test("deleteBatchSafely rolls back completely on failure", () => {
  const db = createSampleDb();

  assert.throws(
    () =>
      deleteBatchSafelyTx(
        db,
        { id: "adm-1", institute_id: "inst-1", role: "admin" },
        "b-enrolled",
        "Enrolled Batch",
        true
      ),
    /Simulated DB failure/
  );

  assert.equal(db.batches.length, 4);
  assert.equal(db.batch_students[0].status, "active");
  assert.equal(db.audit_logs.length, 0);
});

test("deleteBatchSafely handles empty batch, enrolled students, and attendance history preservation", () => {
  const db = createSampleDb();
  const admin = { id: "adm-1", institute_id: "inst-1", role: "admin" as const };

  // 1. Empty batch -> hard delete
  const resEmpty = deleteBatchSafelyTx(db, admin, "b-empty", "Empty Batch");
  assert.equal(resEmpty.mode, "hard_delete");
  assert.equal(db.batches.some((b) => b.id === "b-empty"), false);

  // 2. Batch with enrolled student and no attendance -> hard delete + student preserved
  const resEnrolled = deleteBatchSafelyTx(db, admin, "b-enrolled", "Enrolled Batch");
  assert.equal(resEnrolled.mode, "hard_delete");
  assert.equal(resEnrolled.removedEnrollments, 1);
  assert.equal(db.students.length, 1);
  assert.equal(db.classes.length, 2);

  // 3. Batch with attendance history -> soft delete, class_id unlinked, attendance & payments preserved
  const resHistory = deleteBatchSafelyTx(db, admin, "b-history", "History Batch");
  assert.equal(resHistory.mode, "soft_delete");
  assert.equal(resHistory.removedEnrollments, 1);
  assert.equal(resHistory.preservedAttendanceSessions, 2);

  const archived = db.batches.find((b) => b.id === "b-history");
  assert.ok(archived);
  assert.ok(archived.deleted_at !== null);
  assert.equal(archived.status, "inactive");
  assert.equal(archived.class_id, null);

  assert.equal(db.attendance_sessions.length, 2);
  assert.equal(db.payments.length, 1);
  assert.equal(db.classes.length, 2);
  assert.equal(db.students.length, 1);
  assert.equal(db.audit_logs.length, 3);
});
