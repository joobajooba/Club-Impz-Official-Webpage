import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { EVENTS } from '../events.js';
import {
  byDay, clock, dayKey, fullDate, googleLink, localTime, monthGrid, monthKey, monthTitle,
  parseMonth, prepare, shiftMonth, shortMonth, timeGMT, upcoming, weekday,
} from '../lib/calendar.js';
import './Home.css'; // the shared .button and .pixel-corners styles
import './ClubCalendar.css';

const ALL = prepare(EVENTS);
const BY_DAY = byDay(ALL);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// The time now, refreshed every minute so "Coming up" and today's outline stay current.
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const Chevron = ({ flip }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
    <path d={flip ? 'M9 5l7 7-7 7' : 'M15 5l-7 7 7 7'} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export default function ClubCalendar() {
  usePageTitle('Club Calendar | Club Impz');
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const shown = parseMonth(params.get('month'), now);
  const goTo = month => setParams(month ? { month: monthKey(month) } : {}, { replace: true });
  const today = dayKey(now);

  // Pop-up: the events of one day; `chosen` is the one shown (null = choose from the list).
  const [popup, setPopup] = useState(null);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);
  const returnTo = useRef(null);
  const show = events => {
    returnTo.current = document.activeElement;
    setPopup({ events, chosen: events.length === 1 ? events[0] : null });
  };
  const choose = event => {
    setPopup(p => ({ ...p, chosen: event }));
    requestAnimationFrame(() => closeRef.current?.focus()); // the chosen button is gone; keep focus in the pop-up
  };
  useEffect(() => {
    if (popup && !dialogRef.current.open) dialogRef.current.showModal(); // Escape and focus trapping come with <dialog>
  }, [popup]);
  const closed = () => {
    setPopup(null);
    returnTo.current?.focus?.(); // back to where the visitor was
  };

  const chosen = popup?.chosen;
  return (
    <div className="cal-page">
      <header className="cal-page__head">
        <h1 className="cal-page__title">Club Calendar</h1>
        <p className="cal-page__intro">Every Club Impz event in one place. All times are in GMT.</p>
      </header>

      <div className="cal">
        <section className="cal__main" aria-labelledby="cal-month">
          <div className="cal__bar">
            <button type="button" className="cal__control cal__arrow" aria-label="Previous month" onClick={() => goTo(shiftMonth(shown, -1))}>
              <Chevron />
            </button>
            <h2 id="cal-month" className="cal__month" aria-live="polite">{monthTitle(shown)}</h2>
            <button type="button" className="cal__control cal__arrow" aria-label="Next month" onClick={() => goTo(shiftMonth(shown, 1))}>
              <Chevron flip />
            </button>
            <button type="button" className="cal__control cal__today" onClick={() => goTo(null)}>Today</button>
          </div>

          <div className="cal__weekdays" aria-hidden="true">
            {WEEKDAYS.map(name => (
              <span key={name} className="cal__weekday">
                <span className="cal__weekday-long">{name.slice(0, 3)}</span>
                <span className="cal__weekday-short">{name[0]}</span>
              </span>
            ))}
          </div>

          <ol className="cal__grid" aria-label={monthTitle(shown)}>
            {monthGrid(shown).map(day => {
              const events = BY_DAY.get(day.key) ?? [];
              return (
                // A click anywhere on a day with events opens them (handy on phones, where they are thin bars).
                // Keyboard users reach the same events through their own buttons.
                <li
                  key={day.key}
                  className="cal__day"
                  data-date={day.key}
                  data-faded={day.inMonth ? undefined : ''}
                  aria-current={day.key === today ? 'date' : undefined}
                  onClick={events.length ? () => show(events) : undefined}
                >
                  <span className="cal__num">
                    <span aria-hidden="true">{day.day}</span>
                    <span className="visually-hidden">{fullDate(day.date)}</span>
                  </span>
                  {events.map(event => (
                    <button
                      key={event.id}
                      type="button"
                      className="cal__event"
                      onClick={click => { click.stopPropagation(); show([event]); }}
                    >
                      <span className="cal__event-name">{event.name}</span>
                      <span className="cal__event-time">{clock(event.start)}</span>
                    </button>
                  ))}
                </li>
              );
            })}
          </ol>
        </section>

        <aside className="cal__side" aria-labelledby="cal-coming-up">
          <h2 id="cal-coming-up" className="cal__side-title">Coming up</h2>
          {upcoming(ALL, now).length ? (
            <ul className="cal__upcoming">
              {upcoming(ALL, now).map(event => (
                <li key={event.id}>
                  <button type="button" className="cal__up" onClick={() => show([event])}>
                    <span className="cal__date-block" aria-hidden="true">
                      <span className="cal__date-day">{event.start.getUTCDate()}</span>
                      <span className="cal__date-month">{shortMonth(event.start)}</span>
                    </span>
                    <span className="cal__up-text">
                      <span className="cal__up-name">{event.name}</span>
                      <span className="visually-hidden">{fullDate(event.start)}</span>
                      <span className="cal__up-meta">{weekday(event.start)} · {timeGMT(event.start)}</span>
                      <span className="cal__up-meta">Hosted by {event.host} · {event.place}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="cal__none">No upcoming events.</p>
          )}
        </aside>
      </div>

      {/* Closes with ✕, Escape, or a click on the dimmed area around it (the <dialog> itself, outside the inner box). */}
      <dialog
        ref={dialogRef}
        className="cal-dialog"
        aria-labelledby="cal-dialog-title"
        onClose={closed}
        onClick={click => { if (click.target === click.currentTarget) dialogRef.current.close(); }}
      >
        {popup && (
          <div className="cal-dialog__inner">
            <button ref={closeRef} type="button" className="cal-dialog__close" aria-label="Close" onClick={() => dialogRef.current.close()}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
                <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
            {chosen ? (
              <>
                <h2 id="cal-dialog-title" className="cal-dialog__title">{chosen.name}</h2>
                <dl className="cal-dialog__facts">
                  <dt>Date</dt><dd>{fullDate(chosen.start)}</dd>
                  <dt>Time</dt><dd>{timeGMT(chosen.start)}</dd>
                  <dt>Your local time</dt><dd className="cal-dialog__local">{localTime(chosen.start)}</dd>
                  <dt>Hosted by</dt><dd>{chosen.host}</dd>
                  <dt>Place</dt><dd>{chosen.place}</dd>
                </dl>
                <a className="button button--brand pixel-corners cal-dialog__add" href={googleLink(chosen)} target="_blank" rel="noopener noreferrer">
                  Add to Google Calendar<span className="visually-hidden"> (opens in a new tab)</span>
                </a>
              </>
            ) : (
              <>
                <h2 id="cal-dialog-title" className="cal-dialog__title">Events on {fullDate(popup.events[0].start)}</h2>
                <ul className="cal-dialog__choices">
                  {popup.events.map(event => (
                    <li key={event.id}>
                      <button type="button" className="cal__event cal__event--choice" onClick={() => choose(event)}>
                        <span className="cal__event-name">{event.name}</span>
                        <span className="cal__event-time">{clock(event.start)} GMT</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
