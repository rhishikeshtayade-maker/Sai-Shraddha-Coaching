import test from "node:test";
import assert from "node:assert/strict";
import {
  roundMoney,
  formatINR,
  amountInWordsINR,
  generateInstallmentSchedule,
  getCalendarMonthBounds,
  calculateMonthlyCollectedFees,
  aggregateConfirmedPaymentsByAccount,
} from "../src/lib/fees/currency";
import {
  createFeeStructureSchema,
  assignFeeStructureSchema,
  recordPaymentSchema,
  correctPaymentSchema,
  feeSettingsSchema,
  resetAllPaymentsSchema,
} from "../src/lib/validations/fees";
import { generateFeeReceiptPdf } from "../src/lib/fees/receipt-pdf";

test("roundMoney rounds floating-point values cleanly to 2 decimals", () => {
  assert.equal(roundMoney(100.005), 100.01);
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
  assert.equal(roundMoney(1999.994), 1999.99);
});

test("formatINR formats Indian Rupee currency with lakhs/crores grouping", () => {
  assert.equal(formatINR(0), "₹0");
  assert.equal(formatINR(125000), "₹1,25,000");
  assert.equal(formatINR(1500.5), "₹1,500.50");
});

test("amountInWordsINR converts rupees and paise accurately", () => {
  assert.equal(amountInWordsINR(0), "Rupees Zero Only");
  assert.equal(amountInWordsINR(1500), "Rupees One Thousand Five Hundred Only");
  assert.equal(
    amountInWordsINR(125000.5),
    "Rupees One Lakh Twenty Five Thousand and Fifty Paise Only"
  );
});

test("generateInstallmentSchedule distributes amounts with exact total sum", () => {
  const monthly = generateInstallmentSchedule({
    totalAmount: 10000,
    installmentCount: 3,
    frequency: "monthly",
    firstDueDate: "2026-06-01",
  });
  assert.equal(monthly.length, 3);
  assert.equal(monthly[0].due_date, "2026-06-01");
  assert.equal(monthly[1].due_date, "2026-07-01");
  assert.equal(monthly[2].due_date, "2026-08-01");
  const monthlySum = roundMoney(
    monthly.reduce((sum, item) => sum + item.amount, 0)
  );
  assert.equal(monthlySum, 10000);

  const quarterly = generateInstallmentSchedule({
    totalAmount: 24000,
    installmentCount: 4,
    frequency: "quarterly",
    firstDueDate: "2026-04-10",
  });
  assert.equal(quarterly.length, 4);
  assert.equal(quarterly[1].due_date, "2026-07-10");
  assert.equal(quarterly[2].due_date, "2026-10-10");
  assert.equal(quarterly[3].due_date, "2027-01-10");
  const quarterlySum = roundMoney(
    quarterly.reduce((sum, item) => sum + item.amount, 0)
  );
  assert.equal(quarterlySum, 24000);
});

test("Zod fee validation schemas accept valid payloads and reject invalid ones", () => {
  const validUuid = "11111111-1111-4111-8111-111111111111";

  const fsOk = createFeeStructureSchema.safeParse({
    name: "Class 10 Annual Tuition",
    classId: validUuid,
    totalAmount: 18000,
    paymentFrequency: "quarterly",
    installmentCount: 4,
    installments: [
      { installment_number: 1, amount: 4500, due_date: "2026-06-01" },
      { installment_number: 2, amount: 4500, due_date: "2026-09-01" },
      { installment_number: 3, amount: 4500, due_date: "2026-12-01" },
      { installment_number: 4, amount: 4500, due_date: "2027-03-01" },
    ],
    isActive: true,
  });
  assert.equal(fsOk.success, true);

  const fsBad = createFeeStructureSchema.safeParse({
    name: "A",
    classId: "not-a-uuid",
    totalAmount: -10,
    installments: [],
  });
  assert.equal(fsBad.success, false);

  const assignOk = assignFeeStructureSchema.safeParse({
    feeStructureId: validUuid,
    studentIds: [validUuid],
    discountAmount: 500,
  });
  assert.equal(assignOk.success, true);

  const payOk = recordPaymentSchema.safeParse({
    feeAccountId: validUuid,
    amount: 4500,
    paymentMethod: "upi",
    paymentDate: "2026-06-02",
    transactionReference: "UPI-99887766",
    allowAdvance: false,
  });
  assert.equal(payOk.success, true);

  const payBadMethod = recordPaymentSchema.safeParse({
    feeAccountId: validUuid,
    amount: 4500,
    paymentMethod: "razorpay",
    paymentDate: "2026-06-02",
  });
  assert.equal(payBadMethod.success, false);

  const correctOk = correctPaymentSchema.safeParse({
    paymentId: validUuid,
    action: "reverse",
    reason: "Cheque bounced",
  });
  assert.equal(correctOk.success, true);

  const settingsOk = feeSettingsSchema.safeParse({
    receiptPrefix: "SSC-2026",
    nextReceiptNumber: 101,
    currency: "INR",
    defaultPaymentInstructions: "Pay at institute office or via official UPI.",
    receiptFooter: "Thank you for your payment.",
    authorizedSignatory: "Institute Office",
  });
  assert.equal(settingsOk.success, true);
});

