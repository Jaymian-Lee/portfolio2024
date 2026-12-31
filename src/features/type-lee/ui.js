import React, { useEffect, useRef, useState } from 'react';
import { ACHIEVEMENTS, DEFAULT_SETTINGS, THEMES, WORDS } from './content';

const paths = {
    keyboard: <><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 15h10"/></>,
    settings: <><path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3a7 7 0 0 0 11.6-1"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    back: <path d="M19 12H5m6-6-6 6 6 6"/>,
    x: <path d="m6 6 12 12M6 18 18 6"/>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    words: <><path d="M4 6h16M4 12h11M4 18h14"/></>,
    quote: <><path d="M4 12h5V5H3v7c0 4 2 6 5 7m9-7h4V5h-6v7c0 4 2 6 5 7"/></>,
    mountain: <><path d="m2 19 7-12 4 6 3-4 6 10ZM7 10l3 3 1-2"/></>,
    pencil: <><path d="m15 4 5 5M3 21l5-1L21 7l-5-5L3 15Z"/></>,
    flag: <><path d="M5 21V3m0 1c5-4 9 4 14 0v10c-5 4-9-4-14 0"/></>,
    heart: <path d="M12 21 3 12a5.7 5.7 0 0 1 9-7 5.7 5.7 0 0 1 9 7Z"/>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></>,
    bolt: <path d="m13 2-9 12h7l-1 8 10-13h-7Z"/>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    trophy: <><path d="M7 3h10v7a5 5 0 0 1-10 0Zm5 12v6m-4 0h8M7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4"/></>,
    chart: <><path d="M4 3v17h17M8 16l4-6 4 3 5-8"/></>,
    flame: <path d="M12 2c1 6 6 7 7 12a7 7 0 0 1-14 0c0-3 2-5 3-7 0 4 2 4 3 3 2-2 1-5 1-8Z"/>,
    sprout: <><path d="M12 21V11m0 4C3 17 2 10 3 7c6-1 9 2 9 8Zm0-4c-2-7 4-10 9-9 0 6-3 10-9 9Z"/></>,
    layers: <><path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/></>,
    rocket: <><path d="M8 16c-3-8 5-14 13-13 1 8-5 16-13 13Zm0-5H4l-2 5h6m5 0v4l-5 2v-6M5 19l-2 2"/><circle cx="15" cy="9" r="2"/></>,
    shield: <><path d="m12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6ZM8 12l3 3 5-6"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    volume: <><path d="M11 4 6 8H2v8h4l5 4Zm4 4a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
    command: <><path d="M8 8h8v8H8ZM8 8H5a3 3 0 1 1 3-3v3Zm8 0V5a3 3 0 1 1 3 3h-3Zm0 8h3a3 3 0 1 1-3 3v-3Zm-8 0v3a3 3 0 1 1-3-3h3Z"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/></>,
};

export const Icon = React.memo(function Icon({ name, size = 18, ...props }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] || paths.bolt}</svg>;
});

export function Modal({ title, subtitle, onClose, children, wide = false, t }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = ref.current;
    const focusable = () => [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length);
    (dialog.querySelector('[data-autofocus]') || focusable()[0])?.focus();
    const keydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current(); }
      if (e.key === 'Tab') {
        const els = focusable(), first = els[0], last = els[els.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    dialog.addEventListener('keydown', keydown);
    return () => { document.body.style.overflow = previousOverflow; dialog.removeEventListener('keydown', keydown); previous?.focus(); };
  }, []);
  return <div className="tl-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section ref={ref} className={`tl-dialog ${wide ? 'tl-dialog-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="tl-dialog-title" tabIndex={-1}><header className="tl-dialog-header"><div><h2 id="tl-dialog-title">{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="tl-icon-button" aria-label={t('Close', 'Sluiten')} onClick={onClose}><Icon name="x"/></button></header>{children}</section></div>;
}

