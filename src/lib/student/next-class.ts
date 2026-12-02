import type { StudentEnrolledBatch } from "@/lib/student/portal-data";

const ORDERED_DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const FULL_DAY_NAMES: Record<string, string> = {
  sun: "Sunday",
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
};

export interface NextScheduledClass {
  batch: StudentEnrolledBatch;
  dayCode: string;
  dayName: string;
  isToday: boolean;
  daysUntil: number;
}

export function getNextScheduledClass(
  batches: StudentEnrolledBatch[],
  timezone = "Asia/Kolkata"
): NextScheduledClass | null {
  if (batches.length === 0) return null;

  const now = new Date();
  const tz = timezone || "Asia/Kolkata";

  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: tz,
  })
    .format(now)
    .toLowerCase();

  const timeParts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  }).format(now);

  const todayIdx = Math.max(
    0,
    ORDERED_DAYS.findIndex((d) => weekdayShort.startsWith(d))
  );

  let best: NextScheduledClass | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const batch of batches) {
    const startHHMM = batch.start_time.slice(0, 5);
    const [hStr, mStr] = startHHMM.split(":");
    const startMinutes = Number(hStr) * 60 + Number(mStr);

    for (const dayCode of batch.days_of_week) {
      const targetIdx = ORDERED_DAYS.indexOf(
        dayCode as (typeof ORDERED_DAYS)[number]
      );
      if (targetIdx === -1) continue;

      let daysUntil = (targetIdx - todayIdx + 7) % 7;
      if (daysUntil === 0 && startHHMM <= timeParts) {
        daysUntil = 7;
      }

      const score = daysUntil * 24 * 60 + startMinutes;
      if (score < bestScore) {
        bestScore = score;
        best = {
          batch,
          dayCode,
          dayName: FULL_DAY_NAMES[dayCode] ?? dayCode,
          isToday: daysUntil === 0,
          daysUntil,
        };
      }
    }
  }

  return best;
}
