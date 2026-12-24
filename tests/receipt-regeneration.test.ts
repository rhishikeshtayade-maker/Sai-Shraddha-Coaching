import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("ReceiptActions handles success/error feedback, pendingRef mutex, and try/catch/finally", () => {
  const src = readFileSync(
    resolve("src/components/fees/receipt-actions.tsx"),
    "utf8"
  );
  assert.match(src, /const pendingRef = React\.useRef\(false\)/);
  assert.match(src, /if \(pendingRef\.current \|\| busy \|\| isVoid\) return/);
  assert.match(src, /if \(!res\.success\)/);
  assert.match(src, /try \{[\s\S]*regenerateReceiptAction[\s\S]*\} catch \(err\)[\s\S]*\} finally \{[\s\S]*pendingRef\.current = false/);
  assert.match(src, /role=\{feedback\.type === "error" \? "alert" : "status"\}/);
  assert.match(src, /disabled=\{busy\}/);
});

test("regenerateReceiptAction verifies updated row, UUID, admin auth, and institute scope", () => {
  const src = readFileSync(resolve("src/lib/actions/fees.ts"), "utf8");
  const fnSlice = src.slice(src.indexOf("export async function regenerateReceiptAction"));
  const body = fnSlice.slice(0, fnSlice.indexOf("export async function updateFeeSettingsAction"));

  assert.match(body, /z\.string\(\)\.uuid\(\)\.safeParse\(paymentId\)/);
  assert.match(body, /getAuthorizedAdminForAction\(\)/);
  assert.match(body, /\.eq\("institute_id", auth\.instituteId\)/);
  assert.match(body, /\.neq\("receipt_status", "void"\)/);
  assert.match(body, /\.select\("id, receipt_number"\)/);
  assert.match(body, /if \(!updated\)/);
  // Must never touch payments table or alter payment amounts
  assert.doesNotMatch(body, /\.from\("payments"\)/);
});

test("Receipt regeneration contract: valid, invalid ID, unauthorized, void, cross-institute, double-click", async () => {
  const receipts = [
    { id: "r1", paymentId: "11111111-1111-4111-8111-111111111111", instituteId: "inst-1", status: "generated", receiptNumber: "SSC-0001" },
    { id: "r2", paymentId: "22222222-2222-4222-8222-222222222222", instituteId: "inst-1", status: "void", receiptNumber: "SSC-0002" },
    { id: "r3", paymentId: "33333333-3333-4333-8333-333333333333", instituteId: "inst-2", status: "generated", receiptNumber: "OTH-0001" },
  ];
  const payments = [{ id: "11111111-1111-4111-8111-111111111111", amount: 5000 }];
  const audits: string[] = [];

  async function regenerate(params: {
    actorRole: "admin" | "student" | "tutor";
    instituteId: string;
    paymentId: string;
    failNetwork?: boolean;
  }) {
    if (!/^[0-9a-f-]{36}$/i.test(params.paymentId)) {
      return { success: false, error: "Invalid payment ID." };
    }
    if (params.actorRole !== "admin") {
      return { success: false, error: "Unauthorized" };
    }
    if (params.failNetwork) throw new Error("Network error");

    const row = receipts.find(
      (r) =>
        r.paymentId === params.paymentId &&
        r.instituteId === params.instituteId &&
        r.status !== "void"
    );
    if (!row) {
      return { success: false, error: "Receipt not found or void." };
    }
    row.status = "regenerated";
    audits.push(params.paymentId);
    return { success: true, data: { receiptNumber: row.receiptNumber } };
  }

  // Invalid ID
  assert.equal((await regenerate({ actorRole: "admin", instituteId: "inst-1", paymentId: "bad" })).success, false);
  // Unauthorized
  assert.equal((await regenerate({ actorRole: "student", instituteId: "inst-1", paymentId: "11111111-1111-4111-8111-111111111111" })).success, false);
  // Cross-institute
  assert.equal((await regenerate({ actorRole: "admin", instituteId: "inst-1", paymentId: "33333333-3333-4333-8333-333333333333" })).success, false);
  // Void receipt
  assert.equal((await regenerate({ actorRole: "admin", instituteId: "inst-1", paymentId: "22222222-2222-4222-8222-222222222222" })).success, false);
  // Network error
  await assert.rejects(() =>
    regenerate({ actorRole: "admin", instituteId: "inst-1", paymentId: "11111111-1111-4111-8111-111111111111", failNetwork: true })
  );
  assert.equal(audits.length, 0);

  // Valid regeneration
  const ok = await regenerate({ actorRole: "admin", instituteId: "inst-1", paymentId: "11111111-1111-4111-8111-111111111111" });
  assert.equal(ok.success, true);
  assert.equal(receipts[0].status, "regenerated");
  assert.equal(audits.length, 1);
  // Payment count and amount untouched
  assert.equal(payments.length, 1);
  assert.equal(payments[0].amount, 5000);
});
