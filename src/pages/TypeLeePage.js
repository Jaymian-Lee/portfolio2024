import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Seo from '../components/Seo';
import { getAlternateLocalePaths, getLocaleFromPathname, localizePath } from '../utils/locale';
import { ACHIEVEMENTS, KEYBOARDS, MODES, THEMES } from '../features/type-lee/content';
import { dayKey, duration, equivalent, erase, generateWords, metrics, newRun, readProfile, recordKey, resultFor, STORAGE_KEY, streak, testConfig, tick, typeCharacter, validateSettings, validResult } from '../features/type-lee/engine';
import { AchievementList, downloadJson, Icon, LineChart, Modal, Settings } from '../features/type-lee/ui';
import './TypeLeePage.css';

const modeIcons = { time: 'clock', words: 'words', quote: 'quote', zen: 'mountain', custom: 'pencil', race: 'flag', survival: 'heart', daily: 'sun' };
const modeNames = { time: ['time', 'tijd'], words: ['words', 'woorden'], quote: ['passage', 'tekst'], zen: ['zen', 'zen'], custom: ['custom', 'eigen tekst'], race: ['race', 'race'], survival: ['survival', 'survival'], daily: ['daily', 'dagelijks'] };

// Timer updates and individual keystrokes leave most of the letter spans unchanged.
const TypingWord = React.memo(function TypingWord({ word, actual, active, typed, ghost, settings, activeRef }) {
  const wrong = typed && !equivalent(actual, word, settings.lazy);
  return <span className={`tl-word ${active ? 'is-current' : ''} ${typed ? 'is-typed' : ''} ${wrong && !settings.blind ? 'is-wrong' : ''} ${ghost ? 'is-ghost' : ''}`} ref={active ? activeRef : null} data-word={word}>
    {[...word].map((char, j) => <span key={j} className={`tl-letter ${actual[j] !== undefined ? equivalent(actual[j], char, settings.lazy) || settings.blind || settings.mode === 'zen' ? 'is-correct' : 'is-error' : ''} ${active && j === actual.length ? 'has-caret' : ''}`}>{char}</span>)}
    {actual.length > word.length && [...actual.slice(word.length)].map((char, j) => <span className={settings.blind ? 'tl-letter is-correct' : 'tl-letter is-extra'} key={`extra${j}`}>{char}</span>)}
    {active && actual.length >= word.length && <span className="tl-letter has-caret tl-end-caret">&nbsp;</span>}
  </span>;
});

