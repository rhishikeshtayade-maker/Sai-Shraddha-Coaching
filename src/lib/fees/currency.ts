export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(num);
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function intToIndianWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];

  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  const rest = n % 100;

  if (crore > 0) parts.push(`${intToIndianWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));

  return parts.join(" ");
}

export function amountInWordsINR(amount: number): string {
  const safe = Math.max(0, roundMoney(amount));
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  if (paise > 0) {
    return `Rupees ${intToIndianWords(rupees)} and ${twoDigitsToWords(paise)} Paise Only`;
  }
  return `Rupees ${intToIndianWords(rupees)} Only`;
}

export interface InstallmentConfigItem {
  installment_number: number;
  amount: number;
  due_date: string;
}

export function generateInstallmentSchedule(params: {
  totalAmount: number;
  installmentCount: number;
  frequency:
    | "monthly"
    | "quarterly"
    | "half_yearly"
    | "annual"
    | "one_time"
    | "custom";
  firstDueDate: string;
}): InstallmentConfigItem[] {
  const count = Math.max(1, Math.min(24, Math.floor(params.installmentCount)));
  const total = roundMoney(params.totalAmount);
  const baseDate = params.firstDueDate
    ? new Date(`${params.firstDueDate}T00:00:00Z`)
    : new Date();

  const monthStep =
    params.frequency === "monthly"
      ? 1
      : params.frequency === "quarterly"
      ? 3
      : params.frequency === "half_yearly"
      ? 6
      : params.frequency === "annual"
      ? 12
      : 1;

  const perInstallment = roundMoney(total / count);
  let running = 0;

  const items: InstallmentConfigItem[] = [];
  for (let i = 1; i <= count; i++) {
    const amount =
      i === count ? roundMoney(total - running) : perInstallment;
    running = roundMoney(running + amount);

    const d = new Date(baseDate.getTime());
    d.setUTCMonth(d.getUTCMonth() + (i - 1) * monthStep);
    const dueDate = d.toISOString().slice(0, 10);

    items.push({
      installment_number: i,
      amount,
      due_date: dueDate,
    });
  }

  return items;
}

export interface MonthBounds {
  year: number;
  month: number;
  monthStart: string;
  monthEnd: string;
}

/**
 * Returns YYYY-MM-01 and YYYY-MM-DD (last day) for the calendar month of `now`
 * in the given IANA timezone (defaults to Asia/Kolkata).
 */
export function getCalendarMonthBounds(
  now: Date = new Date(),
  timeZone = "Asia/Kolkata"
): MonthBounds {
  const isoDate = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  const [yearStr, monthStr] = isoDate.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const paddedMonth = String(month).padStart(2, "0");

  return {
    year,
    month,
    monthStart: `${year}-${paddedMonth}-01`,
    monthEnd: `${year}-${paddedMonth}-${String(lastDay).padStart(2, "0")}`,
  };
}

const COLLECTED_PAYMENT_STATUSES = new Set([
  "confirmed",
  "corrected",
  "completed",
]);

export interface MonthlyPaymentSample {
  amount: number | string;
  status: string;
  payment_date: string;
}

/**
 * Sums confirmed/corrected/completed payments within [monthStart, monthEnd],
 * excluding pending, failed, cancelled, and reversed payments.
 */
export function calculateMonthlyCollectedFees(
  payments: MonthlyPaymentSample[],
  monthStart: string,
  monthEnd: string
): number {
  let total = 0;
  for (const p of payments) {
    if (!COLLECTED_PAYMENT_STATUSES.has(p.status)) continue;
    if (p.payment_date < monthStart || p.payment_date > monthEnd) continue;
    const amt = Number(p.amount);
    if (Number.isFinite(amt) && amt > 0) {
      total = roundMoney(total + amt);
    }
  }
  return total;
}

export interface AccountPaymentSummaryRow {
  fee_account_id: string;
  amount: number | string;
  status: string;
}

/**
 * Aggregates confirmed/corrected/completed payments per fee account without
 * double-counting installment allocations or truncating by display page limits.
 */
export function aggregateConfirmedPaymentsByAccount(
  payments: AccountPaymentSummaryRow[]
): Map<string, number> {
  const paidByAccount = new Map<string, number>();
  for (const p of payments) {
    if (!COLLECTED_PAYMENT_STATUSES.has(p.status)) continue;
    const amt = Number(p.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    paidByAccount.set(
      p.fee_account_id,
      roundMoney((paidByAccount.get(p.fee_account_id) ?? 0) + amt)
    );
  }
  return paidByAccount;
}
