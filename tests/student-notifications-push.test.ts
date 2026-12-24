import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildFeePaymentNotification,
  buildFeeReminderNotification,
  buildTestResultNotification,
} from "../src/lib/notifications/student-notifications";

test("student notification builders produce exact titles, messages, links, and dedupe keys", () => {
  const payment = buildFeePaymentNotification({
    paymentId: "pay-123",
    amount: 5000,
    receiptNumber: "SSC-0001",
    paymentDate: "2026-12-24",
  });
  assert.equal(payment.type, "fee_payment");
  assert.equal(payment.link_url, "/student/fees");
  assert.equal(payment.dedupe_key, "fee:pay:pay-123");
  assert.match(payment.title, /Payment of .*5,000 received/);
  assert.match(payment.message, /SSC-0001/);

  const reminder = buildFeeReminderNotification({
    feeAccountId: "acc-456",
    amountDue: 2500,
    reminderDate: "2026-12-24",
    structureName: "Annual Tuition",
  });
  assert.equal(reminder.type, "fee_reminder");
  assert.equal(reminder.link_url, "/student/fees");
  assert.equal(reminder.dedupe_key, "fee:due:acc-456:2026-12-24");
  assert.match(reminder.title, /Fee due: .*2,500/);

  const result = buildTestResultNotification({
    testId: "test-789",
    testTitle: "Unit Test 1",
    obtainedMarks: 42.5,
    totalMarks: 50,
  });
  assert.equal(result.type, "test_result");
  assert.equal(result.link_url, "/student/tests/test-789");
  assert.equal(result.dedupe_key, "test:res:test-789");
  assert.equal(result.title, "Results out for Unit Test 1: 42.5/50");
});

test("push_subscriptions migration enforces strict auth.uid() = user_id RLS without destructive SQL", () => {
  const sql = fs.readFileSync(
    path.resolve("supabase/migrations/20261224000003_push_subscriptions.sql"),
    "utf8"
  );
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.push_subscriptions/);
  assert.match(sql, /ALTER TABLE public\.push_subscriptions ENABLE ROW LEVEL SECURITY;/);
  assert.match(sql, /FOR SELECT[\s\S]*auth\.uid\(\) = user_id/);
  assert.match(sql, /FOR INSERT[\s\S]*auth\.uid\(\) = user_id/);
  assert.match(sql, /FOR UPDATE[\s\S]*auth\.uid\(\) = user_id/);
  assert.match(sql, /FOR DELETE[\s\S]*auth\.uid\(\) = user_id/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.push_subscriptions FROM PUBLIC, anon;/);
  assert.doesNotMatch(sql, /\bDROP TABLE\b|\bTRUNCATE\b/i);
});

test("service worker defines push and notificationclick handlers opening safe /student URLs", () => {
  const sw = fs.readFileSync(path.resolve("public/sw.js"), "utf8");
  assert.match(sw, /addEventListener\("push"/);
  assert.match(sw, /addEventListener\("notificationclick"/);
  assert.match(sw, /startsWith\("\/student"\)/);
});

test("student profile renders PushAlertsToggle and fee/test actions trigger notifications", () => {
  const profile = fs.readFileSync(
    path.resolve("src/app/student/(portal)/profile/page.tsx"),
    "utf8"
  );
  assert.match(profile, /<PushAlertsToggle/);

  const feesAction = fs.readFileSync(
    path.resolve("src/lib/actions/fees.ts"),
    "utf8"
  );
  assert.match(feesAction, /buildFeePaymentNotification/);
  assert.match(feesAction, /sendFeeReminderAction/);

  const testsAction = fs.readFileSync(
    path.resolve("src/lib/actions/tests.ts"),
    "utf8"
  );
  assert.match(testsAction, /buildTestResultNotification/);
});