export function LineChart({ samples, t, history = false }) {
  if (!samples.length) return <p className="tl-empty">{t('Your graph appears after a few seconds of typing.', 'Je grafiek verschijnt na een paar seconden typen.')}</p>;
  const width = 760, height = 180, pad = 30;
  const maximum = Math.max(20, ...samples.map(s => Math.max(s.wpm, s.raw || 0)));
  const y = n => height - pad - n / maximum * (height - pad * 2);
  const x = i => pad + i / Math.max(1, samples.length - 1) * (width - pad * 2);
  const path = key => samples.map((s, i) => `${i ? 'L' : 'M'}${x(i)},${y(s[key] || 0)}`).join(' ');
  return <div className="tl-chart"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t(history ? 'Speed across your recent tests' : 'Speed in words per minute over time', history ? 'Snelheid van je recente tests' : 'Snelheid in woorden per minuut door de tijd')}>
    {[0, .5, 1].map(fraction => <g key={fraction}><line x1={pad} x2={width - pad} y1={y(maximum * fraction)} y2={y(maximum * fraction)} className="tl-gridline"/><text x="0" y={y(maximum * fraction) + 4}>{Math.round(maximum * fraction)}</text></g>)}
    {!history && <path d={path('raw')} className="tl-raw-line"/>}<path d={path('wpm')} className="tl-wpm-line"/>
    {samples.map((sample, i) => sample.errors ? <circle key={i} cx={x(i)} cy={height - 17} r="3" className="tl-error-dot"><title>{sample.errors} {t('errors', 'fouten')}</title></circle> : null)}
    <text x={pad} y={height - 1}>{history ? '1' : '0s'}</text><text textAnchor="end" x={width - pad} y={height - 1}>{history ? samples.length : `${samples.at(-1).second}s`}</text>
  </svg><div className="tl-chart-legend"><span><i/>WPM</span>{!history && <><span><i className="tl-muted-dot"/>{t('raw', 'bruto')}</span><span><i className="tl-red-dot"/>{t('errors', 'fouten')}</span></>}</div></div>;
}

const settingGroups = [
  ['practice', 'Practice', 'Oefening', 'keyboard'], ['behavior', 'Behaviour', 'Gedrag', 'target'], ['appearance', 'Appearance', 'Weergave', 'sun'], ['sound', 'Sound', 'Geluid', 'volume'], ['data', 'Your data', 'Je gegevens', 'layers'],
];

