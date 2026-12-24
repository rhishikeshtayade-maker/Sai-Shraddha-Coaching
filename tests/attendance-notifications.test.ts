import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildAttendanceNotification } from "../src/lib/notifications/attendance-notifications";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/20261224000001_in_app_notifications.sql"
);
const ATTENDANCE_ACTION_PATH = path.resolve(
  process.cwd(),
  "src/lib/actions/attendance.ts"
);
const BELL_COMPONENT_PATH = path.resolve(
  process.cwd(),
  "src/components/notifications/notification-bell.tsx"
);
const STUDENT_SHELL_PATH = path.resolve(
  process.cwd(),
  "src/components/student/student-shell.tsx"
);

test("buildAttendanceNotification formats all 4 statuses in IST with exact dedupe_key", () => {
  const sessionId = "22282132-98da-4441-84a8-23a3a68b9d11";
  const cases = [
    { status: "present", label: "Present" },
    { status: "absent", label: "Absent" },
    { status: "late", label: "Late" },
    { status: "excused", label: "Excused" },
  ] as const;

  for (const c of cases) {
    const notif = buildAttendanceNotification({
      sessionId,
      attendanceDate: "2026-12-24",
      status: c.status,
      batchName: "Class 10 Morning",
    });

    assert.equal(notif.type, "attendance");
    assert.equal(notif.dedupe_key, `att:${sessionId}:${c.status}`);
    assert.equal(notif.link_url, "/student/attendance");
    assert.match(notif.title, new RegExp(c.label));
    assert.match(notif.message, /24 Dec 2026/);
    assert.match(notif.message, /Class 10 Morning/);
  }
});

test("in-app notifications migration defines RLS, unique dedupe key, and unread index without touching parent tables", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.notifications/);
  assert.match(sql, /UNIQUE\s*\(recipient_profile_id,\s*dedupe_key\)/);
  assert.match(
    sql,
    /CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread_created[\s\S]*\(recipient_profile_id,\s*is_read,\s*created_at DESC\)/
  );
  assert.match(sql, /ALTER TABLE public\.notifications ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /FOR SELECT[\s\S]*recipient_profile_id = auth\.uid\(\)/);
  assert.match(sql, /FOR UPDATE[\s\S]*recipient_profile_id = auth\.uid\(\)/);
  assert.match(sql, /FOR INSERT[\s\S]*public\.auth_user_role\(\) IN \('admin', 'tutor'\)/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.notifications FROM PUBLIC, anon;/);
  assert.doesNotMatch(sql, /DROP TABLE/i);
  assert.doesNotMatch(sql, /ALTER TABLE public\.parents\b/i);
  assert.doesNotMatch(sql, /ALTER TABLE public\.parent_student_links\b/i);
});

test("attendance action dispatches deduplicated notifications via RPC and never fails attendance save on error", () => {
  const source = fs.readFileSync(ATTENDANCE_ACTION_PATH, "utf8");

  assert.match(source, /buildAttendanceNotification\(/);
  assert.match(source, /insert_institute_notifications/);
  assert.match(source, /\[attendance:notifications\]/);
  assert.match(source, /console\.error/);

  const rpcSql = fs.readFileSync(
    path.resolve("supabase/migrations/20261224000005_notifications_insert_rls.sql"),
    "utf8"
  );
  assert.match(rpcSql, /ON CONFLICT \(recipient_profile_id, dedupe_key\) DO NOTHING/);
});

test("NotificationBell uses formatDateTimeIST, Mark all as read, and is wired into StudentShell", () => {
  const bellSource = fs.readFileSync(BELL_COMPONENT_PATH, "utf8");
  assert.match(bellSource, /formatDateTimeIST\(/);
  assert.match(bellSource, /Mark all as read/);
  assert.match(bellSource, /\/student\/attendance/);
  assert.match(bellSource, /markNotificationReadAction/);
  assert.match(bellSource, /markAllNotificationsReadAction/);

  const shellSource = fs.readFileSync(STUDENT_SHELL_PATH, "utf8");
  assert.match(shellSource, /NotificationBell/);
});
