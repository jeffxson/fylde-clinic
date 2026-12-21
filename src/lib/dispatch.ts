/**
 * PART 2 - implement this.
 *
 * Return the UK calendar date ("YYYY-MM-DD") on which an order that our
 * prescriber approved at `approvedAt` will be dispatched by the pharmacy.
 *
 * Rules:
 *  - The pharmacy dispatches Monday to Friday only.
 *  - Orders approved BEFORE 12:00 (midday) UK time on a dispatch day go out
 *    the same day. At 12:00 or later, they go out on the next dispatch day.
 *  - `closures` lists extra closed dates ("YYYY-MM-DD", UK dates), e.g. bank
 *    holidays and Christmas. A closed date is never a dispatch day.
 *  - "UK time" means Europe/London, so remember GMT in winter and BST
 *    (GMT+1) in summer. The server itself runs in UTC.
 *
 * You may not add new npm dependencies for this part.
 */

const CUTOFF_HOUR = 12;
/** Safety limit so a bad closures list can never cause an endless loop. */
const MAX_DAYS_AHEAD = 366;

// Built into Node (Intl), so no new dependency. It knows the GMT/BST rules.
const ukFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

/** The UK calendar date and hour of an instant. */
function ukParts(instant: Date): { year: number; month: number; day: number; hour: number } {
  const parts = ukFormatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour") };
}

/**
 * A plain calendar date held as midnight UTC. Only used for "add a day" and
 * "what weekday is it" on a date, never as a moment in time, so there is no
 * time-zone shift to worry about.
 */
function calendarDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function isDispatchDay(d: Date, closed: Set<string>): boolean {
  const weekday = d.getUTCDay(); // 0 = Sunday, 6 = Saturday
  return weekday !== 0 && weekday !== 6 && !closed.has(toIsoDate(d));
}

export function nextDispatchDate(
  approvedAt: Date,
  closures: string[] = [],
): string {
  if (Number.isNaN(approvedAt.getTime())) {
    throw new Error("approvedAt is not a valid date");
  }
  const closed = new Set(closures);

  // 1. Turn the UTC instant into the UK date and hour.
  const uk = ukParts(approvedAt);
  const day = calendarDate(uk.year, uk.month, uk.day);

  // 2. Before midday on a dispatch day: goes out today.
  if (uk.hour < CUTOFF_HOUR && isDispatchDay(day, closed)) {
    return toIsoDate(day);
  }

  // 3. Otherwise: the next day that is a weekday and not closed.
  for (let i = 0; i < MAX_DAYS_AHEAD; i++) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (isDispatchDay(day, closed)) return toIsoDate(day);
  }
  throw new Error("No dispatch day found within a year - check the closures list");
}
