// What time it is where a reader lives, for the hourly sweeps that send
// reminders at a reader's own hour (app/api/cron/reminders).

/** The hour it is right now in a given IANA timezone (falls back to UTC). */
export function hourIn(timeZone: string | undefined): number {
  try {
    return Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: timeZone || "UTC",
        hour: "numeric",
        hour12: false,
      }).format(new Date())
    );
  } catch {
    return new Date().getUTCHours();
  }
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Today's day of the week in a timezone, Sunday 0, as Date.getDay() counts. */
export function weekdayIn(timeZone: string | undefined): number {
  try {
    const name = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone || "UTC",
      weekday: "short",
    }).format(new Date());
    return WEEKDAYS.indexOf(name);
  } catch {
    return new Date().getUTCDay();
  }
}

/** Today's date in a timezone, as YYYY-MM-DD. */
export function dayIn(timeZone: string | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/** Whether this names a time zone, as a browser would give it. */
export function isZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