test("generateFeeReceiptPdf generates a valid non-empty PDF document", async () => {
  const bytes = await generateFeeReceiptPdf({
    instituteName: "Sai Shraddha Classes",
    receiptNumber: "SSC-2026-0001",
    paymentDate: "2026-06-02",
    studentName: "Aarav Sharma",
    studentCode: "SSC-STU-001",
    className: "Class 10",
    batchName: "Morning Batch A",
    feeDescription: "Annual Tuition Fee (Installment 1)",
    amountReceived: 4500,
    paymentMethodLabel: "UPI",
    transactionReference: "UPI-123456",
    previousBalance: 18000,
    remainingBalance: 13500,
    authorizedSignatory: "Authorized Signatory",
    receiptFooter: "Computer-generated receipt. Thank you.",
  });

  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 1000);
  const header = new TextDecoder().decode(bytes.slice(0, 5));
  assert.equal(header, "%PDF-");
});

test("getCalendarMonthBounds resolves current month in Asia/Kolkata timezone", () => {
  // 2026-11-30 19:00 UTC is 2026-12-01 00:30 IST (Asia/Kolkata)
  const istDecStart = new Date("2026-11-30T19:00:00Z");
  const bounds = getCalendarMonthBounds(istDecStart, "Asia/Kolkata");
  assert.deepEqual(bounds, {
    year: 2026,
    month: 12,
    monthStart: "2026-12-01",
    monthEnd: "2026-12-31",
  });

  // Leap year February check
  const febLeap = new Date("2024-02-15T10:00:00Z");
  assert.deepEqual(getCalendarMonthBounds(febLeap, "Asia/Kolkata"), {
    year: 2024,
    month: 2,
    monthStart: "2024-02-01",
    monthEnd: "2024-02-29",
  });
});

test("calculateMonthlyCollectedFees sums only confirmed/corrected/completed payments in current month", () => {
  const { monthStart, monthEnd } = getCalendarMonthBounds(
    new Date("2026-12-10T10:00:00Z"),
    "Asia/Kolkata"
  );

  const total = calculateMonthlyCollectedFees(
    [
      { amount: 15000, status: "confirmed", payment_date: "2026-12-02" },
      { amount: 10500, status: "corrected", payment_date: "2026-12-10" },
      { amount: 5000, status: "pending", payment_date: "2026-12-05" },
      { amount: 3000, status: "failed", payment_date: "2026-12-06" },
      { amount: 4000, status: "cancelled", payment_date: "2026-12-07" },
      { amount: 8000, status: "reversed", payment_date: "2026-12-08" },
      { amount: 12000, status: "confirmed", payment_date: "2026-11-30" },
    ],
    monthStart,
    monthEnd
  );

  assert.equal(total, 25500);
  assert.equal(formatINR(total), "₹25,500");
  assert.equal(calculateMonthlyCollectedFees([], monthStart, monthEnd), 0);
});

