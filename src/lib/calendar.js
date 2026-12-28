// Date helpers for the Club Calendar. Everything is placed by GMT (UTC), so an event sits on the same
// day for every visitor; only localTime() uses the visitor's own time zone.
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
export const HIDE_AFTER = 3 * HOUR;  // "Coming up" drops an event 3 hours after it starts
const GOOGLE_LENGTH = HOUR;         // only for the Google Calendar link; the page shows no end time

const gmt = options => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
export const weekday = gmt({ weekday: 'long' }).format;
const dayMonthYear = gmt({ day: 'numeric', month: 'long', year: 'numeric' }).format;
export const fullDate = date => `${weekday(date)} ${dayMonthYear(date)}`; // Tuesday 19 January 2027 (no comma)
export const shortMonth = gmt({ month: 'short' }).format;
export const monthTitle = ({ year, month }) => gmt({ month: 'long', year: 'numeric' }).format(Date.UTC(year, month, 1));

export const dayKey = date => new Date(date).toISOString().slice(0, 10); // GMT day, e.g. 2027-01-19
export const clock = date => date.toISOString().slice(11, 16);           // 19:00
export const timeGMT = date => `${clock(date)} GMT`;

// The visitor's own date and time, e.g. "Wednesday 20 January, 3:00 AM" in Manila.
export function localTime(date, timeZone) {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(date);
  return `${day}, ${time}`.replace(/\s+/g, ' '); // some browsers put a narrow space before AM/PM
}

// ?month=2027-01 in the address, checked; anything else means the current GMT month.
export function parseMonth(text, now) {
  const m = /^(19[7-9]\d|2\d{3})-(0[1-9]|1[0-2])$/.exec(text ?? '');
  return m ? { year: Number(m[1]), month: Number(m[2]) - 1 } : { year: now.getUTCFullYear(), month: now.getUTCMonth() };
}
export const monthKey = ({ year, month }) => `${year}-${String(month + 1).padStart(2, '0')}`;
export function shiftMonth({ year, month }, by) {
  const d = new Date(Date.UTC(year, month + by, 1)); // Date rolls December + 1 over into January
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
}

// Always 6 rows of 7 days, Sunday first, including the faded days either side.
export function monthGrid({ year, month }) {
  const first = Date.UTC(year, month, 1);
  const start = first - new Date(first).getUTCDay() * DAY;
  return Array.from({ length: 42 }, (_, i) => {
    const date = new Date(start + i * DAY);
    return { key: dayKey(date), date, day: date.getUTCDate(), inMonth: date.getUTCMonth() === month };
  });
}

// Turns src/events.js into sorted events with real dates.
export const prepare = events =>
  events.map(e => ({ ...e, start: new Date(e.start), id: `${e.start} ${e.name}` })).sort((a, b) => a.start - b.start);

export const upcoming = (events, now) => events.filter(e => now.getTime() < e.start.getTime() + HIDE_AFTER);

export function byDay(events) {
  const days = new Map();
  for (const e of events) days.set(dayKey(e.start), [...(days.get(dayKey(e.start)) ?? []), e]);
  return days;
}

export function googleLink(e) {
  const stamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // 20270119T190000Z
  const end = new Date(e.start.getTime() + GOOGLE_LENGTH);
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE', text: e.name, dates: `${stamp(e.start)}/${stamp(end)}`, details: `Hosted by ${e.host}`, location: e.place,
  })}`;
}