export function Settings({ settings: s, update, t, onExport, onImport, onResetProgress, storageWarning }) {
  const [group, setGroup] = useState('practice');
  const [message, setMessage] = useState('');
  const [numberDraft, setNumberDraft] = useState({});
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef(null);
  const select = (key, en, nl, options, description) => <label className="tl-setting"><span><strong>{t(en, nl)}</strong>{description && <small>{t(...description)}</small>}</span><select value={s[key]} onChange={e => update(key, e.target.value)}>{options.map(option => { const [value, english, dutch] = Array.isArray(option) ? option : [option, option, option]; return <option value={value} key={value}>{t(english, dutch || english)}</option>; })}</select></label>;
  const toggle = (key, en, nl, description) => <label className="tl-setting"><span><strong>{t(en, nl)}</strong>{description && <small>{t(...description)}</small>}</span><input type="checkbox" role="switch" checked={s[key]} onChange={e => update(key, e.target.checked)}/></label>;
  const number = (key, en, nl, min, max, description, step = 1) => <label className="tl-setting"><span><strong>{t(en, nl)}</strong>{description && <small>{t(...description)}</small>}</span><input type="number" value={numberDraft[key] ?? s[key]} min={min} max={max} step={step} onChange={e => setNumberDraft(previous => ({ ...previous, [key]: e.target.value }))} onBlur={() => { if (numberDraft[key] !== undefined) update(key, numberDraft[key] === '' ? s[key] : Number(numberDraft[key])); setNumberDraft(previous => { const next = { ...previous }; delete next[key]; return next; }); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}/></label>;
  const off = ['off', 'Off', 'Uit'];
  return <div className="tl-settings"><nav className="tl-setting-nav" aria-label={t('Settings categories', 'Instellingencategorieën')}>{settingGroups.map(([id, en, nl, icon]) => <button key={id} aria-pressed={group === id} className={group === id ? 'is-active' : ''} onClick={() => setGroup(id)}><Icon name={icon}/>{t(en, nl)}</button>)}</nav><div className="tl-setting-content">
    {group === 'practice' && <>
      <p className="tl-eyebrow">{t('Make it your practice', 'Jouw manier van oefenen')}</p>
      {select('language', 'Word language', 'Woordentaal', [['nl', 'Dutch', 'Nederlands'], ['en', 'English', 'Engels']])}
      {select('dictionary', 'Word set', 'Woordenlijst', [['common', 'Everyday words', 'Dagelijkse woorden'], ['extended', 'Expanded vocabulary', 'Uitgebreide woordenschat'], ['code', 'Code & symbols', 'Code & symbolen']], ['Common words for rhythm; expanded words for variety.', 'Dagelijkse woorden voor ritme; uitgebreid voor meer variatie.'])}
      <p className="tl-setting-note">{WORDS[s.language].common.length} {t('everyday words', 'dagelijkse woorden')} · {new Set([...WORDS[s.language].common, ...WORDS[s.language].extended]).size} {t('expanded words', 'uitgebreide woorden')} · {WORDS[s.language].code.length} {t('code tokens', 'codetermen')}</p>
      {toggle('punctuation', 'Punctuation', 'Leestekens')}{toggle('numbers', 'Numbers', 'Cijfers')}
      {number('time', 'Custom duration (seconds)', 'Eigen tijdsduur (seconden)', 5, 600)}
      {number('wordCount', 'Custom word count', 'Eigen aantal woorden', 1, 500)}
      {select('quoteLength', 'Passage length', 'Tekstlengte', [['short', 'Short', 'Kort'], ['medium', 'Medium', 'Gemiddeld'], ['long', 'Long', 'Lang']])}
      {select('modifier', 'Fun modifier', 'Speelvariant', [off, ['capitals', 'ALL CAPS', 'HOOFDLETTERS'], ['reverse', 'Backwards words', 'Omgekeerde woorden'], ['binary', 'Binary', 'Binair'], ['mixed', 'rAnDoM cAsE', 'wIsSeLcAsE']])}
      {number('pace', 'Ghost speed (WPM)', 'Ghostsnelheid (WPM)', 0, 250, ['0 turns off the pacer. Races default to 60 WPM.', '0 zet de tempohulp uit. Races gebruiken standaard 60 WPM.'])}
    </>}
    {group === 'behavior' && <>
      {select('difficulty', 'Difficulty', 'Moeilijkheid', [['normal', 'Normal', 'Normaal'], ['expert', 'Expert', 'Expert'], ['master', 'Master', 'Master']], ['Expert: fail on an incorrect submitted word. Master: fail on your first error.', 'Expert: een fout ingestuurd woord beëindigt de test. Master: de eerste fout beëindigt de test.'])}
      {select('stopOnError', 'Stop on error', 'Stop bij fout', [off, ['word', 'Word', 'Woord'], ['letter', 'Letter', 'Letter']], ['Require a corrected word, or block each incorrect letter.', 'Vereis een correct woord, of blokkeer elke onjuiste letter.'])}
      {select('confidence', 'Confidence mode', 'Zekerheidsmodus', [off, ['word', 'Current word only', 'Alleen huidig woord'], ['max', 'No backspace', 'Geen backspace']])}
      {toggle('freedom', 'Freedom mode', 'Vrij corrigeren', ['Return to correctly submitted words with backspace.', 'Ga met backspace ook terug naar correct ingestuurde woorden.'])}
      {toggle('strictSpace', 'Strict spaces', 'Strikte spaties', ['An empty word counts as an error.', 'Een leeg woord telt als fout.'])}
      {toggle('quickEnd', 'Quick end', 'Snel afronden', ['Finish the final word at its target length, even if incorrect.', 'Rond het laatste woord op de verwachte lengte af, ook bij een fout.'])}
      {toggle('blind', 'Blind mode', 'Blindmodus', ['Hide errors during the test. Results still count every error.', 'Verberg fouten tijdens het typen. Het resultaat telt alle fouten.'])}
      {toggle('lazy', 'Ignore diacritics', 'Negeer accenten', ['Type e for é. Case is still checked.', 'Typ e voor é. Hoofdletters blijven meetellen.'])}
      {number('minWpm', 'Minimum speed (WPM)', 'Minimumsnelheid (WPM)', 0, 250, ['Checked after 5 seconds. 0 disables this rule.', 'Controle vanaf 5 seconden. 0 schakelt deze regel uit.'])}
      {number('minAccuracy', 'Minimum accuracy (%)', 'Minimale nauwkeurigheid (%)', 0, 100)}
      {toggle('quickRestart', 'Restart with Tab', 'Herstarten met Tab', ['Off: Tab then Enter. Applies only inside the typing field.', 'Uit: Tab en daarna Enter. Geldt alleen in het typveld.'])}
    </>}
    {group === 'appearance' && <>
      <p className="tl-eyebrow">{t('Pick your atmosphere', 'Kies je sfeer')}</p>
      <div className="tl-theme-grid">{Object.entries(THEMES).map(([id, theme]) => <button key={id} onClick={() => update('theme', id)} aria-pressed={s.theme === id} style={{ background: theme.bg, color: theme.accent, borderColor: s.theme === id ? theme.accent : 'transparent' }}><span style={{ color: theme.ink }}>Aa</span><i style={{ background: theme.accent }}/>{theme.name}</button>)}</div>
      {select('font', 'Typing font', 'Typlettertype', [['mono', 'Monospace', 'Monospace'], ['sans', 'Sans serif', 'Schreefloos'], ['serif', 'Serif', 'Met schreef']])}
      {number('fontSize', 'Font size (px)', 'Lettergrootte (px)', 18, 44)}
      {select('caret', 'Caret style', 'Cursorstijl', [['line', 'Line', 'Lijn'], ['block', 'Block', 'Blok'], ['underline', 'Underline', 'Onderstreping'], ['outline', 'Outline', 'Omtrek']])}
      {toggle('smooth', 'Smooth scrolling', 'Vloeiend scrollen')}
      {toggle('liveStats', 'Live speed & accuracy', 'Live snelheid & nauwkeurigheid')}
      {select('timer', 'Progress indicator', 'Voortgangsindicator', [['bar', 'Bar & text', 'Balk & tekst'], ['text', 'Text', 'Tekst'], off])}
      {select('unit', 'Speed unit', 'Snelheidseenheid', [['wpm', 'Words per minute', 'Woorden per minuut'], ['cpm', 'Characters per minute', 'Tekens per minuut']])}
      {select('typedEffect', 'Typed words', 'Getypte woorden', [['keep', 'Keep', 'Tonen'], ['fade', 'Fade', 'Vervagen'], ['hide', 'Hide', 'Verbergen']])}
      {select('keyboard', 'On-screen keyboard', 'Toetsenbord in beeld', [off, ['static', 'Static', 'Statisch'], ['react', 'Last pressed key', 'Laatst getypte toets'], ['next', 'Next key', 'Volgende toets']])}
      {select('layout', 'Keyboard display layout', 'Toetsenbordweergave', ['qwerty', 'azerty', 'dvorak', 'colemak'], ['Visual guide only. Your system keyboard layout stays in control.', 'Visuele hulp. Je systeem bepaalt welke letters je toetsen typen.'])}
      {toggle('focus', 'Focus while typing', 'Focus tijdens het typen', ['Dim navigation and training cards during a test.', 'Laat navigatie en oefenkaarten vervagen tijdens een test.'])}
      {toggle('reducedMotion', 'Reduce motion', 'Minder beweging')}
    </>}
    {group === 'sound' && <>
      {select('sound', 'Key sound', 'Toetsgeluid', [off, ['click', 'Click', 'Klik'], ['pop', 'Pop', 'Pop'], ['beep', 'Beep', 'Piep']])}
      {toggle('errorSound', 'Error sound', 'Foutgeluid')}
      <label className="tl-setting"><span><strong>{t('Volume', 'Volume')}</strong><small>{s.volume}%</small></span><input type="range" min="0" max="100" value={s.volume} onChange={e => update('volume', Number(e.target.value))}/></label>
      <p className="tl-setting-note">{t('Sounds play on your next keystroke. All sounds are generated locally.', 'Geluid hoor je bij je volgende toetsaanslag. Alle geluiden worden lokaal gemaakt.')}</p>
    </>}
    {group === 'data' && <>
      <p>{t('Your settings, XP, and last 500 results are stored in this browser. No account needed.', 'Je instellingen, XP en laatste 500 resultaten worden in deze browser opgeslagen. Je hebt geen account nodig.')}</p>
      {storageWarning && <p role="status" className="tl-warning">{storageWarning}</p>}
      <div className="tl-button-row"><button onClick={onExport} className="tl-primary"><Icon name="download"/>{t('Export backup', 'Exporteer back-up')}</button><button onClick={() => fileRef.current?.click()} className="tl-secondary">{t('Import backup', 'Importeer back-up')}</button></div>
      <input hidden ref={fileRef} type="file" accept="application/json,.json" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; try { if (file.size > 8000000) throw new Error(); const data = JSON.parse(await file.text()); onImport(data); setMessage(t('Backup imported.', 'Back-up geïmporteerd.')); } catch { setMessage(t('This is not a valid Type-Lee backup.', 'Dit is geen geldige Type-Lee-back-up.')); } e.target.value = ''; }}/>
      {message && <p role="status">{message}</p>}
      <button className="tl-secondary" onClick={() => Object.entries(DEFAULT_SETTINGS).forEach(([key, value]) => update(key, value))}>{t('Restore default settings', 'Herstel standaardinstellingen')}</button>
      <p className="tl-setting-note">{t('Restoring settings keeps your progress. Importing a backup merges results and keeps the highest XP total.', 'Instellingen herstellen behoudt je voortgang. Een back-up importeren voegt resultaten samen en behoudt het hoogste XP-totaal.')}</p>
      <div className="tl-reset-progress"><h3>{t('Start a new journey', 'Begin een nieuw avontuur')}</h3><p className="tl-setting-note">{t('Clear all locally saved results, XP, achievements, and streaks. Export a backup first if you want to keep them.', 'Wis alle lokaal opgeslagen resultaten, XP, prestaties en reeksen. Exporteer eerst een back-up als je ze wilt bewaren.')}</p>{confirmReset ? <div className="tl-button-row"><button className="tl-secondary tl-danger" onClick={() => { onResetProgress(); setConfirmReset(false); setMessage(t('Your progress has been cleared.', 'Je voortgang is gewist.')); }}>{t('Yes, clear my progress', 'Ja, wis mijn voortgang')}</button><button className="tl-secondary" onClick={() => setConfirmReset(false)}>{t('Cancel', 'Annuleren')}</button></div> : <button className="tl-text-button" onClick={() => setConfirmReset(true)}>{t('Reset progress…', 'Voortgang wissen…')}</button>}</div>
    </>}
  </div></div>;
}

export function AchievementList({ results, t, language }) {
  const completed = results.filter(r => !r.failed);
  return <div className="tl-achievements">{ACHIEVEMENTS.map(a => { const unlocked = a.check(completed); return <article key={a.id} className={unlocked ? 'is-unlocked' : ''}><span className="tl-achievement-icon"><Icon name={a.icon} size={25}/></span><div><h3>{a[language][0]}</h3><p>{a[language][1]}</p></div><span aria-label={unlocked ? t('Unlocked', 'Behaald') : t('Locked', 'Vergrendeld')}><Icon name={unlocked ? 'check' : 'lock'}/></span></article>; })}</div>;
}

export function downloadJson(value, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
