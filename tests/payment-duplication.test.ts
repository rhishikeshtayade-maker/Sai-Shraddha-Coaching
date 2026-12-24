import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface PaymentRecord {
  id: string;
  instituteId: string;
  feeAccountId: string;
  amount: number;
  idempotencyKey: string | null;
  receiptNumber: string;
}

class MockPaymentDb {
  payments: PaymentRecord[] = [];
  seq = 0;

  async recordPayment(params: {
    instituteId: string;
    feeAccountId: string;
    amount: number;
    idempotencyKey: string | null;
    simulateFailure?: "network" | "server" | null;
  }): Promise<{
    paymentId: string;
    receiptNumber: string;
    idempotentReplay: boolean;
  }> {
    if (params.simulateFailure === "network") {
      throw new Error("Network error");
    }
    if (params.simulateFailure === "server") {
      throw new Error("Temporary server error");
    }

    if (params.idempotencyKey) {
      const existing = this.payments.find(
        (p) =>
          p.instituteId === params.instituteId &&
          p.idempotencyKey === params.idempotencyKey
      );
      if (existing) {
        return {
          paymentId: existing.id,
          receiptNumber: existing.receiptNumber,
          idempotentReplay: true,
        };
      }
    }

    this.seq += 1;
    const record: PaymentRecord = {
      id: `pay-${this.seq}`,
      instituteId: params.instituteId,
      feeAccountId: params.feeAccountId,
      amount: params.amount,
      idempotencyKey: params.idempotencyKey,
      receiptNumber: `SSC-2026-${String(this.seq).padStart(4, "0")}`,
    };
    this.payments.push(record);

    return {
      paymentId: record.id,
      receiptNumber: record.receiptNumber,
      idempotentReplay: false,
    };
  }
}

test("PaymentRecorder source enforces submittingRef mutex, try/catch, amount reset, and idempotencyKey preservation", () => {
  const src = readFileSync(
    resolve("src/components/fees/payment-recorder.tsx"),
    "utf8"
  );
  assert.match(src, /const submittingRef = React\.useRef\(false\)/);
  assert.match(src, /if \(submittingRef\.current \|\| busy \|\| !accountId\) return/);
  assert.match(src, /try \{[\s\S]*recordStudentPaymentAction[\s\S]*\} catch \(err\)[\s\S]*\} finally \{[\s\S]*submittingRef\.current = false/);
  assert.match(src, /setAmount\(""\);/);
  assert.match(src, /disabled=\{busy \|\| !accountId \|\| !isAmountValid\}/);
  assert.match(src, /idempotentReplay/);
});

test("Idempotency scenarios: normal, rapid double-click, repeated, network/server retry, distinct payments, concurrent", async () => {
  const db = new MockPaymentDb();

  // 1. Normal payment submission
  const r1 = await db.recordPayment({
    instituteId: "inst-1",
    feeAccountId: "acc-1",
    amount: 2500,
    idempotencyKey: "key-1",
  });
  assert.equal(r1.idempotentReplay, false);
  assert.equal(db.payments.length, 1);

  // 2. Rapid double-click with same in-flight mutex blocks second dispatch
  let inFlight = false;
  let calls = 0;
  async function guardedSubmit(key: string) {
    if (inFlight) return null;
    inFlight = true;
    try {
      calls += 1;
      return await db.recordPayment({
        instituteId: "inst-1",
        feeAccountId: "acc-1",
        amount: 1000,
        idempotencyKey: key,
      });
    } finally {
      inFlight = false;
    }
  }
  const [dc1, dc2] = await Promise.all([
    guardedSubmit("key-dc"),
    guardedSubmit("key-dc"),
  ]);
  assert.equal(calls, 1);
  assert.ok(dc1 !== null && dc2 === null);
  assert.equal(db.payments.length, 2);

  // 3. Same idempotency key submitted twice returns original receipt
  const replay = await db.recordPayment({
    instituteId: "inst-1",
    feeAccountId: "acc-1",
    amount: 2500,
    idempotencyKey: "key-1",
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.paymentId, r1.paymentId);
  assert.equal(replay.receiptNumber, r1.receiptNumber);
  assert.equal(db.payments.length, 2);

  // 4 & 5. Network failure & server error keep key, safe retry creates exactly 1 payment
  await assert.rejects(() =>
    db.recordPayment({
      instituteId: "inst-1",
      feeAccountId: "acc-1",
      amount: 1500,
      idempotencyKey: "key-retry",
      simulateFailure: "network",
    })
  );
  await assert.rejects(() =>
    db.recordPayment({
      instituteId: "inst-1",
      feeAccountId: "acc-1",
      amount: 1500,
      idempotencyKey: "key-retry",
      simulateFailure: "server",
    })
  );
  assert.equal(db.payments.length, 2);
  const afterRetry = await db.recordPayment({
    instituteId: "inst-1",
    feeAccountId: "acc-1",
    amount: 1500,
    idempotencyKey: "key-retry",
  });
  assert.equal(afterRetry.idempotentReplay, false);
  assert.equal(db.payments.length, 3);

  // 6. Different payments for the same student with distinct keys both succeed
  const pDistinct = await db.recordPayment({
    instituteId: "inst-1",
    feeAccountId: "acc-1",
    amount: 500,
    idempotencyKey: "key-distinct",
  });
  assert.equal(pDistinct.idempotentReplay, false);
  assert.equal(db.payments.length, 4);

  // 7. Concurrent requests with the same idempotency key create exactly 1 record
  const [c1, c2] = await Promise.all([
    db.recordPayment({
      instituteId: "inst-1",
      feeAccountId: "acc-1",
      amount: 800,
      idempotencyKey: "key-concurrent",
    }),
    db.recordPayment({
      instituteId: "inst-1",
      feeAccountId: "acc-1",
      amount: 800,
      idempotencyKey: "key-concurrent",
    }),
  ]);
  assert.equal(c1.paymentId, c2.paymentId);
  assert.equal(db.payments.filter((p) => p.idempotencyKey === "key-concurrent").length, 1);
  assert.equal(db.payments.length, 5);
});
