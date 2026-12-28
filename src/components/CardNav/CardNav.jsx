// Adapted from React Bits CardNav (JS + CSS variant): full-width square bar, router links,
// current-page card, options this site does not use removed. The one panel shows either the
// menu cards or the settings cards; switching between them swaps the cards smoothly.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, matchPath, useLocation } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowUpRight01Icon, Cancel01Icon, Home01Icon, Menu01Icon, Settings01Icon } from '@hugeicons/core-free-icons';
import ProfileMenu from '../ProfileMenu/ProfileMenu.jsx';
import SettingsCards from '../SettingsCards/SettingsCards.jsx';
import { MENU } from '../../siteMap.js';
import logo from '../../assets/navbar_logo.png';
import './CardNav.css';

// Animation feel: the React Bits defaults.
const STAGGER = 0.12;
const BOUNCE = 0.2;
const SPEED = 1;
const SWAP_SECONDS = 0.35;     // Menu <-> Settings: height change and cards fading in

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const easeOut = t => 1 - (1 - t) ** 3;

export default function CardNav() {
  const contentId = useId();
  const { pathname } = useLocation();
  const rootRef = useRef(null);
  const panelRef = useRef(null);
  const barRef = useRef(null);
  const actionsRef = useRef(null);
  const contentRef = useRef(null);
  const menuRef = useRef(null);
  const settingsRef = useRef(null);
  const cardRefs = useRef([]);
  const engineRef = useRef(null);
  const [panel, setPanel] = useState(null); // null (closed), 'menu' or 'settings'
  const [cards, setCards] = useState('menu'); // which cards to draw; kept while closing
  const [shown, setShown] = useState(false);
  const open = panel !== null;
  const openRef = useRef(open);
  openRef.current = open;
  const toggle = name => setPanel(panel === name ? null : name);
  const setCardRef = (index, element) => { cardRefs.current[index] = element; };

  // Same matching rules as NavLink, so /info/faqs/ and /INFO/FAQS also light up their card.
  const currentCard = MENU.findIndex(card => card.links.some(link => link.path && matchPath({ path: link.path, end: true }, pathname)));

  // Any page change closes the menu: logo, Back / Forward buttons.
  useEffect(() => { setPanel(null); }, [pathname]);

  // Spring animation: grows the panel from the bar's height to bar + cards, over the page.
  useEffect(() => {
    const panel = panelRef.current;
    const bar = barRef.current;
    const content = contentRef.current;
    const actions = actionsRef.current;
    const state = { p: 0, v: 0, s: 1, fromH: 0 }; // p: open amount; s: swap progress
    let shownH = 0;
    let raf = 0;
    let last = 0;

    const render = () => {
      // Measure real pixels: the bar's CSS height is in vw, which parseFloat would misread as px.
      // The logo stays centred and keeps clear of the wider side.
      // The logo shrinks if the buttons need the room.
      bar.style.setProperty('--nav-side-width', `${actions.offsetWidth}px`);
      const line = parseFloat(getComputedStyle(panel).borderBottomWidth) || 0;
      const swap = easeOut(state.s);
      shownH = state.fromH + (content.offsetHeight - state.fromH) * swap;
      panel.style.height = `${bar.offsetHeight + line + Math.max(0, state.p) * shownH}px`;
      const progress = state.s < 1 ? state.s : state.p; // swapping: cards follow the swap
      const cards = cardRefs.current.filter(Boolean);
      const lag = cards.length > 1 ? Math.min(STAGGER, 0.7 / (cards.length - 1)) : 0;
      const span = 1 - lag * (cards.length - 1);
      cards.forEach((card, index) => {
        const local = clamp((progress - index * lag) / Math.max(span, 0.05), 0, 1);
        const e = easeOut(local);
        card.style.transform = `translateY(${(1 - e) * 26}px) scale(${0.97 + 0.03 * e})`;
        card.style.opacity = `${e}`;
      });
    };

    const tick = now => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const target = openRef.current ? 1 : 0;
      if (document.documentElement.dataset.motion === 'reduce') { // site setting, starts as the device's
        state.p = target;
        state.v = 0;
        state.s = 1;
      } else {
        state.s = Math.min(1, state.s + dt / SWAP_SECONDS);
        const k = 160 * SPEED * SPEED;
        const zeta = target ? 1 - 0.68 * BOUNCE : 1;
        const steps = Math.ceil(dt / (1 / 240));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          state.v += (-k * (state.p - target) - 2 * zeta * Math.sqrt(k) * state.v) * h;
          state.p += state.v * h;
        }
      }
      const done = state.s === 1 && Math.abs(state.p - target) < 0.0005 && Math.abs(state.v) < 0.002;
      if (done) {
        state.p = target;
        state.v = 0;
      }
      render();
      if (done && target === 0) setShown(false);
      if (!done) raf = requestAnimationFrame(tick);
    };

    const kick = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    engineRef.current = {
      kick,
      swap() { // new cards are already in place: grow or shrink from the old height
        state.fromH = shownH;
        state.s = 0;
        kick();
      },
    };

    render();
    // Window resizes change the bar (vw) and the cards' layout: re-measure both.
    const observer = new ResizeObserver(render);
    observer.observe(bar);
    observer.observe(content);
    observer.observe(actions);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      engineRef.current = null;
    };
  }, []);

  // Swap animation only for Menu <-> Settings while already open; a fresh open uses the normal one.
  const prevPanelRef = useRef(null);
  const swapRef = useRef(false);
  useLayoutEffect(() => {
    const wasOpen = prevPanelRef.current !== null;
    prevPanelRef.current = panel;
    if (open) setShown(true);
    if (panel && panel !== cards) {
      swapRef.current = wasOpen;
      setCards(panel);
      return;
    }
    engineRef.current?.kick();
  }, [open, panel, cards]);

  // Runs once the new cards are drawn.
  const drawnRef = useRef(cards);
  useLayoutEffect(() => {
    if (drawnRef.current === cards) return;
    drawnRef.current = cards;
    if (swapRef.current) engineRef.current?.swap();
    else engineRef.current?.kick();
    swapRef.current = false;
  }, [cards]);

  // Close on Escape or a press outside the navbar.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = event => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setPanel(null);
    };
    const onKeyDown = event => {
      if (event.key !== 'Escape') return;
      (panel === 'settings' ? settingsRef : menuRef).current?.focus();
      setPanel(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, panel]);

  return (
    <header
      ref={rootRef}
      className="card-nav"
      data-open={open ? '' : undefined}
      data-panel={panel ?? undefined}
      data-shown={shown || open ? '' : undefined}
    >
      <nav ref={panelRef} className="card-nav__panel" aria-label="Main">
        <div ref={barRef} className="card-nav__bar">
          {/* The logo is the home link; NavLink marks it aria-current="page" on the home page. */}
          <NavLink to="/" end className="card-nav__logo">
            <img src={logo} alt="Club Impz" width="1112" height="320" draggable="false" />
          </NavLink>
          <div ref={actionsRef} className="card-nav__actions">
            <button
              ref={settingsRef}
              type="button"
              className="card-nav__icon"
              aria-label="Settings"
              aria-expanded={panel === 'settings'}
              aria-controls={contentId}
              onClick={() => toggle('settings')}
            >
              <HugeiconsIcon icon={Settings01Icon} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <NavLink to="/" end className="card-nav__icon" aria-label="Home">
              <HugeiconsIcon icon={Home01Icon} strokeWidth={1.8} aria-hidden="true" />
            </NavLink>
            <button
              ref={menuRef}
              type="button"
              className="card-nav__icon card-nav__menu"
              aria-label="Menu"
              aria-expanded={panel === 'menu'}
              aria-controls={contentId}
              onClick={() => toggle('menu')}
            >
              <HugeiconsIcon className="card-nav__menu-open" icon={Menu01Icon} strokeWidth={1.8} aria-hidden="true" />
              <HugeiconsIcon className="card-nav__menu-close" icon={Cancel01Icon} strokeWidth={1.8} aria-hidden="true" />
            </button>
            <ProfileMenu className="card-nav__avatar" onOpen={() => setPanel(null)} />
          </div>
        </div>

        {/* inert keeps the closed menu out of the Tab order and away from screen readers */}
        <div ref={contentRef} id={contentId} className="card-nav__content" inert={!open}>
          <div className="card-nav__cards">
            {cards === 'settings' ? <SettingsCards cardRef={setCardRef} /> : MENU.map((card, index) => (
              <div
                key={card.label}
                ref={element => {
                  cardRefs.current[index] = element;
                }}
                className="card-nav__card"
                data-current={index === currentCard ? '' : undefined}
              >
                <span className="card-nav__label">{card.label}</span>
                <ul className="card-nav__links">
                  {card.links.map(link => {
                    const inside = (
                      <>
                        <span className="card-nav__arrow" aria-hidden="true">
                          <HugeiconsIcon className="card-nav__arrow-icon card-nav__arrow-icon--out" icon={ArrowUpRight01Icon} size={14} strokeWidth={2} />
                          <HugeiconsIcon className="card-nav__arrow-icon card-nav__arrow-icon--in" icon={ArrowUpRight01Icon} size={14} strokeWidth={2} />
                        </span>
                        {link.label}
                      </>
                    );
                    return (
                      <li key={link.path ?? link.href}>
                        {link.href ? ( // another website: a new tab, opened safely
                          <a href={link.href} target="_blank" rel="noopener noreferrer" className="card-nav__link" onClick={() => setPanel(null)}>
                            {inside}<span className="visually-hidden"> (opens in a new tab)</span>
                          </a>
                        ) : (
                          // NavLink adds aria-current="page" on the current page
                          <NavLink to={link.path} end className="card-nav__link" onClick={() => setPanel(null)}>{inside}</NavLink>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </nav>
    </header>
  );
}