test("resetAllPaymentsSchema requires exact RESET ALL PAYMENTS phrase", () => {
  assert.equal(
    resetAllPaymentsSchema.safeParse({ confirmationText: "RESET ALL PAYMENTS" })
      .success,
    true
  );
  assert.equal(
    resetAllPaymentsSchema.safeParse({
      confirmationText: "  RESET ALL PAYMENTS  ",
    }).success,
    true
  );
  assert.equal(
    resetAllPaymentsSchema.safeParse({ confirmationText: "reset all payments" })
      .success,
    false
  );
  assert.equal(
    resetAllPaymentsSchema.safeParse({ confirmationText: "" }).success,
    false
  );
});

test("master payment reset contract: authorization, institute isolation, zero/multi reset, preservation, and rollback", () => {
  interface MockState {
    payments: { id: string; institute_id: string; amount: number; status: string }[];
    allocations: { id: string; institute_id: string; payment_id: string }[];
    receipts: { id: string; institute_id: string; payment_id: string }[];
    installments: { id: string; institute_id: string; amount_paid: number; status: string }[];
    accounts: { id: string; institute_id: string; status: string }[];
    feeStructures: { id: string; institute_id: string }[];
    students: { id: string; institute_id: string }[];
    attendance: { id: string; institute_id: string }[];
    auditLogs: { institute_id: string; actor_id: string; action: string }[];
  }

  function runResetTx(
    state: MockState,
    actor: { id: string; institute_id: string; role: "admin" | "teacher" | "student" },
    confirmationText: string,
    simulateFailure = false
  ) {
    const snapshot: MockState = JSON.parse(JSON.stringify(state));
    try {
      if (actor.role !== "admin") {
        throw new Error("Unauthorized: admin access required");
      }
      if (confirmationText.trim() !== "RESET ALL PAYMENTS") {
        throw new Error("Confirmation phrase must be RESET ALL PAYMENTS");
      }

      const deletedPayments = state.payments.filter(
        (p) => p.institute_id === actor.institute_id
      ).length;

      state.receipts = state.receipts.filter(
        (r) => r.institute_id !== actor.institute_id
      );
      state.allocations = state.allocations.filter(
        (a) => a.institute_id !== actor.institute_id
      );
      state.payments = state.payments.filter(
        (p) => p.institute_id !== actor.institute_id
      );

      if (simulateFailure) {
        throw new Error("Simulated mid-transaction DB failure");
      }

      for (const inst of state.installments) {
        if (inst.institute_id === actor.institute_id && inst.status !== "cancelled") {
          inst.amount_paid = 0;
          inst.status = "pending";
        }
      }
      for (const acc of state.accounts) {
        if (acc.institute_id === actor.institute_id && acc.status !== "cancelled") {
          acc.status = "active";
        }
      }

      state.auditLogs.push({
        institute_id: actor.institute_id,
        actor_id: actor.id,
        action: "payments.master_reset",
      });

      return { deletedPayments };
    } catch (err) {
      // Atomic rollback
      Object.assign(state, snapshot);
      throw err;
    }
  }

  const state: MockState = {
    payments: [
      { id: "p1", institute_id: "inst-1", amount: 5000, status: "confirmed" },
      { id: "p2", institute_id: "inst-1", amount: 3500, status: "corrected" },
      { id: "p3", institute_id: "inst-2", amount: 9000, status: "confirmed" },
    ],
    allocations: [
      { id: "a1", institute_id: "inst-1", payment_id: "p1" },
      { id: "a2", institute_id: "inst-2", payment_id: "p3" },
    ],
    receipts: [
      { id: "r1", institute_id: "inst-1", payment_id: "p1" },
      { id: "r2", institute_id: "inst-2", payment_id: "p3" },
    ],
    installments: [
      { id: "i1", institute_id: "inst-1", amount_paid: 8500, status: "paid" },
      { id: "i2", institute_id: "inst-2", amount_paid: 9000, status: "paid" },
    ],
    accounts: [
      { id: "acc1", institute_id: "inst-1", status: "paid" },
      { id: "acc2", institute_id: "inst-2", status: "paid" },
    ],
    feeStructures: [{ id: "fs1", institute_id: "inst-1" }],
    students: [{ id: "s1", institute_id: "inst-1" }],
    attendance: [{ id: "att1", institute_id: "inst-1" }],
    auditLogs: [{ institute_id: "inst-1", actor_id: "admin-1", action: "payment.recorded" }],
  };

  // 1. Teacher & Student blocked
  assert.throws(
    () =>
      runResetTx(
        state,
        { id: "t1", institute_id: "inst-1", role: "teacher" },
        "RESET ALL PAYMENTS"
      ),
    /Unauthorized/
  );
  assert.throws(
    () =>
      runResetTx(
        state,
        { id: "s1", institute_id: "inst-1", role: "student" },
        "RESET ALL PAYMENTS"
      ),
    /Unauthorized/
  );

  // 2. Failed transaction rolls back completely
  assert.throws(
    () =>
      runResetTx(
        state,
        { id: "admin-1", institute_id: "inst-1", role: "admin" },
        "RESET ALL PAYMENTS",
        true
      ),
    /Simulated mid-transaction/
  );
  assert.equal(state.payments.length, 3);
  assert.equal(state.receipts.length, 2);

  // 3. Admin resets inst-1 multiple payments; inst-2 and unrelated data remain
  const res1 = runResetTx(
    state,
    { id: "admin-1", institute_id: "inst-1", role: "admin" },
    "RESET ALL PAYMENTS"
  );
  assert.equal(res1.deletedPayments, 2);
  assert.equal(
    state.payments.filter((p) => p.institute_id === "inst-1").length,
    0
  );
  assert.equal(
    formatINR(
      state.payments
        .filter((p) => p.institute_id === "inst-1")
        .reduce((s, p) => s + p.amount, 0)
    ),
    "₹0"
  );
  assert.equal(
    state.payments.filter((p) => p.institute_id === "inst-2").length,
    1
  );
  assert.equal(state.installments[0].amount_paid, 0);
  assert.equal(state.accounts[0].status, "active");
  assert.equal(state.feeStructures.length, 1);
  assert.equal(state.students.length, 1);
  assert.equal(state.attendance.length, 1);
  assert.equal(state.auditLogs.length, 2);
  assert.equal(state.auditLogs[1].action, "payments.master_reset");

  // 4. Resetting zero payments succeeds cleanly
  const resZero = runResetTx(
    state,
    { id: "admin-1", institute_id: "inst-1", role: "admin" },
    "RESET ALL PAYMENTS"
  );
  assert.equal(resZero.deletedPayments, 0);
  assert.equal(state.auditLogs.length, 3);
});