export default function TypeLeePage() {
  const location = useLocation();
  const language = getLocaleFromPathname(location.pathname);
  const t = useCallback((en, nl) => language === 'nl' ? nl : en, [language]);
  const [profile] = useState(readProfile);
  const [settings, setSettings] = useState(profile.settings);
  const [results, setResults] = useState(profile.results);
  const [xp, setXp] = useState(profile.xp);
  const [run, setRun] = useState(() => newRun(generateWords(profile.settings)));
  const [panel, setPanel] = useState(null);
  const [focused, setFocused] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [lastKey, setLastKey] = useState('');
  const [notice, setNotice] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const [result, setResult] = useState(null);
  const [record, setRecord] = useState(false);
  const [earned, setEarned] = useState([]);
  const [search, setSearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState('all');
  const [practice, setPractice] = useState(false);
  const [composing, setComposing] = useState(false);
  const [compositionText, setCompositionText] = useState('');
  const inputRef = useRef(null), wordsRef = useRef(null), activeRef = useRef(null), restartRef = useRef(null);
  const savedRef = useRef(false), audioRef = useRef(null), runRef = useRef(run), settingsRef = useRef(settings);
  runRef.current = run; settingsRef.current = settings;
  const config = testConfig(settings);
  const currentIndex = run.entries.length;
  const stat = useMemo(() => metrics(run, config.lazy), [run, config.lazy]);
  const finished = run.status === 'finished';
  const running = run.status === 'running';
  const limit = duration(config);
  const level = Math.floor(Math.sqrt(xp / 120)) + 1;
  const levelFloor = (level - 1) ** 2 * 120, levelCeiling = level ** 2 * 120;
  const levelProgress = (xp - levelFloor) / (levelCeiling - levelFloor) * 100;
  const completed = useMemo(() => results.filter(r => !r.failed), [results]);
  const day = dayKey();
  const today = useMemo(() => completed.filter(r => r.day === day), [completed, day]);
  const dailyDone = useMemo(() => today.some(r => r.mode === 'daily' && r.language === settings.language), [today, settings.language]);
  const dayStreak = useMemo(() => streak(results, day), [results, day]);
  const unlocked = useMemo(() => ACHIEVEMENTS.filter(a => a.check(completed)), [completed]);
  const best = useMemo(() => Math.max(0, ...completed.filter(r => r.mode !== 'zen' && !r.practice).map(r => r.wpm)), [completed]);
  const paceSpeed = settings.mode === 'race' ? (settings.pace || 60) : settings.pace;
  const ghostCharacters = run.elapsed / 60 * paceSpeed * 5;
  const totalCharacters = useMemo(() => run.words.join(' ').length, [run.words]);
  const completedCharacters = useMemo(() => run.entries.reduce((sum, entry) => sum + entry.length + 1, 0), [run.entries]);
  const typedCharacters = completedCharacters + run.current.length;
  const ghostIndex = useMemo(() => {
    if (!paceSpeed) return -1;
    let count = 0;
    for (let i = 0; i < run.words.length; i++) { count += run.words[i].length + 1; if (count > ghostCharacters) return i; }
    return run.words.length - 1;
  }, [paceSpeed, run.words, ghostCharacters]);

  // Updating the clock or a single letter leaves both neighbouring runs intact.
  const before = useMemo(() => {
    const start = Math.max(0, currentIndex - 70);
    return run.entries.slice(start).map((actual, index) => {
      const i = start + index;
      return <TypingWord key={i} word={settings.mode === 'zen' ? actual : run.words[i]} actual={actual}
        typed ghost={i === ghostIndex && running} settings={settings} />;
    });
  }, [run.entries, currentIndex, settings, run.words, ghostIndex, running]);
  const after = useMemo(() => settings.mode === 'zen' ? [] :
    run.words.slice(currentIndex + 1, currentIndex + 110).map((word, index) => {
      const i = currentIndex + 1 + index;
      return <TypingWord key={i} word={word} actual="" ghost={i === ghostIndex && running} settings={settings} />;
    }), [settings, run.words, currentIndex, ghostIndex, running]);
  const activeWord = settings.mode === 'zen'
    ? run.current || t('write anything you like', 'schrijf wat je wilt')
    : run.words[currentIndex];

  const focusInput = () => requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  const restart = useCallback((options = {}) => {
    const s = options.settings || settingsRef.current;
    const words = options.same ? runRef.current.words : generateWords(s, undefined, options.practiceWords);
    savedRef.current = false;
    setRun(newRun(words)); setResult(null); setRecord(false); setEarned([]); setComposing(false);
    setPractice(previous => options.same ? previous : Boolean(options.practiceWords)); setNotice('');
    if (!options.noFocus) requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, []);

  const change = (key, value) => {
    const next = validateSettings({ ...settingsRef.current, [key]: value });
    settingsRef.current = next;
    setSettings(next);
    if (!panel) restart({ settings: next });
  };
  const chooseMode = mode => { const next = { ...settingsRef.current, mode }; settingsRef.current = next; setSettings(next); restart({ settings: next }); };
  const openPanel = useCallback(name => {
    if (runRef.current.status === 'running') restart({ same: true, noFocus: true });
    setSearch(''); setPanel(name);
  }, [restart]);
  const closePanel = () => { const oldPanel = panel; setPanel(null); if (oldPanel === 'settings' || oldPanel === 'custom') restart(); else focusInput(); };

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, settings, results, xp })); setStorageWarning(''); }
    catch { setStorageWarning(t('Saving is unavailable in this browser. Export a backup to keep your progress.', 'Opslaan lukt niet in deze browser. Exporteer een back-up om je voortgang te bewaren.')); }
  }, [settings, results, xp, t]);

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setRun(previous => tick(previous, settingsRef.current, performance.now())), 100);
    return () => clearInterval(id);
  }, [running]);

  // Background time counts. A hidden tab cannot pause a timed test.
  useEffect(() => {
    const sync = () => setRun(previous => tick(previous, settingsRef.current, performance.now()));
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  useEffect(() => {
    if (!finished || savedRef.current) return;
    savedRef.current = true;
    const final = resultFor(run, { ...settings, practice });
    const eligible = !final.failed && final.wordTotal > 0 && final.elapsed >= 1;
    const comparison = results.filter(r => !r.failed && recordKey(r) === recordKey(final));
    setRecord(eligible && final.mode !== 'zen' && !final.practice && (!comparison.length || final.wpm > Math.max(...comparison.map(r => r.wpm))));
    const nextResults = eligible ? [final, ...results].slice(0, 500) : results;
    setEarned(eligible ? ACHIEVEMENTS.filter(a => !a.check(completed) && a.check(nextResults.filter(r => !r.failed))) : []);
    if (eligible) { setResults(nextResults); setXp(previous => previous + final.xp); }
    setResult({ ...final, xp: eligible ? final.xp : 0 });
  }, [finished, run, settings, practice, results, completed]);

  useLayoutEffect(() => {
    if (!activeRef.current || !wordsRef.current || finished) return;
    const box = wordsRef.current;
    const marker = activeRef.current.querySelector('.has-caret') || activeRef.current;
    const top = marker.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    const desired = Math.max(0, top - 58);
    if (Math.abs(box.scrollTop - desired) > 20) box.scrollTo({ top: desired, behavior: settings.smooth && !settings.reducedMotion ? 'smooth' : 'auto' });
  }, [currentIndex, run.current.length, finished, settings.smooth, settings.reducedMotion]);

  useEffect(() => {
    const keydown = e => {
      if (e.key === 'Escape' && !panel) { e.preventDefault(); openPanel('commands'); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); if (!panel) openPanel('commands'); }
      if (e.key === 'Enter' && finished && !panel && !['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) { e.preventDefault(); restart(); }
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [panel, finished, openPanel, restart]);

  useEffect(() => { if (!notice) return undefined; const id = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(id); }, [notice]);
  useEffect(() => () => { audioRef.current?.close().catch(() => {}); }, []);

  const playSound = error => {
    const s = settingsRef.current;
    if (s.sound === 'off' && !(error && s.errorSound)) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      if (!audioRef.current || audioRef.current.state === 'closed') audioRef.current = new Audio();
      const context = audioRef.current;
      if (context.state === 'suspended') context.resume().catch(() => {});
      const oscillator = context.createOscillator(), gain = context.createGain();
      oscillator.type = error && s.errorSound ? 'triangle' : s.sound === 'click' ? 'square' : 'sine';
      oscillator.frequency.setValueAtTime(error && s.errorSound ? 130 : s.sound === 'pop' ? 500 : s.sound === 'beep' ? 700 : 220, context.currentTime);
      gain.gain.setValueAtTime(s.volume / 100 * .065, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + .045);
      oscillator.connect(gain); gain.connect(context.destination); oscillator.start(); oscillator.stop(context.currentTime + .05);
    } catch { /* A browser without audio support can still run every test. */ }
  };

  const acceptInput = value => {
    const previous = runRef.current;
    if (previous.status === 'finished') return;
    let next = previous;
    const now = performance.now();
    // Timer expiry wins over a final keystroke, even after background throttling.
    next = tick(next, settingsRef.current, now);
    if (next.status === 'finished') { setRun(next); return; }
    if (value.startsWith(previous.current)) {
      const additions = value.slice(previous.current.length);
      if (additions.length > 10 && !composing) { setNotice(t('Type the words yourself; pasting does not count.', 'Typ de woorden zelf; plakken telt niet mee.')); return; }
      for (const char of additions) { next = typeCharacter(next, char === '\n' ? ' ' : char, settingsRef.current, now); }
      if (additions) { setLastKey(additions.at(-1)); playSound(next.errors > previous.errors); }
    } else if (previous.current.startsWith(value)) {
      for (let i = 0; i < previous.current.length - value.length; i++) next = erase(next, settingsRef.current);
    }
    runRef.current = next; setRun(next);
  };

  const inputKeyDown = e => {
    setCapsLock(e.getModifierState?.('CapsLock') || false);
    if (e.key === 'Tab') { e.preventDefault(); if (settings.quickRestart) restart(); else restartRef.current?.focus(); return; }
    if (e.key === 'Backspace' && !e.nativeEvent.isComposing) { e.preventDefault(); setRun(previous => erase(previous, settingsRef.current, e.ctrlKey || e.metaKey || e.altKey)); playSound(false); }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (settings.mode === 'zen') setRun(previous => previous.status === 'running' ? { ...previous, elapsed: (performance.now() - previous.startedAt) / 1000, status: 'finished' } : previous);
      else acceptInput(runRef.current.current + ' ');
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') e.preventDefault();
  };

  const launchTraining = (patch, words) => {
    const next = validateSettings({ ...settingsRef.current, difficulty: 'normal', modifier: 'off', numbers: false, punctuation: false, stopOnError: 'off', confidence: 'off', minWpm: 0, minAccuracy: 0, ...patch });
    settingsRef.current = next; setSettings(next); setPanel(null); restart({ settings: next, practiceWords: words });
  };
  const weakWords = useMemo(() => Object.entries(completed.filter(r => r.language === settings.language).slice(0, 40).reduce((all, r) => { Object.entries(r.mistakes || {}).forEach(([word, count]) => { all[word] = (all[word] || 0) + count; }); return all; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([word]) => word), [completed, settings.language]);
  const exportBackup = () => downloadJson({ app: 'type-lee', version: 1, settings, results, xp }, `type-lee-${dayKey()}.json`);
  const importBackup = data => {
    if (data.app !== 'type-lee' || data.version !== 1 || !Array.isArray(data.results) || !data.settings || !Number.isFinite(data.xp)) throw new Error('Invalid backup');
    if (data.results.some(r => !validResult(r))) throw new Error('Invalid results');
    const next = validateSettings(data.settings); settingsRef.current = next; setSettings(next);
    setResults([...new Map([...results, ...data.results].map(r => [r.id, r])).values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 500));
    setXp(previous => Math.max(previous, Math.max(0, data.xp)));
  };
  const theme = THEMES[settings.theme];
  const speed = n => Math.round(n * (settings.unit === 'cpm' ? 5 : 1));
  const progress = limit ? run.elapsed / limit * 100 : settings.mode === 'zen' ? 0 : typedCharacters / Math.max(1, totalCharacters) * 100;
  const modeDescription = {
    time: t('Find a rhythm. Make it yours.', 'Vind een ritme. Maak het van jou.'),
    words: t('No clock. Just you and the words.', 'Geen klok. Alleen jij en de woorden.'),
    quote: t('A little story. A little more flow.', 'Een klein verhaal. Een beetje meer flow.'),
    zen: t('Write anything. Press Enter when you are done.', 'Schrijf wat je wilt. Druk op Enter als je klaar bent.'),
    custom: t('Your text, your practice.', 'Jouw tekst, jouw oefening.'),
    race: t('50 words. Can you beat your ghost?', '50 woorden. Blijf jij de ghost voor?'),
    survival: t('60 seconds. Three hearts. Every wrong word costs one.', '60 seconden. Drie hartjes. Elk fout ingestuurd woord kost er één.'),
    daily: t('Same words. One fresh challenge every day.', 'Dezelfde woorden. Elke dag een nieuwe uitdaging.'),
  };
  const trainings = [
    { icon: 'sprout', name: t('Warm-up', 'Warming-up'), description: t('10 words. Find your rhythm.', '10 woorden. Kom in je ritme.'), detail: t('A gentle start', 'Rustig beginnen'), action: () => launchTraining({ mode: 'words', wordCount: 10, dictionary: 'common' }) },
    { icon: 'target', name: t('Precision lab', 'Precisielab'), description: t('25 words. Correct every mistake.', '25 woorden. Verbeter elke fout.'), detail: t('Accuracy first', 'Nauwkeurigheid eerst'), action: () => launchTraining({ mode: 'words', wordCount: 25, stopOnError: 'word' }) },
    { icon: 'flag', name: t('Ghost race', 'Ghostrace'), description: t('50 words against your own pace.', '50 woorden tegen jouw tempo.'), detail: `${settings.pace || 60} WPM ${t('opponent', 'tegenstander')}`, action: () => launchTraining({ mode: 'race' }) },
    { icon: 'heart', name: t('Survival', 'Survival'), description: t('60 seconds, only three lives.', '60 seconden, maar drie levens.'), detail: t('Keep your cool', 'Houd je hoofd koel'), action: () => launchTraining({ mode: 'survival' }) },
    { icon: 'clock', name: t('Endurance', 'Uithoudingsvermogen'), description: t('Two minutes of steady focus.', 'Twee minuten volle aandacht.'), detail: '120s', action: () => launchTraining({ mode: 'time', time: 120, dictionary: 'extended' }) },
    { icon: 'keyboard', name: t('Developer mode', 'Developermodus'), description: t('Symbols, code, and tricky tokens.', 'Symbolen, code en lastige termen.'), detail: t('25 code tokens', '25 codetermen'), action: () => launchTraining({ mode: 'words', wordCount: 25, dictionary: 'code' }) },
    { icon: 'shield', name: t('One life', 'Eén leven'), description: t('One wrong letter. Game over.', 'Eén verkeerde letter. Game over.'), detail: 'Master · 25', action: () => launchTraining({ mode: 'words', wordCount: 25, difficulty: 'master' }) },
    { icon: 'bolt', name: t('Number crunch', 'Cijferkraker'), description: t('Digits and punctuation in the mix.', 'Cijfers en leestekens door elkaar.'), detail: '30s', action: () => launchTraining({ mode: 'time', time: 30, numbers: true, punctuation: true }) },
    { icon: 'refresh', name: t('Weak spots', 'Zwakke plekken'), description: weakWords.length ? weakWords.slice(0, 4).join(' · ') : t('Make a few tests to discover yours.', 'Ontdek ze door een paar tests te doen.'), detail: `${weakWords.length} ${t('words to train', 'woorden om te trainen')}`, disabled: !weakWords.length, action: () => launchTraining({ mode: 'words', wordCount: 25 }, weakWords) },
  ];
  const commands = panel !== 'commands' ? [] : [
    { name: t('Restart test', 'Herstart test'), icon: 'refresh', action: () => { setPanel(null); restart(); } },
    { name: t('Open settings', 'Open instellingen'), icon: 'settings', action: () => setPanel('settings') },
    { name: t('Training room', 'Trainingsruimte'), icon: 'target', action: () => setPanel('training') },
    { name: t('Your progress', 'Jouw voortgang'), icon: 'chart', action: () => setPanel('stats') },
    { name: t('Achievements', 'Prestaties'), icon: 'trophy', action: () => setPanel('achievements') },
    ...MODES.map(mode => ({ name: `${t('Mode', 'Modus')}: ${t(...modeNames[mode])}`, icon: modeIcons[mode], action: () => { setPanel(null); chooseMode(mode); if (mode === 'custom') setPanel('custom'); } })),
    { name: t('Word language: Dutch', 'Woordentaal: Nederlands'), icon: 'globe', action: () => { setPanel(null); const next = { ...settings, language: 'nl' }; setSettings(next); settingsRef.current = next; restart({ settings: next }); } },
    { name: t('Word language: English', 'Woordentaal: Engels'), icon: 'globe', action: () => { setPanel(null); const next = { ...settings, language: 'en' }; setSettings(next); settingsRef.current = next; restart({ settings: next }); } },
  ].filter(command => command.name.toLowerCase().includes(search.toLowerCase()));
  const history = useMemo(() => historyFilter === 'all' ? results : results.filter(r => r.language === historyFilter), [results, historyFilter]);
  const reason = { master: t('Master ends on the first incorrect key.', 'Master stopt bij de eerste verkeerde toets.'), expert: t('Expert ends on an incorrect submitted word.', 'Expert stopt bij een fout ingestuurd woord.'), hearts: t('Out of hearts. Take a breath and try again.', 'Geen hartjes meer. Haal adem en probeer opnieuw.'), accuracy: t('You fell below your minimum accuracy.', 'Je kwam onder je minimale nauwkeurigheid.'), speed: t('You fell below your minimum speed.', 'Je kwam onder je minimumsnelheid.') };

  return <div data-tl-theme={settings.theme} className={`tl-page ${running && settings.focus ? 'tl-is-focused' : ''} ${settings.reducedMotion ? 'tl-reduced-motion' : ''}`} style={{ '--tl-bg': theme.bg, '--tl-surface': theme.surface, '--tl-ink': theme.ink, '--tl-muted': theme.muted, '--tl-accent': theme.accent, '--tl-font-size': `${settings.fontSize}px`, '--tl-type-font': settings.font === 'sans' ? "'Poppins', Arial, sans-serif" : settings.font === 'serif' ? 'Georgia, serif' : "'Cascadia Code', 'Consolas', monospace" }}>
    <Seo title={t('Type-Lee | Your typing playground', 'Type-Lee | Jouw typ-speeltuin')} description={t('Practise typing in Dutch and English. Race ghosts, build combos, complete daily challenges and track your progress in the Lab.', 'Oefen typen in het Nederlands en Engels. Race tegen ghosts, bouw combo’s, speel dagelijkse challenges en volg je voortgang in het Lab.')} canonicalPath={localizePath('/type-lee', language)} language={language} alternatePaths={getAlternateLocalePaths('/type-lee')}/>
    <a className="tl-skip" href="#tl-workspace">{t('Skip to typing test', 'Naar de typtest')}</a>
    <div className="tl-layout">
      <header className="tl-header">
        <Link className="tl-brand" to={localizePath('/type-lee', language)}><span className="tl-brand-icon"><Icon name="keyboard" size={28}/></span><span><small>THE LAB / PLAYGROUND</small><strong>type-lee<span>.</span></strong></span></Link>
        <nav className="tl-nav" aria-label={t('Typing navigation', 'Typnavigatie')}>
          <button className="is-active" onClick={() => { setPanel(null); restart(); }}><Icon name="keyboard"/>{t('Play', 'Spelen')}</button>
          <button onClick={() => openPanel('training')}><Icon name="target"/>{t('Train', 'Trainen')}</button>
          <button onClick={() => openPanel('stats')}><Icon name="chart"/>{t('Progress', 'Voortgang')}</button>
        </nav>
        <div className="tl-header-tools"><button className="tl-icon-button" title={t('Achievements', 'Prestaties')} aria-label={t('Achievements', 'Prestaties')} onClick={() => openPanel('achievements')}><Icon name="trophy"/></button><button className="tl-icon-button" aria-label={t('Settings', 'Instellingen')} title={t('Settings', 'Instellingen')} onClick={() => openPanel('settings')}><Icon name="settings"/></button><Link className="tl-locale" to={localizePath('/type-lee', language === 'nl' ? 'en' : 'nl')} aria-label={t('Switch interface to Dutch', 'Interface naar Engels')}>{language === 'nl' ? 'EN' : 'NL'}</Link><Link className="tl-back" to={localizePath('/lab', language)}><Icon name="back" size={15}/>Lab</Link></div>
      </header>

      <div data-flight-slot="" />
      <div className="tl-player-strip"><span><i className="tl-status-dot"/>{t('A little better, every day.', 'Elke dag een beetje beter.')}</span><div><span className="tl-streak"><Icon name="flame" size={16}/>{dayStreak} {t('day streak', 'dagenreeks')}</span><button className="tl-level" onClick={() => openPanel('stats')}><span>LVL {level}</span><span className="tl-xp-track"><i style={{ width: `${levelProgress}%` }}/></span><small>{xp} XP</small></button></div></div>

      <main id="tl-workspace" className="tl-main">
        <div className="tl-intro"><div><p className="tl-eyebrow"><span className="tl-tiny-star">✳</span>{t('A playground for your fingertips', 'Een speeltuin voor je vingertoppen')}</p><h1>{t('Find your', 'Vind je')} <span>flow<span className="tl-period">.</span></span></h1><p>{modeDescription[settings.mode]}</p></div><button className="tl-daily-link" aria-label={t("Open the daily challenge", "Open de dagelijkse challenge")} onClick={() => chooseMode('daily')}><span className="tl-daily-orbit"><Icon name={dailyDone ? 'check' : 'sun'} size={29}/></span><span><small>{t('TODAY’S CHALLENGE', 'DE CHALLENGE VAN VANDAAG')}</small><strong>{dailyDone ? t('Nicely done. Go again?', 'Lekker gedaan. Nog eens?') : t('One minute. Your best shot.', 'Eén minuut. Jouw beste poging.')} <Icon name="arrow" size={16}/></strong></span></button></div>

        <div className="tl-mode-bar" aria-label={t('Test configuration', 'Testinstellingen')}>
          <div className="tl-modes">{MODES.map(mode => <button key={mode} aria-pressed={settings.mode === mode} onClick={() => { chooseMode(mode); if (mode === 'custom' && !settings.customText.trim()) setPanel('custom'); }}><Icon name={modeIcons[mode]} size={15}/>{t(...modeNames[mode])}</button>)}</div>
          <div className="tl-duration">{(settings.mode === 'time' ? [15, 30, 60, 120] : settings.mode === 'words' ? [10, 25, 50, 100] : []).map(n => <button key={n} aria-pressed={(settings.mode === 'time' ? settings.time : settings.wordCount) === n} onClick={() => change(settings.mode === 'time' ? 'time' : 'wordCount', n)}>{n}</button>)}{['time', 'words'].includes(settings.mode) && <button title={t('Custom length', 'Eigen lengte')} aria-label={t('Custom length', 'Eigen lengte')} onClick={() => openPanel('settings')}>…</button>}{['daily', 'survival'].includes(settings.mode) && <span>60s</span>}{settings.mode === 'race' && <span>50 {t('words', 'woorden')}</span>}{settings.mode === 'quote' && <select aria-label={t('Passage length', 'Tekstlengte')} value={settings.quoteLength} onChange={e => change('quoteLength', e.target.value)}><option value="short">{t('short', 'kort')}</option><option value="medium">{t('medium', 'gemiddeld')}</option><option value="long">{t('long', 'lang')}</option></select>}{settings.mode === 'custom' && <button onClick={() => openPanel('custom')}><Icon name="pencil" size={14}/>{t('edit', 'bewerken')}</button>}</div>
        </div>

        <div className="tl-subcontrols"><div><label><Icon name="globe" size={14}/><select aria-label={t('Word language', 'Woordentaal')} value={settings.language} onChange={e => change('language', e.target.value)}><option value="nl">nederlands</option><option value="en">english</option></select></label>{!['daily', 'quote', 'custom', 'zen'].includes(settings.mode) && <><span className="tl-separator"/><button aria-pressed={settings.punctuation} onClick={() => change('punctuation', !settings.punctuation)}>@ {t('punctuation', 'leestekens')}</button><button aria-pressed={settings.numbers} onClick={() => change('numbers', !settings.numbers)}># {t('numbers', 'cijfers')}</button></>}</div><button onClick={() => openPanel('settings')}>{config.difficulty !== 'normal' ? config.difficulty : config.dictionary === 'code' ? t('code', 'code') : config.dictionary === 'extended' ? t('expanded', 'uitgebreid') : t('everyday words', 'dagelijkse woorden')}<Icon name="settings" size={13}/></button></div>

        {!finished ? <section className="tl-test" aria-label={t('Typing test', 'Typtest')}>
          <div className="tl-live"><div>{settings.timer !== 'off' && <span className="tl-count">{limit ? Math.max(0, Math.ceil(limit - run.elapsed)) : settings.mode === 'zen' ? `${Math.floor(run.elapsed)}s` : `${Math.min(run.entries.length + (run.current ? 1 : 0), run.words.length)}/${run.words.length}`}</span>}{settings.liveStats && running && <span className="tl-live-metrics">{speed(stat.wpm)} {settings.unit.toUpperCase()}<i/>{Math.round(stat.accuracy)}%</span>}</div><div>{settings.mode === 'survival' ? <span className="tl-hearts" aria-label={`${run.hearts} ${t('lives left', 'levens over')}`}>{[1, 2, 3].map(n => <Icon key={n} name="heart" size={21} style={{ opacity: n <= run.hearts ? 1 : .2 }}/>)}</span> : run.combo >= 3 ? <span className="tl-combo" key={Math.floor(run.combo / 5)}><Icon name="flame"/>{run.combo} {t('word combo', 'woordencombo')}</span> : <span className="tl-ready">{running ? t('YOU’RE IN THE FLOW', 'JE ZIT IN DE FLOW') : t('READY WHEN YOU ARE', 'KLAAR ALS JIJ DAT BENT')}</span>}</div></div>
          {settings.timer === 'bar' && <div className="tl-progress-track"><i style={{ width: `${Math.min(100, progress)}%` }}/></div>}
          {capsLock && <span className="tl-caps" role="status">Caps Lock {t('is on', 'staat aan')}</span>}
          {settings.mode === 'race' && <div className="tl-race-track"><div><span>{t('you', 'jij')}</span><i style={{ width: `${Math.min(100, typedCharacters / Math.max(1, totalCharacters) * 100)}%` }}/></div><div><span>ghost · {paceSpeed} WPM</span><i style={{ width: `${Math.min(100, ghostCharacters / Math.max(1, totalCharacters) * 100)}%` }}/></div></div>}
          {practice && <p className="tl-practice-banner"><Icon name="target" size={14}/>{t('Weak-spot practice · 25 words', 'Gerichte foutentraining · 25 woorden')}</p>}
          {settings.mode === 'daily' && <p className="tl-practice-banner"><Icon name="sun" size={14}/>{day} · {t('Fixed everyday word set · 60 seconds', 'Vaste dagelijkse woordenlijst · 60 seconden')}</p>}
          <div className={`tl-typing-stage ${!focused ? 'is-blurred' : ''}`} onClick={() => { if (!run.words.length && settings.mode === 'custom') setPanel('custom'); else inputRef.current?.focus({ preventScroll: true }); }}>
            <div ref={wordsRef} className={`tl-words tl-caret-${settings.caret} tl-effect-${settings.typedEffect}`} aria-hidden="true">
              {before}
              {activeWord && <TypingWord key={currentIndex} word={activeWord} actual={run.current} active
                ghost={currentIndex === ghostIndex && running} settings={settings} activeRef={activeRef} />}
              {after}
              {!run.words.length && settings.mode === 'custom' && <p className="tl-placeholder">{t('Add your own text to begin.', 'Voeg je eigen tekst toe om te beginnen.')}</p>}
            </div>
            <textarea ref={inputRef} className="tl-input" aria-label={t('Type the displayed words here', 'Typ hier de getoonde woorden')} aria-describedby="tl-input-hint" autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false} inputMode="text" value={composing ? compositionText : run.current} onChange={e => { if (composing || e.nativeEvent.isComposing) setCompositionText(e.target.value); else acceptInput(e.target.value); }} onKeyDown={inputKeyDown} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onPaste={e => { e.preventDefault(); setNotice(t('Pasting is off here. Use custom mode to practise your own text.', 'Plakken staat hier uit. Gebruik eigen tekst om je eigen woorden te oefenen.')); }} onDrop={e => e.preventDefault()} onCompositionStart={e => { setComposing(true); setCompositionText(e.target.value); }} onCompositionEnd={e => { setComposing(false); acceptInput(e.target.value); }} disabled={settings.mode === 'custom' && !run.words.length}/>
            {!focused && <button className="tl-focus-prompt" onClick={e => { e.stopPropagation(); if (!run.words.length && settings.mode === 'custom') setPanel('custom'); else inputRef.current?.focus({ preventScroll: true }); }}><Icon name="keyboard" size={22}/>{t('Click here to start typing', 'Klik hier en begin met typen')}<span>{t('the timer starts with your first keystroke', 'de tijd start bij je eerste toetsaanslag')}</span></button>}
          </div>
          <p id="tl-input-hint" className="tl-sr-only">{t('Copy the displayed words. Space submits a word. Backspace corrects. The timer starts on your first character.', 'Typ de getoonde woorden over. Spatie bevestigt een woord. Backspace corrigeert. De tijd start bij je eerste letter.')}{run.words.slice(currentIndex, currentIndex + 12).join(' ')}</p>
          {settings.keyboard !== 'off' && <div className="tl-keyboard" aria-label={t('Keyboard guide', 'Toetsenbordhulp')}>{KEYBOARDS[settings.layout].map((row, i) => <div key={i}>{[...row].map(key => <span key={key} className={(settings.keyboard === 'next' ? (run.words[currentIndex]?.[run.current.length] || '').toLowerCase() === key : settings.keyboard === 'react' && lastKey.toLowerCase() === key) ? 'is-lit' : ''}>{key}</span>)}</div>)}<div><span className={`tl-space ${settings.keyboard === 'next' && run.current.length === run.words[currentIndex]?.length ? 'is-lit' : ''}`}>space</span></div></div>}
          <div className="tl-test-actions"><button ref={restartRef} className="tl-restart" onClick={() => restart()} title={t('Restart (Tab, Enter)', 'Herstarten (Tab, Enter)')}><Icon name="refresh" size={22}/><span>{t('restart', 'opnieuw')}</span></button>{settings.mode === 'zen' && running && <button className="tl-secondary" onClick={() => setRun(previous => ({ ...previous, elapsed: (performance.now() - previous.startedAt) / 1000, status: 'finished' }))}>{t('Finish zen', 'Rond zen af')}<Icon name="check"/></button>}</div>
        </section> : result && <section className="tl-result" aria-label={t('Test results', 'Testresultaat')}>
          <div className="tl-result-title"><span className={`tl-result-tag ${result.failed ? 'is-failed' : ''}`}><Icon name={result.failed ? 'heart' : record ? 'trophy' : 'check'} size={16}/>{result.failed ? t('A new chance to learn', 'Een nieuwe kans om te leren') : record ? t('New personal best!', 'Nieuw persoonlijk record!') : result.mode === 'race' && result.won ? t('Ghost defeated!', 'Ghost verslagen!') : t('Good practice. Nice work.', 'Goed geoefend. Lekker bezig.')}</span><span>+{result.xp} XP</span></div>
          {result.failed && <p className="tl-warning">{reason[run.reason]}</p>}
          {result.mode === 'zen' && <p className="tl-setting-note">{t('Free writing measures pace. Accuracy is not tested in zen mode.', 'Vrij schrijven meet je tempo. Nauwkeurigheid wordt in zen niet getest.')}</p>}
          <div className="tl-result-main"><div className="tl-result-speed"><span>{settings.unit.toUpperCase()}</span><strong>{speed(result.wpm)}</strong><small>{result.mode === 'zen' ? t('free writing', 'vrij schrijven') : `${Math.round(result.accuracy)}% ${t('accuracy', 'nauwkeurig')}`}</small></div><LineChart samples={result.samples} t={t}/></div>
          <div className="tl-result-details">{[[speed(result.raw), t('raw ' + settings.unit.toUpperCase(), 'bruto ' + settings.unit.toUpperCase())], [`${Math.round(result.consistency)}%`, t('consistency', 'consistentie')], [`${result.elapsed.toFixed(1)}s`, t('time', 'tijd')], [result.maxCombo, t('best combo', 'beste combo')], [`${result.correct}/${result.incorrect}/${result.extra}/${result.missed}`, t('correct / wrong / extra / missed', 'goed / fout / extra / gemist')]].map(([value, label]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
          <p className="tl-result-config">{t(...modeNames[result.mode])} · {result.language === 'nl' ? 'nederlands' : 'english'} · {result.difficulty} · {result.dictionary}{result.punctuation ? ' · @' : ''}{result.numbers ? ' · #' : ''}{result.practice ? ` · ${t('practice', 'oefening')}` : ''}{result.modifier !== 'off' ? ` · ${result.modifier}` : ''}</p>
          {earned.length > 0 && <div className="tl-earned" role="status">{earned.map(a => <span key={a.id}><Icon name={a.icon}/>{a[language][0]}</span>)}</div>}
          <div className="tl-button-row"><button className="tl-primary" autoFocus onClick={() => restart()}><Icon name="arrow"/>{t('Next test', 'Volgende test')}</button><button className="tl-secondary" onClick={() => restart({ same: true })}><Icon name="refresh"/>{t('Same words', 'Dezelfde woorden')}</button>{Object.keys(run.mistakes).length > 0 && <button className="tl-secondary" onClick={() => launchTraining({ mode: 'words', wordCount: 25 }, Object.keys(run.mistakes).filter(Boolean))}><Icon name="target"/>{t('Practise mistakes', 'Oefen je fouten')}</button>}<button className="tl-icon-button" aria-label={t('Copy result', 'Kopieer resultaat')} title={t('Copy result', 'Kopieer resultaat')} onClick={async () => { try { await navigator.clipboard.writeText(`Type-Lee · ${speed(result.wpm)} ${settings.unit.toUpperCase()} · ${Math.round(result.accuracy)}% · ${result.language} · ${result.mode} · ${result.elapsed.toFixed(0)}s`); setNotice(t('Result copied.', 'Resultaat gekopieerd.')); } catch { setNotice(t('Copying is unavailable in this browser.', 'Kopiëren is niet beschikbaar in deze browser.')); } }}><Icon name="layers"/></button></div>
          <details className="tl-word-history"><summary>{t('Word history & mistakes', 'Woordgeschiedenis & fouten')}</summary><div>{[...run.entries, ...(run.current ? [run.current] : [])].map((entry, i) => <span key={i} className={equivalent(entry, run.words[i] || entry, settings.lazy) ? '' : 'is-wrong'}>{run.words[i] || entry}{!equivalent(entry, run.words[i] || entry, settings.lazy) && <small>{entry || '∅'}</small>}</span>)}</div></details>
        </section>}

        <div className="tl-shortcuts"><span><kbd>tab</kbd><span>+</span><kbd>enter</kbd>{t('restart', 'opnieuw')}</span><span><kbd>esc</kbd>{t('command menu', 'snelmenu')}</span><span><kbd>ctrl</kbd><span>+</span><kbd>⌫</kbd>{t('delete word', 'wis woord')}</span></div>

        <section className="tl-training-section"><header><div><p className="tl-eyebrow">{t('MAKE THE NEXT MINUTE COUNT', 'MAAK DE VOLGENDE MINUUT DE MOEITE WAARD')}</p><h2>{t('A little challenge?', 'Een kleine uitdaging?')}</h2></div><button className="tl-text-button" onClick={() => openPanel('training')}>{t('All training', 'Alle trainingen')}<Icon name="arrow" size={16}/></button></header><div className="tl-training-grid">{[trainings[1], trainings[2], trainings[3]].map((training, i) => <button className="tl-training-card" key={training.name} onClick={training.action}><div className="tl-training-top"><span className="tl-training-symbol"><Icon name={training.icon} size={24}/></span><span className="tl-training-number">0{i + 1} / {i === 0 ? t('FOCUS', 'FOCUS') : i === 1 ? 'PACE' : 'ARCADE'}</span><Icon name="arrow" size={18}/></div><h3>{training.name}</h3><p>{training.description}</p><small>{training.detail}</small></button>)}</div></section>

        <section className="tl-daily-goals" aria-label={t('Daily goals', 'Dagdoelen')}><div><Icon name="sprout" size={22}/><strong>{t('Small steps, real progress.', 'Kleine stappen, echte vooruitgang.')}</strong></div><span className={today.length >= 3 ? 'is-done' : ''}><Icon name={today.length >= 3 ? 'check' : 'clock'} size={15}/>{Math.min(3, today.length)}/3 {t('tests today', 'tests vandaag')}</span><span className={today.some(r => r.accuracy >= 98 && r.mode !== 'zen' && r.wordTotal >= 10) ? 'is-done' : ''}><Icon name="target" size={15}/>98% {t('accuracy · 10+ words', 'nauwkeurig · 10+ woorden')}</span><span className={dailyDone ? 'is-done' : ''}><Icon name={dailyDone ? 'check' : 'sun'} size={15}/>{t('Daily challenge', 'Dagelijkse challenge')}</span></section>
      </main>
      <footer className="tl-footer"><Link to={localizePath('/lab', language)}><Icon name="back" size={14}/>{t('Back to the Lab', 'Terug naar het Lab')}</Link><span>{t('Made for the love of getting better.', 'Gemaakt voor het plezier van beter worden.')}<span className="tl-footer-dot">✳</span></span><button onClick={() => openPanel('about')}><Icon name="info" size={14}/>{t('About Type-Lee', 'Over Type-Lee')}</button><button onClick={() => openPanel('settings')}><i style={{ background: theme.accent }}/>{theme.name}</button></footer>
    </div>
    {(notice || storageWarning) && <div className="tl-toast" role="status">{notice || storageWarning}</div>}
    {panel && <Modal title={panel === 'settings' ? t('Make yourself at home.', 'Maak het jouw plek.') : panel === 'training' ? t('The training room.', 'De trainingsruimte.') : panel === 'stats' ? t('Look how far you’ve come.', 'Kijk hoe ver je bent.') : panel === 'achievements' ? t('Your little victories.', 'Jouw kleine overwinningen.') : panel === 'custom' ? t('Bring your own words.', 'Neem je eigen woorden mee.') : panel === 'commands' ? t('Where shall we go?', 'Waar gaan we heen?') : t('A playground, with purpose.', 'Een speeltuin met een doel.')} subtitle={panel === 'settings' ? t('Changes apply to a fresh test when you close this window.', 'Wijzigingen gelden voor een nieuwe test zodra je dit venster sluit.') : panel === 'stats' ? t('Saved in this browser. Every practice counts.', 'Opgeslagen in deze browser. Elke oefening telt.') : panel === 'achievements' ? `${unlocked.length}/${ACHIEVEMENTS.length} ${t('unlocked', 'behaald')}` : undefined} t={t} onClose={closePanel} wide={['settings', 'stats', 'training', 'achievements'].includes(panel)}>
      {panel === 'settings' && <Settings settings={settings} update={change} t={t} onExport={exportBackup} onImport={importBackup} onResetProgress={() => { setResults([]); setXp(0); setResult(null); setEarned([]); setRecord(false); }} storageWarning={storageWarning}/>}
      {panel === 'training' && <div className="tl-training-room">{trainings.map(training => <button key={training.name} className="tl-training-card" disabled={training.disabled} onClick={training.action}><span className="tl-training-symbol"><Icon name={training.icon} size={24}/></span><h3>{training.name}</h3><p>{training.description}</p><small>{training.detail}<Icon name="arrow" size={15}/></small></button>)}</div>}
      {panel === 'achievements' && <AchievementList results={results} t={t} language={language}/>}
      {panel === 'commands' && <><label className="tl-command-search"><Icon name="command"/><input data-autofocus placeholder={t('Search modes, settings, training…', 'Zoek modi, instellingen, trainingen…')} value={search} onChange={e => setSearch(e.target.value)} autoFocus/></label><div className="tl-command-list">{commands.map(command => <button key={command.name} onClick={command.action}><Icon name={command.icon}/>{command.name}<Icon name="arrow" size={15}/></button>)}{!commands.length && <p className="tl-empty">{t('No commands found.', 'Geen opdrachten gevonden.')}</p>}</div></>}
      {panel === 'custom' && <div className="tl-custom"><p>{t('Paste a passage, an email, or something you are learning. Line breaks become spaces. Maximum 10,000 characters.', 'Plak een verhaal, een mail of iets wat je aan het leren bent. Regeleinden worden spaties. Maximaal 10.000 tekens.')}</p><label htmlFor="tl-custom-text">{t('Your practice text', 'Jouw oefentekst')}</label><textarea id="tl-custom-text" maxLength={10000} rows={8} value={settings.customText} onChange={e => change('customText', e.target.value)} placeholder={t('Your words go here…', 'Hier komen jouw woorden…')}/><div className="tl-custom-bottom"><span>{settings.customText.trim() ? settings.customText.trim().split(/\s+/).length : 0} {t('words', 'woorden')}</span><button className="tl-primary" disabled={!settings.customText.trim()} onClick={() => { const next = { ...settings, mode: 'custom' }; setSettings(next); settingsRef.current = next; setPanel(null); restart({ settings: next }); }}>{t('Practise this text', 'Oefen deze tekst')}<Icon name="arrow"/></button></div></div>}
      {panel === 'stats' && <div className="tl-stats-panel"><div className="tl-profile-summary"><span className="tl-profile-level">{level}<small>LEVEL</small></span><div><h3>{level < 4 ? t('Curious fingers', 'Nieuwsgierige vingers') : level < 8 ? t('Rhythm finder', 'Ritmevinder') : t('Lab legend', 'Lablegende')}</h3><p>{xp} XP · {levelCeiling - xp} XP {t('to your next level', 'tot je volgende level')}</p><div className="tl-progress-track"><i style={{ width: `${levelProgress}%` }}/></div></div><button className="tl-icon-button" aria-label={t('Export backup', 'Exporteer back-up')} onClick={exportBackup}><Icon name="download"/></button></div><div className="tl-stats-numbers">{[[completed.length, t('completed tests', 'voltooide tests')], [Math.round(best), t('best WPM · all modes', 'beste WPM · alle modi')], [completed.length ? `${Math.round(completed.reduce((sum, r) => sum + r.accuracy, 0) / completed.length)}%` : '—', t('average accuracy', 'gemiddeld nauwkeurig')], [dayStreak, t('day streak', 'dagenreeks')]].map(([value, label]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>{completed.length > 1 && <LineChart history samples={completed.slice(0, 30).reverse()} t={t}/>}
        {weakWords.length > 0 && <div className="tl-weak-words"><h3>{t('Words that deserve another go', 'Woorden die nog een ronde verdienen')}</h3><p>{weakWords.join(' · ')}</p><button className="tl-secondary" onClick={() => launchTraining({ mode: 'words', wordCount: 25 }, weakWords)}>{t('Train weak spots', 'Train zwakke plekken')}<Icon name="target"/></button></div>}
        <div className="tl-history-heading"><h3>{t('Your recent sessions', 'Je recente sessies')}</h3><select aria-label={t('Filter history language', 'Filter geschiedenis op taal')} value={historyFilter} onChange={e => setHistoryFilter(e.target.value)}><option value="all">{t('All languages', 'Alle talen')}</option><option value="nl">Nederlands</option><option value="en">English</option></select></div>{history.length ? <div className="tl-history-scroll"><table className="tl-history-table"><thead><tr>{['WPM', t('accuracy', 'nauwkeurig'), t('test', 'test'), t('language', 'taal'), t('date', 'datum')].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{history.slice(0, 50).map(r => <tr key={r.id}><td>{Math.round(r.wpm)}</td><td>{Math.round(r.accuracy)}%</td><td>{t(...(modeNames[r.mode] || modeNames.time))} · {r.mode === 'words' ? `${r.wordCount}w` : `${Math.round(r.elapsed)}s`}{r.practice ? ' *' : ''}</td><td>{r.language.toUpperCase()}</td><td>{new Date(r.date).toLocaleDateString(language === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'short' })}</td></tr>)}</tbody></table></div> : <p className="tl-empty">{t('Your first test is the start of your story. Let’s type.', 'Je eerste test is het begin van je verhaal. Tijd om te typen.')}</p>}<button className="tl-text-button" onClick={() => downloadJson(results, `type-lee-results-${dayKey()}.json`)}><Icon name="download" size={15}/>{t('Export all results as JSON', 'Exporteer alle resultaten als JSON')}</button></div>}
      {panel === 'about' && <div className="tl-about"><span className="tl-about-mark">t<span>l</span>_</span><p>{t('Type-Lee turns a little daily practice into a game. An independent Lab experiment by Jaymian-Lee, inspired by the thoughtful typing experience of Monkeytype.', 'Type-Lee maakt van een beetje dagelijkse oefening een game. Een zelfstandig Lab-experiment van Jaymian-Lee, geïnspireerd door de fijne typervaring van Monkeytype.')}</p><h3>{t('How your score works', 'Zo werkt je score')}</h3><p>{t('WPM counts characters in correct words, divided by five, per minute. Raw WPM includes incorrect words. Accuracy counts every correct input against all inputs, including corrected errors. Consistency shows how stable your per-second pace was.', 'WPM telt tekens in correcte woorden, gedeeld door vijf, per minuut. Bruto WPM telt ook onjuiste woorden. Nauwkeurigheid vergelijkt alle juiste invoer met alle invoer, inclusief fouten die je herstelt. Consistentie laat zien hoe stabiel je tempo per seconde was.')}</p><h3>{t('A little game, a lot of practice', 'Een beetje game, heel veel oefening')}</h3><p>{t('Clean words build your combo. Finishing a test earns XP. Levels, badges, and daily goals celebrate your progress. Survival gives you three lives; races use a constant-speed ghost. Daily words reset at midnight in Amsterdam. Records are compared within the same language, mode, length, word set, and rules.', 'Foutloze woorden bouwen je combo op. Voltooide tests leveren XP op. Levels, badges en dagdoelen vieren je vooruitgang. Survival geeft je drie levens; races hebben een ghost met vaste snelheid. Dagwoorden wisselen om middernacht in Amsterdam. Records vergelijken dezelfde taal, modus, lengte, woordenlijst en regels.')}</p><p>{t('Your last 500 tests are saved locally. Export a backup to keep them or move them to another browser. There is no online leaderboard or account synchronisation.', 'Je laatste 500 tests worden lokaal opgeslagen. Exporteer een back-up om ze te bewaren of mee te nemen naar een andere browser. Er is geen online leaderboard of accountsynchronisatie.')}</p><a href="https://monkeytype.com" target="_blank" rel="noreferrer">{t('Inspired by Monkeytype', 'Geïnspireerd door Monkeytype')}<Icon name="arrow" size={14}/></a></div>}
    </Modal>}
  </div>;
}
