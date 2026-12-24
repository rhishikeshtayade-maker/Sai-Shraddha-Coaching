import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  getPaginationMeta,
  getPaginationRange,
  parsePageParam,
} from "../src/lib/pagination";
import { aggregateConfirmedPaymentsByAccount } from "../src/lib/fees/currency";

test("parsePageParam handles invalid, negative, zero, decimal, and valid page numbers", () => {
  assert.equal(parsePageParam(undefined), 1);
  assert.equal(parsePageParam(null), 1);
  assert.equal(parsePageParam(""), 1);
  assert.equal(parsePageParam("abc"), 1);
  assert.equal(parsePageParam("-5"), 1);
  assert.equal(parsePageParam("0"), 1);
  assert.equal(parsePageParam("1.5"), 1);
  assert.equal(parsePageParam(["3", "9"]), 3);
  assert.equal(parsePageParam("2"), 2);
  assert.equal(parsePageParam(" 12 "), 12);
});

test("getPaginationRange and getPaginationMeta cover 0, partial, exact, multi-page, last page, and out-of-range", () => {
  // 0 records
  const empty = getPaginationMeta(1, 0, 25);
  assert.deepEqual(empty, {
    currentPage: 1,
    totalPages: 1,
    totalCount: 0,
    startItem: 0,
    endItem: 0,
    hasPrev: false,
    hasNext: false,
    isOutOfRange: false,
  });

  // Fewer than one page (10 records)
  const partial = getPaginationMeta(1, 10, 25);
  assert.equal(partial.totalPages, 1);
  assert.equal(partial.startItem, 1);
  assert.equal(partial.endItem, 10);
  assert.equal(partial.hasPrev, false);
  assert.equal(partial.hasNext, false);

  // Exactly one full page (25 records)
  const exact = getPaginationMeta(1, 25, 25);
  assert.equal(exact.totalPages, 1);
  assert.equal(exact.startItem, 1);
  assert.equal(exact.endItem, 25);
  assert.equal(exact.hasNext, false);

  // More than one page (60 records) - page 2
  const page2 = getPaginationMeta(2, 60, 25);
  assert.equal(page2.currentPage, 2);
  assert.equal(page2.totalPages, 3);
  assert.equal(page2.startItem, 26);
  assert.equal(page2.endItem, 50);
  assert.equal(page2.hasPrev, true);
  assert.equal(page2.hasNext, true);
  assert.deepEqual(getPaginationRange(2, 25), {
    page: 2,
    pageSize: 25,
    from: 25,
    to: 49,
  });

  // Last page with partial results (page 3 of 60 records)
  const last = getPaginationMeta(3, 60, 25);
  assert.equal(last.startItem, 51);
  assert.equal(last.endItem, 60);
  assert.equal(last.hasPrev, true);
  assert.equal(last.hasNext, false);
  assert.equal(last.isOutOfRange, false);

  // Out-of-range page clamps to last page
  const oor = getPaginationMeta(99, 60, 25);
  assert.equal(oor.currentPage, 3);
  assert.equal(oor.isOutOfRange, true);
  assert.equal(oor.startItem, 51);
  assert.equal(oor.endItem, 60);
});

test("payments and receipts pages enforce institute scoping, explicit errors, and cross-page totals", () => {
  const paymentsSrc = readFileSync(
    resolve("src/app/(dashboard)/admin/fees/payments/page.tsx"),
    "utf8"
  );
  assert.match(paymentsSrc, /\.eq\("institute_id", ctx\.institute\.id\)/);
  assert.match(paymentsSrc, /\{ count: "exact" \}/);
  assert.match(paymentsSrc, /\.range\(from, to\)/);
  assert.match(paymentsSrc, /fetchAllConfirmedPaymentsForInstitute\(\)/);
  assert.match(paymentsSrc, /<Alert variant="error"/);
  assert.match(paymentsSrc, /<PaginationControls/);

  const receiptsSrc = readFileSync(
    resolve("src/app/(dashboard)/admin/fees/receipts/page.tsx"),
    "utf8"
  );
  assert.match(receiptsSrc, /\.eq\("institute_id", ctx\.institute\.id\)/);
  assert.match(receiptsSrc, /\{ count: "exact" \}/);
  assert.match(receiptsSrc, /\.range\(from, to\)/);
  assert.match(receiptsSrc, /<Alert variant="error"/);
  assert.match(receiptsSrc, /<PaginationControls/);

  // Aggregate totals remain accurate across multiple pages
  const allRows = Array.from({ length: 65 }, (_, i) => ({
    fee_account_id: i % 2 === 0 ? "acc-a" : "acc-b",
    amount: 100,
    status: "confirmed",
  }));
  const totals = aggregateConfirmedPaymentsByAccount(allRows);
  assert.equal(totals.get("acc-a"), 3300);
  assert.equal(totals.get("acc-b"), 3200);
});
