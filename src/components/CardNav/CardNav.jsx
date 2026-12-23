// Adapted from React Bits CardNav (JS + CSS variant): full-width square bar, router links,
// current-page card, options this site does not use removed.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, matchPath, useLocation } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowUpRight01Icon, Cancel01Icon, Menu01Icon } from '@hugeicons/core-free-icons';
import ProfileMenu from '../ProfileMenu/ProfileMenu.jsx';
import { MENU } from '../../siteMap.js';
import logo from '../../assets/navbar_logo.png';
import './CardNav.css';

// Animation feel: the React Bits defaults.
const STAGGER = 0.12;
const BOUNCE = 0.2;
const SPEED = 1;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const easeOut = t => 1 - (1 - t) ** 3;

export default function CardNav() {
  const contentId = useId();
  const { pathname } = useLocation();
  const rootRef = useRef(null);
  const panelRef = useRef(null);
  const barRef = useRef(null);
  const leftRef = useRef(null);
  const actionsRef = useRef(null);
  const contentRef = useRef(null);
  const menuRef = useRef(null);
  const cardRefs = useRef([]);
  const engineRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;

  // Same matching rules as NavLink, so /info/faqs/ and /INFO/FAQS also light up their card.
  const currentCard = MENU.findIndex(card => card.links.some(link => matchPath({ path: link.path, end: true }, pathname)));

  // Any page change closes the menu: logo, Back / Forward buttons.
  useEffect(() => { setOpen(false); }, [pathname]);

  // Spring animation: grows the panel from the bar's height to bar + cards, over the page.
  useEffect(() => {
    const panel = panelRef.current;
    const bar = barRef.current;
    const content = contentRef.current;
    const actions = actionsRef.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const state = { p: 0, v: 0 };
    let raf = 0;
    let last = 0;

    const render = () => {
      // Measure real pixels: the bar's CSS height is in vw, which parseFloat would misread as px.
      // The logo stays centred and keeps clear of the wider side.
      bar.style.setProperty('--nav-side-width', `${Math.max(leftRef.current.offsetWidth, actions.offsetWidth)}px`);
      const line = parseFloat(getComputedStyle(panel).borderBottomWidth) || 0;
      panel.style.height = `${bar.offsetHeight + line + Math.max(0, state.p) * content.offsetHeight}px`;
      const cards = cardRefs.current.filter(Boolean);
      const lag = cards.length > 1 ? Math.min(STAGGER, 0.7 / (cards.length - 1)) : 0;
      const span = 1 - lag * (cards.length - 1);
      cards.forEach((card, index) => {
        const local = clamp((state.p - index * lag) / Math.max(span, 0.05), 0, 1);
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
      if (reduce) {
        state.p = target;
        state.v = 0;
      } else {
        const k = 160 * SPEED * SPEED;
        const zeta = target ? 1 - 0.68 * BOUNCE : 1;
        const steps = Math.ceil(dt / (1 / 240));
        const h = dt / steps;
        for (let i = 0; i < steps; i++) {
          state.v += (-k * (state.p - target) - 2 * zeta * Math.sqrt(k) * state.v) * h;
          state.p += state.v * h;
        }
      }
      const done = Math.abs(state.p - target) < 0.0005 && Math.abs(state.v) < 0.002;
      if (done) {
        state.p = target;
        state.v = 0;
      }
      render();
      if (done && target === 0) setShown(false);
      if (!done) raf = requestAnimationFrame(tick);
    };

    engineRef.current = () => {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    };

    render();
    // Window resizes change the bar (vw) and the cards' layout: re-measure both.
    const observer = new ResizeObserver(render);
    observer.observe(bar);
    observer.observe(content);
    observer.observe(actions);
    observer.observe(leftRef.current);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      engineRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (open) setShown(true);
    engineRef.current?.();
  }, [open]);

  // Close on Escape or a press outside the navbar.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = event => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKeyDown = event => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      menuRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <header
      ref={rootRef}
      className="card-nav"
      data-open={open ? '' : undefined}
      data-shown={shown || open ? '' : undefined}
    >
      <nav ref={panelRef} className="card-nav__panel" aria-label="Main">
        <div ref={barRef} className="card-nav__bar">
          <div ref={leftRef} className="card-nav__actions">
            <button
              ref={menuRef}
              type="button"
              className="card-nav__icon card-nav__menu"
              aria-label="Menu"
              aria-expanded={open}
              aria-controls={contentId}
              onClick={() => setOpen(!open)}
            >
              <HugeiconsIcon className="card-nav__menu-open" icon={Menu01Icon} strokeWidth={1.8} aria-hidden="true" />
              <HugeiconsIcon className="card-nav__menu-close" icon={Cancel01Icon} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
          {/* The logo is the home link; NavLink marks it aria-current="page" on the home page. */}
          <NavLink to="/" end className="card-nav__logo">
            <img src={logo} alt="Club Impz" width="1112" height="320" draggable="false" />
          </NavLink>
          <div ref={actionsRef} className="card-nav__actions">
            <ProfileMenu className="card-nav__avatar" />
          </div>
        </div>

        {/* inert keeps the closed menu out of the Tab order and away from screen readers */}
        <div ref={contentRef} id={contentId} className="card-nav__content" inert={!open}>
          <div className="card-nav__cards">
            {MENU.map((card, index) => (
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
                  {card.links.map(link => (
                    <li key={link.path}>
                      {/* NavLink adds aria-current="page" on the current page */}
                      <NavLink to={link.path} end className="card-nav__link" onClick={() => setOpen(false)}>
                        <span className="card-nav__arrow" aria-hidden="true">
                          <HugeiconsIcon className="card-nav__arrow-icon card-nav__arrow-icon--out" icon={ArrowUpRight01Icon} size={14} strokeWidth={2} />
                          <HugeiconsIcon className="card-nav__arrow-icon card-nav__arrow-icon--in" icon={ArrowUpRight01Icon} size={14} strokeWidth={2} />
                        </span>
                        {link.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </nav>
    </header>
  );
}
