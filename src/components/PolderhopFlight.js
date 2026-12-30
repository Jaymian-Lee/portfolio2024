import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { getLocaleFromPathname, stripLocalePrefix } from '../utils/locale';
import { flightLink } from '../utils/polderhop';
import './PolderhopFlight.css';

const dismissal = 'polderhop:flight-dismissed';
const lines = {
  nl: ['Vlieg je mee?', 'Plek voor twee!', 'Klaar voor vertrek?', 'Hoe hoog kom jij?', 'Hoi, ik ben Koos!'],
  en: ['Hop aboard!', 'Room for two!', 'Ready for takeoff?', 'How high can you fly?', 'Hi, I’m Koos!'],
};

function wasDismissed() {
  try {
    return sessionStorage.getItem(dismissal) === '1';
  } catch {
    return false;
  }
}

// Load the game's own small sprite renderer without booting the game or starting a session.
function Pilot({ interaction }) {
  const canvas = useRef(null);
  const reaction = useRef(0);
  useEffect(() => {
    if (interaction) reaction.current = performance.now();
  }, [interaction]);

  useEffect(() => {
    const node = canvas.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stopped = false;
    let visible = true;
    let timer;
    let paint;
    const draw = () => {
      clearTimeout(timer);
      if (stopped || !visible || !paint || document.hidden) return;
      const now = performance.now();
      const elapsed = now - reaction.current;
      const t = now / 1000;
      const wave = reaction.current && elapsed < 1450;
      const pose = wave ? 'wave' : t % 9 < 1.6 ? 'hello' : 'idle';
      const phase = wave ? elapsed / 1450 : (t % 9) / 1.6;
      paint(
        node.getContext('2d'),
        reduced.matches ? 0 : t,
        reduced.matches ? 'hello' : pose,
        reduced.matches ? 0.45 : phase,
        Math.round(Math.sin(t)),
      );
      node.classList.add('is-painted');
      if (!reduced.matches) timer = setTimeout(draw, 85);
    };
    import(/* webpackIgnore: true */ '/polderhop/pilot.js')
      .then(({ paintPilot }) => {
        paint = paintPilot;
        draw();
      })
      .catch(() => {
        /* Keep the static balloon when the module cannot load. */
      });
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      draw();
    });
    observer?.observe(node);
    document.addEventListener('visibilitychange', draw);
    reduced.addEventListener('change', draw);
    return () => {
      stopped = true;
      observer?.disconnect();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', draw);
      reduced.removeEventListener('change', draw);
    };
  }, []);
  return <canvas ref={canvas} width="64" height="80" aria-hidden="true" />;
}

export default function PolderhopFlight() {
  const { pathname } = useLocation();
  const language = getLocaleFromPathname(pathname);
  const nl = language === 'nl';
  const path = stripLocalePrefix(pathname).replace(/\/$/, '');
  const home = !path;
  const project = path === '/projects/polderhop';
  const [hidden, setHidden] = useState(wasDismissed);
  const [anchor, setAnchor] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const [interaction, setInteraction] = useState(0);
  const last = useRef(-Infinity);

  useEffect(() => {
    if (hidden) return;
    const slot = document.querySelector('[data-flight-slot]');
    if (slot) {
      setAnchor(slot);
      return () => setAnchor(null);
    }
    const target = project ? document.querySelector('.case-logo-wrap') : null;
    const onScroll = () => setScrolled(window.scrollY > 115);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    if (!target) return () => window.removeEventListener('scroll', onScroll);
    const observer = new IntersectionObserver(([entry]) => {
      setAnchor(entry.isIntersecting ? target : null);
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
      setAnchor(null);
      window.removeEventListener('scroll', onScroll);
    };
  }, [project, pathname, hidden]);

  if (hidden) return null;
  const greet = () => {
    const now = performance.now();
    if (now - last.current < 1200) return;
    last.current = now;
    setInteraction((n) => n + 1);
  };
  const dismiss = () => {
    try {
      sessionStorage.setItem(dismissal, '1');
    } catch {
      /* React state still remembers dismissal across routes. */
    }
    setHidden(true);
  };
  const play = nl ? 'Speel Polderhop!' : 'Play Polderhop!';
  const close = nl ? 'Verberg Polderhop voor deze sessie' : 'Hide Polderhop for this session';
  const dock = anchor?.isConnected ? anchor : null;
  const placement = dock ? (project ? 'ph-in-case' : 'ph-in-tool') : home ? 'ph-by-portrait' : 'ph-dock';
  const invitation = (
    <aside className={`ph-flight ${placement}${scrolled ? ' ph-scrolled' : ''}`} aria-label="Polderhop">
      <a
        className="ph-ride"
        href={flightLink(language)}
        target="_blank"
        rel="noopener noreferrer"
        onPointerEnter={greet}
        onFocus={greet}
        onPointerDown={greet}
        aria-label={
          nl ? 'Speel Polderhop in een nieuw tabblad' : 'Play Polderhop, a Dutch quiz, in a new tab'
        }
      >
        <Pilot interaction={interaction} />
        <span className="ph-speech">
          <span key={interaction}>{lines[language][interaction % lines[language].length]}</span>
          <strong>
            {play}
            <i aria-hidden="true" />
          </strong>
        </span>
      </a>
      <button type="button" className="ph-hide" onClick={dismiss} aria-label={close} title={close}>
        <svg viewBox="0 0 9 9" aria-hidden="true">
          <path d="M0 0h2v1h1v1h1v1h1V2h1V1h1V0h2v2H8v1H7v1H6v1h1v1h1v1h1v2H7V8H6V7H5V6H4v1H3v1H2v1H0V7h1V6h1V5h1V4H2V3H1V2H0z" />
        </svg>
      </button>
    </aside>
  );
  return dock ? createPortal(invitation, dock) : invitation;
}