test("aggregateConfirmedPaymentsByAccount accurately sums >50 payments without truncation", () => {
  const payments = [
    // 60 confirmed payments of ₹250 each for acc-1 = ₹15,000
    ...Array.from({ length: 60 }, () => ({
      fee_account_id: "acc-1",
      amount: 250,
      status: "confirmed",
    })),
    // 10 corrected payments of ₹500 each for acc-2 = ₹5,000
    ...Array.from({ length: 10 }, () => ({
      fee_account_id: "acc-2",
      amount: 500,
      status: "corrected",
    })),
    // 5 reversed payments for acc-1 that must be excluded
    ...Array.from({ length: 5 }, () => ({
      fee_account_id: "acc-1",
      amount: 1000,
      status: "reversed",
    })),
  ];

  const totals = aggregateConfirmedPaymentsByAccount(payments);
  assert.equal(totals.get("acc-1"), 15000);
  assert.equal(totals.get("acc-2"), 5000);
  assert.equal(Math.max(roundMoney(20000 - (totals.get("acc-1") ?? 0)), 0), 5000);
});

test("aggregateConfirmedPaymentsByAccount handles >1000 payments with decimal precision and invalid rows", () => {
  const payments = [
    ...Array.from({ length: 1200 }, () => ({
      fee_account_id: "acc-bulk",
      amount: "33.33",
      status: "confirmed",
    })),
    { fee_account_id: "acc-bulk", amount: 0, status: "confirmed" },
    { fee_account_id: "acc-bulk", amount: -100, status: "confirmed" },
    { fee_account_id: "acc-bulk", amount: "not-a-number", status: "confirmed" },
    { fee_account_id: "acc-bulk", amount: 500, status: "reversed" },
  ];

  const totals = aggregateConfirmedPaymentsByAccount(payments);
  assert.equal(totals.get("acc-bulk"), 39996);
});
