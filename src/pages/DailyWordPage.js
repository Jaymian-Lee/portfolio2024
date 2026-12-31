import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Seo from '../components/Seo';
import { createBreadcrumbSchema, createWebPageSchema, createWebsiteSchema, siteSeo } from '../data/seo';
import { WORD_RULES, buildStorageKey, getTodayKey, normalizeWord } from '../utils/dailyWord';
import FloatingUtilityBar from '../components/FloatingUtilityBar';
import AnimatedIcon from '../components/AnimatedIcon';
import LabBackLink from '../components/LabBackLink';
import { buildAiContext } from '../utils/aiContext';
import { getAlternateLocalePaths, getLanguageSwitchPath, getLocaleFromPathname, localizePath } from '../utils/locale';
import './DailyWordPage.css';

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const LETTER_INPUT_REGEX = /^\p{L}$/u;
const NAME_COMPARABLE_REGEX = /[^a-z0-9]/g;
const REPLAY_NOTICE_DURATION_MS = 15_000;

const normalizeGuessChar = (value) => normalizeWord(value);
const normalizeComparableName = (value) => normalizeWord(value).replace(NAME_COMPARABLE_REGEX, '');
const isFailedLeaderboardEntry = (entry) => entry?.result === 'failed';
const getScoreRecordKey = (record) => `${record?.dateKey || ''}-${record?.submittedAt || 0}`;
const DECOY_WORDS = {
  en: ['lumet', 'varin', 'solen', 'mavik', 'rulix'],
  nl: ['lumet', 'varin', 'solen', 'mavik', 'rulix']
};

const getDecoyWord = (dateKey, language, actualWord = '') => {
  const words = DECOY_WORDS[language] || DECOY_WORDS.en;
  const seed = String(dateKey || '').split('').reduce((total, char) => total + char.charCodeAt(0), 0);
  const candidate = words[seed % words.length];
  return candidate === normalizeWord(actualWord) ? words[(seed + 1) % words.length] : candidate;
};

const compareLeaderboardEntries = (a, b) => {
  const aFailed = isFailedLeaderboardEntry(a);
  const bFailed = isFailedLeaderboardEntry(b);
  if (aFailed !== bFailed) return aFailed ? 1 : -1;

  if (a.attempts !== b.attempts) return a.attempts - b.attempts;

  const aDuration = Number.isInteger(a.durationMs) ? a.durationMs : Number.MAX_SAFE_INTEGER;
  const bDuration = Number.isInteger(b.durationMs) ? b.durationMs : Number.MAX_SAFE_INTEGER;
  if (aDuration !== bDuration) return aDuration - bDuration;

  return Number(a.submittedAt || 0) - Number(b.submittedAt || 0);
};

const levenshteinDistance = (a, b) => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let current = new Array(b.length + 1);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost
      );
    }
    const spare = previous;
    previous = current;
    current = spare;
  }

  return previous[b.length];
};

const copy = {
  en: {
    title: 'Word-Lee',
    subtitle: 'One fun word every day.',
    back: 'Back to The Lab',
    howTo: 'Guess the 5 letter word in 6 tries.',
    oneRoundRule: 'You can only play 1 full round per day per language.',
    placeholder: 'Type with keyboard or tap below',
    won: 'Great job. You solved today\'s word.',
    lost: 'Round complete. Come back tomorrow.',
    next: 'New word every day at local midnight.',
    enter: 'Enter',
    del: 'Delete',
    invalid: 'Use exactly 5 letters.',
    invalidWord: 'That word is not in the dictionary.',
    wordValidationError: 'Could not verify that word right now. Try again.',
    alreadyDone: 'You already finished this language today.',
    answer: 'Today\'s word',
    askMe: 'Questions?',
    askTitle: 'Questions?',
    askSubtitle: 'Ask anything about Jaymian-Lee, projects, services, and this website.',
    askPlaceholder: 'Type your question',
    askSend: 'Send',
    askThinking: 'Thinking...',
    askError: 'The assistant is temporarily unavailable.',
    askGreeting: 'Hi, ask me anything about Jaymian-Lee, this portfolio, services, projects, and Word-Lee.',
    leaderboardTitle: 'Word-Lee records',
    leaderboardSubtitle: 'Best completed rounds. Fewer guesses wins; time breaks ties.',
    yesterdayWinnerTitle: 'Month record',
    dailyTopperTitle: 'Today\'s leader',
    weeklyTopppersTitle: 'This week',
    weeklyTopppersSubtitle: 'Monday to Sunday',
    yesterdayWinnerEmpty: 'No completed rounds this month yet.',
    leaderboardEmpty: 'No completed rounds today yet.',
    weeklyEmpty: 'No completed rounds have been logged this week.',
    leaderboardLoading: 'Loading latest records…',
    leaderboardLocked: 'Finish today\'s round to add your best result.',
    leaderboardSaved: 'Your result is safely on the board.',
    leaderboardNameLabel: 'Your name',
    leaderboardNamePlaceholder: 'Type your name',
    leaderboardNameExists: 'That name already exists as',
    leaderboardNameSuggestion: 'Did you mean',
    leaderboardNameDecision: 'Use the existing name to keep scores together, or create a new one.',
    leaderboardNameUseExisting: 'Use existing',
    leaderboardNameCreateNew: 'Create new',
    leaderboardNameEdit: 'Edit name',
    leaderboardNameCreatedNew: 'A new name will be created.',
    leaderboardNameRequired: 'Choose first: use the existing name or create a new one.',
    leaderboardSubmit: 'Submit score',
    leaderboardSubmitLoading: 'Saving...',
    leaderboardSubmitted: 'Score submitted',
    leaderboardFailedSubmitted: 'Close call added to the board.',
    leaderboardHint: 'Only available after solving.',
    leaderboardFailedHint: 'Even a near miss can earn a spot on the board.',
    leaderboardAttempts: 'tries',
    leaderboardError: 'Could not update leaderboard.',
    joinBoardCta: 'Join leaderboard',
    joinBoardTitle: 'Join today\'s leaderboard',
    joinBoardText: 'Want your name on the board? Enter it now.',
    joinBoardCongrats: 'Congrats! Lock in your name and share the win.',
    joinBoardLostTitle: 'So close.',
    joinBoardLostText: 'You did not crack the word, but the board still wants to meet your attempt.',
    joinBoardLostCongrats: 'Tough round. Nice try, nice vibe.',
    resultFailed: 'Lost it',
    myScoresTitle: 'Score spotlight',
    myScoresSearchPlaceholder: 'Search or pick a player',
    myScoresEmpty: 'No scores saved yet for this name.',
    replayTitle: 'Guesses',
    replayWord: 'Word',
    replayUnavailable: 'The guesses were not saved for this round.',
    replayLocked: 'Today\'s guesses are available tomorrow.',
    todayReplayTitle: 'Not so fast',
    todayReplayLocked: [
      'Nice try - finish today\'s Word-Lee yourself before you peek at the results.',
      'A little early to peek. Your own round comes first.',
      'The score board keeps today\'s answers secret until you finish playing.',
      'No shortcuts today. Make your guesses first, then compare them with everyone else.',
      'Close call, detective. Solve today\'s word before opening the results.',
    ],
    replayOpen: 'View guesses',
    replayClose: 'Close guess history',
    durationLabel: 'time',
    durationNA: 'N/A',
    worldRecord: 'WR',
    myScoresPR: 'PR',
    footerQuickLinksTitle: 'Quick links',
    footerProjectsTitle: 'Projects',
    footerConnectTitle: 'Connect',
    footerWordleeText: 'Word-Lee is your daily language workout with warm, playful words.',
    footerBuilt: 'Built with care in Limburg'
  },
  nl: {
    title: 'Word-Lee',
    subtitle: 'Elke dag een leuk woord.',
    back: 'Terug naar The Lab',
    howTo: 'Raad het woord van 5 letters in 6 pogingen.',
    oneRoundRule: 'Je kunt per taal maar 1 volledige ronde per dag spelen.',
    placeholder: 'Typ met toetsenbord of tik hieronder',
    won: 'Lekker bezig. Je hebt het woord geraden.',
    lost: 'Ronde klaar. Kom morgen terug.',
    next: 'Elke dag om middernacht een nieuw woord.',
    enter: 'Enter',
    del: 'Wissen',
    invalid: 'Gebruik precies 5 letters.',
    invalidWord: 'Dit woord staat niet in het woordenboek.',
    wordValidationError: 'Dit woord kon nu niet worden gecontroleerd. Probeer het opnieuw.',
    alreadyDone: 'Je hebt deze taal vandaag al uitgespeeld.',
    answer: 'Woord van vandaag',
    askMe: 'Vragen?',
    askTitle: 'Vragen?',
    askSubtitle: 'Vraag alles over Jaymian-Lee, projecten, services en deze website.',
    askPlaceholder: 'Typ je vraag',
    askSend: 'Verstuur',
    askThinking: 'Even denken...',
    askError: 'De assistent is tijdelijk niet beschikbaar.',
    askGreeting: 'Hi, vraag me alles over Jaymian-Lee, deze portfolio, services, projecten en Word-Lee.',
    leaderboardTitle: 'Word-Lee records',
    leaderboardSubtitle: 'Beste afgeronde rondes. Minder pogingen wint; tijd breekt de gelijke stand.',
    yesterdayWinnerTitle: 'Maandrecord',
    dailyTopperTitle: 'Koploper van vandaag',
    weeklyTopppersTitle: 'Deze week',
    weeklyTopppersSubtitle: 'Maandag t/m zondag',
    yesterdayWinnerEmpty: 'Deze maand zijn er nog geen rondes afgerond.',
    leaderboardEmpty: 'Vandaag is er nog geen ronde afgerond.',
    weeklyEmpty: 'Deze week zijn er nog geen rondes afgerond.',
    leaderboardLoading: 'Nieuwste records laden…',
    leaderboardLocked: 'Rond de dagelijkse challenge af om je beste resultaat toe te voegen.',
    leaderboardSaved: 'Je resultaat staat op het scorebord.',
    leaderboardNameLabel: 'Jouw naam',
    leaderboardNamePlaceholder: 'Vul je naam in',
    leaderboardNameExists: 'Die naam bestaat al als',
    leaderboardNameSuggestion: 'Bedoel je soms',
    leaderboardNameDecision: 'Gebruik de bestaande naam om scores samen te houden, of maak een nieuwe naam.',
    leaderboardNameUseExisting: 'Gebruik bestaande',
    leaderboardNameCreateNew: 'Maak nieuwe',
    leaderboardNameEdit: 'Pas naam aan',
    leaderboardNameCreatedNew: 'Er wordt een nieuwe naam aangemaakt.',
    leaderboardNameRequired: 'Kies eerst: bestaande naam gebruiken of nieuwe naam maken.',
    leaderboardSubmit: 'Score opslaan',
    leaderboardSubmitLoading: 'Opslaan...',
    leaderboardSubmitted: 'Score opgeslagen',
    leaderboardFailedSubmitted: 'Je close call staat nu ook op het bord.',
    leaderboardHint: 'Pas beschikbaar nadat je hebt gewonnen.',
    leaderboardFailedHint: 'Ook een bijna-miss kan een plekje op het bord krijgen.',
    leaderboardAttempts: 'pogingen',
    leaderboardError: 'Scorebord kon niet worden bijgewerkt.',
    joinBoardCta: 'Naar scorebord',
    joinBoardTitle: 'Op het scorebord van vandaag?',
    joinBoardText: 'Wil je op het scorebord? Vul dan nu je naam in.',
    joinBoardCongrats: 'Gefeliciteerd! Zet je naam erbij en maak het officieel.',
    joinBoardLostTitle: 'Zo dicht erbij.',
    joinBoardLostText: 'Je hebt het woord niet gehaald, maar het bord wil je poging alsnog zien.',
    joinBoardLostCongrats: 'Lastige ronde. Mooie poging, mooie energie.',
    resultFailed: 'Net niet',
    myScoresTitle: 'Score spotlight',
    myScoresSearchPlaceholder: 'Zoek of kies een speler',
    myScoresEmpty: 'Nog geen scores opgeslagen voor deze naam.',
    replayTitle: 'Gokgeschiedenis',
    replayWord: 'Woord',
    replayUnavailable: 'De gokbeurten zijn bij deze ronde niet opgeslagen.',
    replayLocked: 'De gokken van vandaag zijn morgen zichtbaar.',
    todayReplayTitle: 'Even geduld',
    todayReplayLocked: [
      'Jij dacht natuurlijk het woord al te zien zonder dat je hem zelf al geraden had. Eerst even zelf proberen!',
      'Aha, stiekem even spieken? Maak eerst jouw eigen ronde af.',
      'De uitslag van vandaag blijft nog even geheim tot jij hebt gespeeld.',
      'Geen sluiproute vandaag. Eerst gokken, daarna mag je vergelijken.',
      'Bijna, speurneus. Raad eerst het woord van vandaag en kijk dan gerust rond.',
    ],
    replayOpen: 'Bekijk gokken',
    replayClose: 'Sluit gokgeschiedenis',
    durationLabel: 'tijd',
    durationNA: 'N/A',
    worldRecord: 'WR',
    myScoresPR: 'PR',
    footerQuickLinksTitle: 'Snelle links',
    footerProjectsTitle: 'Projecten',
    footerConnectTitle: 'Connect',
    footerWordleeText: 'Word-Lee is je dagelijkse taalworkout met warme, speelse woorden.',
    footerBuilt: 'Met zorg gebouwd in Limburg'
  }
};

const getInitialState = (language, dateKey) => {
  const key = buildStorageKey(language, dateKey);
  const saved = localStorage.getItem(key);
  if (!saved) {
    return { guesses: [], evaluations: [], status: 'playing', startedAt: null, durationMs: null, answer: null };
  }

  try {
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed.guesses) && Array.isArray(parsed.evaluations) && parsed.status) {
      return {
        guesses: parsed.guesses,
        evaluations: parsed.evaluations,
        status: parsed.status,
        startedAt: Number.isInteger(parsed.startedAt) ? parsed.startedAt : null,
        durationMs: Number.isInteger(parsed.durationMs) ? parsed.durationMs : null,
        answer: typeof parsed.answer === 'string' && /^[a-z]{5}$/.test(normalizeWord(parsed.answer))
          ? normalizeWord(parsed.answer)
          : null
      };
    }
  } catch {
    return { guesses: [], evaluations: [], status: 'playing', startedAt: null, durationMs: null, answer: null };
  }

  return { guesses: [], evaluations: [], status: 'playing', startedAt: null, durationMs: null, answer: null };
};



const formatWeekdayLabel = (dateKey, language) => {
  const locale = language === 'nl' ? 'nl-NL' : 'en-GB';
  const date = new Date(`${dateKey}T00:00:00`);
  const dayLabel = date.toLocaleDateString(locale, { weekday: 'long' });
  const normalizedDayLabel = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);
  const shortDate = date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  return `${normalizedDayLabel} (${shortDate})`;
};

const safeJson = async (response) => {
  const raw = await response.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return { error: 'API gaf geen JSON terug. Controleer of de backend draait.' };
  }
};


const getScoreNameKey = (language, dateKey) => `wordlee-score-name:${language}:${dateKey}`;
const getScoreSubmittedKey = (language, dateKey) => `wordlee-score-submitted:${language}:${dateKey}`;


const detectBrowserTheme = () => {
  return 'dark';
};

const formatGameDuration = (durationMs, language) => {
  if (!Number.isInteger(durationMs) || durationMs < 0) return copy[language].durationNA;
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

function GameTimer({ game, language }) {
  const { startedAt, status, durationMs } = game;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (status !== 'playing' || !Number.isInteger(startedAt)) return undefined;
    setNow(Date.now());
    const timerId = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timerId);
  }, [status, startedAt]);
  const elapsed = status === 'playing' && Number.isInteger(startedAt) ? Math.max(0, now - startedAt) : 0;
  return <p className="daily-timer">{copy[language].durationLabel}: {formatGameDuration(Number.isInteger(durationMs) ? durationMs : elapsed, language)}</p>;
}

function WordBoard({ language, dateKey, game, setGame, revealedAnswer }) {
  const [currentGuess, setCurrentGuess] = useState('');
  const [pendingGuess, setPendingGuess] = useState('');
  const [shakeRow, setShakeRow] = useState(-1);
  const [invalidRow, setInvalidRow] = useState(-1);
  const [popRow, setPopRow] = useState(-1);
  const [error, setError] = useState('');
  const [isCheckingGuess, setIsCheckingGuess] = useState(false);
  const guessRequestVersionRef = useRef(0);
  const checking = useRef(false);
  const draft = useRef('');
  const lookup = useRef(null);
  const attempt = game.guesses.length + 1;

  useEffect(() => () => {
    guessRequestVersionRef.current += 1;
    lookup.current?.controller.abort();
  }, []);

  // A read can overlap the pause before Enter. Only submitGuess changes the
  // board or clock. Don't request the final attempt's solution in advance.
  const check = (word) => {
    const key = new URLSearchParams({ language, date: dateKey, guess: word, attempt }).toString();
    if (lookup.current?.key === key) return lookup.current.promise;
    lookup.current?.controller.abort();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const promise = fetch('/api/wordlee/guess?' + key, { signal: controller.signal, priority: 'high' })
      .then(async response => {
        const data = await safeJson(response);
        if (!response.ok || typeof data?.valid !== 'boolean') throw new Error(copy[language].wordValidationError);
        return data;
      })
      .finally(() => clearTimeout(timer));
    lookup.current = { key, promise, controller };
    promise.catch(() => {
      if (lookup.current?.promise === promise) lookup.current = null;
    });
    return promise;
  };

  const usedKeys = useMemo(() => {
    const score = {};
    game.guesses.forEach((guess, rowIndex) => {
      const row = game.evaluations[rowIndex];
      guess.split('').forEach((char, i) => {
        const next = row[i];
        const current = score[char];
        if (current === 'correct') return;
        if (current === 'present' && next === 'absent') return;
        score[char] = next;
      });
    });
    return score;
  }, [game]);

  const submitGuess = async () => {
    if (game.status !== 'playing' || checking.current) return;

    const normalizedGuess = draft.current;

    if (normalizedGuess.length !== WORD_RULES.WORD_LENGTH) {
      setError(copy[language].invalid);
      setShakeRow(game.guesses.length);
      setTimeout(() => setShakeRow(-1), 380);
      return;
    }

    checking.current = true;
    setIsCheckingGuess(true);
    setPendingGuess(normalizedGuess);
    draft.current = '';
    setCurrentGuess('');

    const requestVersion = guessRequestVersionRef.current + 1;
    guessRequestVersionRef.current = requestVersion;
    const requestLanguage = language;
    const requestGame = game;

    try {
      const data = await check(normalizedGuess);
      if (guessRequestVersionRef.current !== requestVersion) return;

      if (!data?.valid) {
        setPendingGuess('');
        draft.current = normalizedGuess;
        setCurrentGuess(normalizedGuess);
        setError(copy[requestLanguage].invalidWord);
        setShakeRow(requestGame.guesses.length);
        setInvalidRow(requestGame.guesses.length);
        setTimeout(() => {
          if (guessRequestVersionRef.current === requestVersion) {
            setShakeRow(-1);
            setInvalidRow(-1);
          }
        }, 210);
        return;
      }

      const nextEvaluation = Array.isArray(data.evaluation) ? data.evaluation : [];
      if (nextEvaluation.length !== WORD_RULES.WORD_LENGTH) throw new Error(copy[requestLanguage].wordValidationError);
      const nextGuesses = [...requestGame.guesses, normalizedGuess];
      const nextEvaluations = [...requestGame.evaluations, nextEvaluation];

      let status = 'playing';
      if (data.solved) status = 'won';
      if (nextGuesses.length >= WORD_RULES.MAX_GUESSES && !data.solved) status = 'lost';

      const startedAt = Number.isInteger(requestGame.startedAt) ? requestGame.startedAt : Date.now();
      const durationMs = status === 'playing' ? null : Math.max(0, Date.now() - startedAt);
      const answer = status === 'playing' ? null : normalizeWord(data.answer);

      setInvalidRow(-1);
      setPendingGuess('');
      setGame({ guesses: nextGuesses, evaluations: nextEvaluations, status, startedAt, durationMs, answer });
      setPopRow(nextGuesses.length - 1);
      setTimeout(() => {
        if (guessRequestVersionRef.current === requestVersion) {
          setPopRow(-1);
        }
      }, 155);
      setError('');
    } catch (err) {
      if (guessRequestVersionRef.current !== requestVersion) return;
      setPendingGuess('');
      draft.current = normalizedGuess;
      setCurrentGuess(normalizedGuess);
      setError(copy[requestLanguage].wordValidationError);
      setShakeRow(requestGame.guesses.length);
      setTimeout(() => {
        if (guessRequestVersionRef.current === requestVersion) {
          setShakeRow(-1);
        }
      }, 210);
    } finally {
      if (guessRequestVersionRef.current === requestVersion) {
        checking.current = false;
        setIsCheckingGuess(false);
      }
    }
  };

  const onVirtualKey = (key) => {
    if (game.status !== 'playing' || checking.current) return;
    if (key === 'enter') return submitGuess();
    if (key !== 'backspace' && draft.current.length === WORD_RULES.WORD_LENGTH) return;
    const next = key === 'backspace' ? draft.current.slice(0, -1) : draft.current + key;
    draft.current = next;
    setError('');
    setInvalidRow(-1);
    setShakeRow(-1);
    setCurrentGuess(next);
    if (next.length === WORD_RULES.WORD_LENGTH && attempt < WORD_RULES.MAX_GUESSES) check(next);
  };

  useEffect(() => {
    const onKeyDown = event => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.isContentEditable || event.target.closest?.('input,textarea,select')) return;
      if (event.key === 'Enter' || event.key === 'Backspace') {
        if (event.key === 'Enter' && event.target.closest?.('a,button:not(.key)')) return;
        event.preventDefault();
        if (!event.repeat || event.key === 'Backspace') onVirtualKey(event.key.toLowerCase());
      } else if (LETTER_INPUT_REGEX.test(event.key)) {
        const letter = normalizeGuessChar(event.key);
        if (/^[a-z]$/.test(letter)) onVirtualKey(letter);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <>
      <section className="daily-grid" aria-label="Word grid">
        {Array.from({ length: WORD_RULES.MAX_GUESSES }).map((_, rowIndex) => {
          const savedGuess = game.guesses[rowIndex] || '';
          const liveGuess = rowIndex === game.guesses.length ? (pendingGuess || currentGuess) : '';
          const letters = (savedGuess || liveGuess).padEnd(WORD_RULES.WORD_LENGTH).split('');

          return (
            <div
              className={`daily-row ${rowIndex === shakeRow ? 'shake' : ''} ${rowIndex === popRow ? 'pop' : ''} ${rowIndex === invalidRow ? 'invalid' : ''} ${rowIndex === game.guesses.length && isCheckingGuess ? 'pending' : ''}`}
              key={`row-${rowIndex}`}
            >
              {letters.map((char, colIndex) => {
                const state = game.evaluations[rowIndex]?.[colIndex] || 'empty';
                return (
                  <div className={`tile ${state}`} key={`tile-${rowIndex}-${colIndex}`}>
                    {char.trim()}
                  </div>
                );
              })}
            </div>
          );
        })}
      </section>

      <p className="daily-tip">{copy[language].placeholder}</p>

      {error && <p className="daily-error">{error}</p>}
      {game.status === 'won' && <p className="daily-status win">{copy[language].won}</p>}
      {game.status === 'lost' && (
        <p className="daily-status lose">
          {copy[language].lost} {revealedAnswer && <><span>{copy[language].answer}:</span> <strong>{revealedAnswer.toUpperCase()}</strong></>}
        </p>
      )}
      {game.status !== 'playing' && <p className="daily-done">{copy[language].alreadyDone}</p>}

      <section className="keyboard" aria-label="Virtual keyboard">
        {KEY_ROWS.map((row) => (
          <div className="key-row" key={row}>
            {row.split('').map((letter) => (
              <button
                key={letter}
                type="button"
                className={`key ${usedKeys[letter] || ''}`}
                onClick={() => onVirtualKey(letter)}
              >
                {letter}
              </button>
            ))}
          </div>
        ))}
        <div className="key-row">
          <button type="button" className="key key-wide" onClick={() => onVirtualKey('enter')}>
            {copy[language].enter}
          </button>
          <button type="button" className="key key-wide" onClick={() => onVirtualKey('backspace')}>
            {copy[language].del}
          </button>
        </div>
      </section>
    </>
  );
}

function DailyWordPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const language = getLocaleFromPathname(location.pathname);
  const canonicalPath = localizePath('/word-lee', language);
  const alternatePaths = getAlternateLocalePaths(canonicalPath);
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('portfolio-theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return detectBrowserTheme();
  });
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState([{ role: 'assistant', content: copy.en.askGreeting }]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');

  const [leaderboard, setLeaderboard] = useState([]);
  const [monthlyWorldRecord, setMonthlyWorldRecord] = useState(null);
  const [weeklyTopDays, setWeeklyTopDays] = useState([]);
  const [expandedScoreKey, setExpandedScoreKey] = useState('');
  const [replayTarget, setReplayTarget] = useState(null);
  const [replayNoticeIndex, setReplayNoticeIndex] = useState(-1);
  const [scoreName, setScoreName] = useState('');
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');
  const [scoreSubmitted, setScoreSubmitted] = useState(false);
  const [showJoinPopup, setShowJoinPopup] = useState(false);
  const [myScores, setMyScores] = useState([]);
  const [myScoresLoading, setMyScoresLoading] = useState(false);
  const [myScoresQuery, setMyScoresQuery] = useState('');
  const [playerOptions, setPlayerOptions] = useState([]);
  const [playersNeeded, setPlayersNeeded] = useState(false);
  const [showPlayerDropdown, setShowPlayerDropdown] = useState(false);
  const [nameChoice, setNameChoice] = useState('');
  const [gameLanguage, setGameLanguage] = useState(language);
  const [debouncedMyScoresQuery, setDebouncedMyScoresQuery] = useState('');

  const dateKey = useMemo(() => getTodayKey(), []);
  const scoreSpotlightRef = useRef(null);

  useEffect(() => {
    const timerId = window.setTimeout(() => {
      setDebouncedMyScoresQuery(myScoresQuery.trim());
    }, 220);

    return () => window.clearTimeout(timerId);
  }, [myScoresQuery]);

  useEffect(() => {
    if (replayNoticeIndex < 0) return undefined;

    const timerId = window.setTimeout(() => {
      setReplayNoticeIndex(-1);
    }, REPLAY_NOTICE_DURATION_MS);

    return () => window.clearTimeout(timerId);
  }, [replayNoticeIndex]);

  const dailySeoJsonLd = useMemo(() => {
    const canonical = `${siteSeo.siteUrl}${canonicalPath}`;
    return {
      '@context': 'https://schema.org',
      '@graph': [
        createWebsiteSchema({ language: ['en', 'nl'] }),
        createWebPageSchema({
          name: language === 'nl' ? 'Word-Lee | Dagelijkse woordgame' : 'Word-Lee | Daily word game',
          url: canonical,
          description: language === 'nl'
            ? 'Word-Lee is een dagelijkse woordgame met 5 letters, leaderboard, local-first opslag en een AI assistent voor vragen over deze portfolio.'
            : 'Word-Lee is a daily 5-letter word game with a leaderboard, local-first storage, and an AI assistant for questions about this portfolio.',
          language: language === 'nl' ? 'nl-NL' : 'en-US'
        }),
        createBreadcrumbSchema([
          { name: 'Home', item: siteSeo.siteUrl },
          { name: 'Word-Lee', item: canonical }
        ]),
        {
          '@type': 'SoftwareApplication',
          name: 'Word-Lee',
          applicationCategory: 'GameApplication',
          operatingSystem: 'Web',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
          url: canonical,
          inLanguage: language === 'nl' ? 'nl-NL' : 'en-US'
        }
      ]
    };
  }, [canonicalPath, language]);
  const [game, setGame] = useState(() => getInitialState(language, dateKey));
  // Profiles are needed for score lookup and the submission dialog, not
  // for rendering or validating the first guesses.
  const loadNames = playersNeeded || showPlayerDropdown || showJoinPopup || game.status !== 'playing';
  useEffect(() => {
    if (loadNames) return undefined;
    if (!window.IntersectionObserver || !scoreSpotlightRef.current) {
      setPlayersNeeded(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setPlayersNeeded(true);
    }, { rootMargin: '200px' });
    observer.observe(scoreSpotlightRef.current);
    return () => observer.disconnect();
  }, [loadNames]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    localStorage.setItem('portfolio-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('lang', language);
    setChatMessages((prev) => {
      if (prev.length === 1 && prev[0].role === 'assistant') {
        return [{ role: 'assistant', content: copy[language].askGreeting }];
      }
      return prev;
    });
  }, [language]);

  useEffect(() => {
    setGameLanguage(language);
    setGame(getInitialState(language, dateKey));
    localStorage.setItem('portfolio-language', language);

    const rememberedName = localStorage.getItem(getScoreNameKey(language, dateKey)) || '';
    setScoreName(rememberedName);
    setNameChoice('');
    setMyScoresQuery(rememberedName);
    setScoreSubmitted(localStorage.getItem(getScoreSubmittedKey(language, dateKey)) === '1');
  }, [language, dateKey]);

  useEffect(() => {
    if (gameLanguage !== language) return;
    localStorage.setItem(buildStorageKey(language, dateKey), JSON.stringify(game));
  }, [game, gameLanguage, language, dateKey]);

  useEffect(() => {
    if ((game.status === 'won' || game.status === 'lost') && !scoreSubmitted) {
      setShowJoinPopup(true);
    }
  }, [game.status, scoreSubmitted]);

  useEffect(() => {
    let cancelled = false;
    const loadLeaderboard = async () => {
      setLeaderboardLoading(true);
      setLeaderboardError('');
      try {
        const todayResponse = await fetch(`/api/wordlee/leaderboard?date=${dateKey}&language=${language}&overview=1`);
        const todayData = await safeJson(todayResponse);
        if (cancelled) return;
        if (!todayResponse.ok) throw new Error(todayData?.error || copy[language].leaderboardError);
        setLeaderboard(
          (Array.isArray(todayData.entries) ? todayData.entries : (Array.isArray(todayData.top3) ? todayData.top3 : [])).sort(compareLeaderboardEntries)
        );
        setMonthlyWorldRecord(todayData.monthlyWorldRecord || null);
        setWeeklyTopDays(
          (Array.isArray(todayData.weeklyTopDays) ? todayData.weeklyTopDays : [])
            .map((day) => ({
              ...day,
              label: formatWeekdayLabel(day.dateKey, language),
              entries: (Array.isArray(day.entries) ? day.entries : []).sort(compareLeaderboardEntries)
            }))
        );
      } catch (err) {
        if (cancelled) return;
        setLeaderboardError(err.message || copy[language].leaderboardError);
        setWeeklyTopDays([]);
      } finally {
        if (cancelled) return;
        setLeaderboardLoading(false);
      }
    };

    loadLeaderboard();
    return () => {
      cancelled = true;
    };
  }, [language, dateKey]);


  useEffect(() => {
    let cancelled = false;
    if (!loadNames) return undefined;
    const loadPlayers = async () => {
      try {
        const response = await fetch(`/api/wordlee/players?language=${language}`);
        const data = await safeJson(response);
        if (cancelled) return;
        if (!response.ok) throw new Error(data?.error || copy[language].leaderboardError);
        setPlayerOptions(Array.isArray(data.players) ? data.players : []);
      } catch {
        if (cancelled) return;
        setPlayerOptions([]);
      }
    };

    loadPlayers();
    setPlayersNeeded(true);
    return () => {
      cancelled = true;
    };
  }, [language, loadNames]);

  useEffect(() => {
    let cancelled = false;
    const loadMyScores = async () => {
      const name = debouncedMyScoresQuery;
      if (name.length < 2) {
        setMyScores([]);
        setMyScoresLoading(false);
        return;
      }

      setMyScoresLoading(true);
      try {
        const response = await fetch(`/api/wordlee/history?name=${encodeURIComponent(name)}&language=${language}`);
        const data = await safeJson(response);
        if (cancelled) return;
        if (!response.ok) throw new Error(data?.error || copy[language].leaderboardError);
        const records = Array.isArray(data.records) ? data.records : [];
        setMyScores(records);
        if (replayTarget && replayTarget.name.toLowerCase() === name.toLowerCase()) {
          const record = records.find((item) => item.dateKey === replayTarget.dateKey);
          if (record?.answer) {
            setExpandedScoreKey(getScoreRecordKey(record));
          }
          setReplayTarget(null);
        }
      } catch {
        if (cancelled) return;
        setMyScores([]);
      } finally {
        if (cancelled) return;
        setMyScoresLoading(false);
      }
    };

    loadMyScores();
    return () => {
      cancelled = true;
    };
  }, [language, debouncedMyScoresQuery, replayTarget]);


  const dailyTopper = leaderboard.length > 0 ? leaderboard[0] : null;
  const revealedAnswer = useMemo(() => {
    if (game.status === 'playing') return '';
    return normalizeWord(game.answer || (game.status === 'won' ? game.guesses.at(-1) : ''));
  }, [game.answer, game.guesses, game.status]);

  const getWeeklyDayWord = (day) => {
    if (game.status === 'playing') {
      return { value: getDecoyWord(day.dateKey, language, day.word), isMasked: true };
    }

    const word = day.dateKey === dateKey ? revealedAnswer : normalizeWord(day.word);
    return word
      ? { value: word.toUpperCase(), isMasked: false }
      : { value: getDecoyWord(day.dateKey, language), isMasked: true };
  };

  const candidates = useMemo(() => {
    const names = new Set(playerOptions.map(name => String(name || '').trim()).filter(Boolean));
    return Array.from(names, name => ({ name, key: normalizeComparableName(name) }));
  }, [playerOptions]);
  const nameResolution = useMemo(() => {
    const typedName = scoreName.trim();
    const typedComparable = normalizeComparableName(typedName);
    if (typedName.length < 2 || !typedComparable) return null;

    if (!candidates.length) return null;

    const exactExisting = candidates.find(candidate => candidate.key === typedComparable)?.name;
    if (exactExisting && exactExisting !== typedName) {
      return { kind: 'exact', suggestedName: exactExisting };
    }

    if (exactExisting) return null;

    let best = null;
    for (const { name: candidate, key: candidateComparable } of candidates) {
      if (!candidateComparable) continue;
      if (best && Math.abs(typedComparable.length - candidateComparable.length) > best.distance) continue;
      const distance = levenshteinDistance(typedComparable, candidateComparable);
      const ratio = distance / Math.max(typedComparable.length, candidateComparable.length);
      if (!best || distance < best.distance || (distance === best.distance && ratio < best.ratio)) {
        best = { candidate, distance, ratio, candidateComparable };
      }
    }

    if (!best) return null;
    if (Math.min(typedComparable.length, best.candidateComparable.length) < 4) return null;
    if (best.distance <= 2 || best.ratio <= 0.24) {
      return { kind: 'suggestion', suggestedName: best.candidate };
    }

    return null;
  }, [candidates, scoreName]);

  const formatDuration = value => formatGameDuration(value, language);

  const submitScore = async (event) => {
    event.preventDefault();
    if ((game.status !== 'won' && game.status !== 'lost') || scoreSubmitted) return;

    const typedName = scoreName.trim();
    if (nameResolution && !nameChoice) {
      setLeaderboardError(copy[language].leaderboardNameRequired);
      return;
    }

    const safeName = nameResolution && nameChoice === 'use-existing'
      ? nameResolution.suggestedName
      : typedName;

    if (safeName.length < 2) {
      setLeaderboardError(copy[language].leaderboardError);
      return;
    }

    setLeaderboardLoading(true);
    setLeaderboardError('');

    try {
      const response = await fetch('/api/wordlee/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: safeName,
          dateKey,
          language,
          attempts: game.guesses.length,
          durationMs: Number.isInteger(game.durationMs) ? game.durationMs : null,
          guesses: game.guesses
        })
      });

      const data = await safeJson(response);
      if (!response.ok) throw new Error(data?.error || copy[language].leaderboardError);

      setLeaderboard(
        (Array.isArray(data.entries) ? data.entries : (Array.isArray(data.top3) ? data.top3 : [])).sort(compareLeaderboardEntries)
      );
      setScoreSubmitted(true);
      setShowJoinPopup(false);
      localStorage.setItem(getScoreSubmittedKey(language, dateKey), '1');
      localStorage.setItem(getScoreNameKey(language, dateKey), safeName);
      setNameChoice('');
    } catch (err) {
      setLeaderboardError(err.message || copy[language].leaderboardError);
    } finally {
      setLeaderboardLoading(false);
    }
  };

  const applyExistingName = () => {
    if (!nameResolution) return;
    setScoreName(nameResolution.suggestedName);
    setNameChoice('use-existing');
    setLeaderboardError('');
  };

  const chooseCreateNewName = () => {
    setNameChoice('create-new');
    setLeaderboardError('');
  };

  const recordDate = useMemo(() => new Intl.DateTimeFormat(language === 'nl' ? 'nl-NL' : 'en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }), [language]);
  const formatDateTime = (record) => {
    const base = record?.submittedAt ? new Date(record.submittedAt) : new Date(record.dateKey + 'T00:00:00');
    return Number.isNaN(base.getTime()) ? 'Invalid Date' : recordDate.format(base);
  };

  const openPlayerReplay = (name, record, scrollToSpotlight = false) => {
    if (record?.dateKey === dateKey && game.status === 'playing') {
      setReplayNoticeIndex((currentIndex) => (
        (currentIndex + 1) % copy[language].todayReplayLocked.length
      ));
      return;
    }

    setReplayNoticeIndex(-1);
    setMyScoresQuery(name);
    setShowPlayerDropdown(false);
    if (scrollToSpotlight) {
      window.requestAnimationFrame(() => {
        scoreSpotlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if (record?.answer) {
      const recordKey = getScoreRecordKey(record);
      setExpandedScoreKey((currentKey) => (currentKey === recordKey ? '' : recordKey));
      return;
    }
    if (record?.dateKey && record.dateKey < dateKey) {
      setExpandedScoreKey('');
      setReplayTarget({ name, dateKey: record.dateKey });
    }
  };

  const getResultStatus = (record) => {
    if (record?.result === 'failed') return 'failed';
    if (record?.result === 'won') return 'won';
    return Number(record?.attempts) >= WORD_RULES.MAX_GUESSES ? 'failed' : 'won';
  };
  const shouldShowResultBadge = (record) => getResultStatus(record) === 'failed';
  const formatResultLabel = (record) => (getResultStatus(record) === 'failed' ? copy[language].resultFailed : '');

  const submitChat = async (event) => {
    event.preventDefault();
    if (!chatInput.trim() || chatLoading) return;

    const userMessage = { role: 'user', content: chatInput.trim() };
    const nextMessages = [...chatMessages, userMessage];

    setChatMessages(nextMessages);
    setChatInput('');
    setChatLoading(true);
    setChatError('');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.slice(-12),
          context: buildAiContext({ page: 'word-lee', language })
        })
      });

      const data = await safeJson(response);
      if (!response.ok) throw new Error(data?.error || copy[language].askError);

      setChatMessages((prev) => [...prev, { role: 'assistant', content: data.answer }]);
    } catch (err) {
      setChatError(err.message || copy[language].askError);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <main className="daily-page ui-page">
      <Seo
        title={language === 'nl' ? 'Word-Lee | Dagelijkse woordgame' : 'Word-Lee | Daily word game'}
        description={language === 'nl'
          ? 'Speel Word-Lee, een dagelijkse 5-letter woordgame met leaderboard, local-first opslag en een AI assistent voor vragen over Jaymian-Lee en zijn portfolio.'
          : 'Play Word-Lee, a daily 5-letter word game with a leaderboard, local-first storage, and an AI assistant for questions about Jaymian-Lee and the portfolio.'}
        canonicalPath={canonicalPath}
        language={language}
        alternatePaths={alternatePaths}
        defaultLocalePath={alternatePaths.en}
        image={siteSeo.socialImage}
        imageAlt={siteSeo.socialImageAlt}
        jsonLd={dailySeoJsonLd}
      />

      <div className="daily-wrap ui-container">
        <header className="daily-header">
          <LabBackLink to={localizePath('/lab', language)}>{copy[language].back}</LabBackLink>
        </header>

        <section className="daily-hero">
          <h1>{copy[language].title}</h1>
          <p>{copy[language].subtitle}</p>
          <p className="daily-help">{copy[language].howTo}</p>
          <p className="daily-help strong-rule">{copy[language].oneRoundRule}</p>
          <div className="daily-meta-row">
            <p className="daily-meta">{dateKey} · {copy[language].next}</p>
            <GameTimer game={game} language={language} />
          </div>
        </section>




        {gameLanguage === language && <WordBoard key={language} {...{ language, dateKey, game, setGame, revealedAnswer }} />}

      <div className="leaderboard-spotlight">
        <section className="leaderboard" aria-label={copy[language].leaderboardTitle}>
          <h2>{copy[language].leaderboardTitle}</h2>
          <p className="leaderboard-subtitle">{copy[language].leaderboardSubtitle}</p>
          <div className="record-block" aria-label={copy[language].yesterdayWinnerTitle}>
            <div className="record-heading">
              <div>
                <p className="record-eyebrow">{copy[language].yesterdayWinnerTitle}</p>
                <h3>{language === 'nl' ? 'Beste ronde deze maand' : 'Best round this month'}</h3>
              </div>
              <span className="record-badge">{copy[language].worldRecord}</span>
            </div>
            {monthlyWorldRecord ? (
              <div className="yesterday-winner-card">
                <span className="winner-crown" aria-hidden="true"><AnimatedIcon name="trophy" size={17} /></span>
                <button
                  type="button"
                  className="player-replay-link yesterday-winner-name"
                  onClick={() => openPlayerReplay(monthlyWorldRecord.name, { dateKey: monthlyWorldRecord.dateKey }, true)}
                >
                  {monthlyWorldRecord.name}
                </button>
                {shouldShowResultBadge(monthlyWorldRecord) && (
                  <span className="score-badge failed">{formatResultLabel(monthlyWorldRecord)}</span>
                )}
                <span className="yesterday-winner-score">{monthlyWorldRecord.attempts} {copy[language].leaderboardAttempts} · {copy[language].durationLabel}: {formatDuration(monthlyWorldRecord.durationMs)} <strong>({copy[language].worldRecord})</strong></span>
              </div>
            ) : (
              <p className="daily-tip">{copy[language].yesterdayWinnerEmpty}</p>
            )}
          </div>

          <div className="record-block" aria-label={copy[language].dailyTopperTitle}>
            <div className="record-heading">
              <div>
                <p className="record-eyebrow">{copy[language].dailyTopperTitle}</p>
                <h3>{language === 'nl' ? 'Beste ronde van vandaag' : 'Best round today'}</h3>
              </div>
              <span className="record-period">{language === 'nl' ? 'Vandaag' : 'Today'}</span>
            </div>
            {dailyTopper ? (
              <div className="yesterday-winner-card">
                <span className="winner-crown" aria-hidden="true"><AnimatedIcon name="trophy" size={17} /></span>
                <button
                  type="button"
                  className="player-replay-link yesterday-winner-name"
                  onClick={() => openPlayerReplay(dailyTopper.name, { dateKey }, true)}
                >
                  {dailyTopper.name}
                </button>
                {shouldShowResultBadge(dailyTopper) && (
                  <span className="score-badge failed">{formatResultLabel(dailyTopper)}</span>
                )}
                <span className="yesterday-winner-score">{dailyTopper.attempts} {copy[language].leaderboardAttempts} · {copy[language].durationLabel}: {formatDuration(dailyTopper.durationMs)}</span>
              </div>
            ) : (
              <p className="daily-tip">{copy[language].leaderboardEmpty}</p>
            )}
          </div>


          <div className="record-block weekly-topppers" aria-label={copy[language].weeklyTopppersTitle}>
            <div className="record-heading">
              <div>
                <p className="record-eyebrow">{copy[language].weeklyTopppersTitle}</p>
                <h3>{copy[language].weeklyTopppersSubtitle}</h3>
              </div>
            </div>
            {weeklyTopDays.length === 0 ? (
              <p className="daily-tip">{copy[language].weeklyEmpty}</p>
            ) : (
              <div className="weekly-topppers-grid">
                {weeklyTopDays.map((day) => {
                  const weeklyWord = getWeeklyDayWord(day);
                  return (
                  <article key={day.dateKey} className="weekly-day-card">
                    <div className="weekly-day-heading">
                      <h4 className="weekly-day-title">{day.label}</h4>
                      <span
                        className={`weekly-day-word ${weeklyWord.isMasked ? 'is-masked' : ''}`}
                        aria-label={weeklyWord.isMasked ? copy[language].answer : undefined}
                        title={weeklyWord.isMasked ? copy[language].answer : undefined}
                      >
                        {weeklyWord.value}
                      </span>
                    </div>
                    <ol className="weekly-day-list">
                      {day.entries.map((entry, index) => (
                        <li key={`${day.dateKey}-${entry.name}-${entry.submittedAt || index}`}>
                          <span className={`weekly-rank${index < 3 ? ` weekly-rank--${['gold', 'silver', 'bronze'][index]}` : ''}`}>#{index + 1}</span>
                          <button
                            type="button"
                            className="player-replay-link weekly-name"
                            onClick={() => openPlayerReplay(entry.name, { dateKey: day.dateKey }, true)}
                          >
                            {entry.name}
                          </button>
                          {shouldShowResultBadge(entry) && (
                            <span className="score-badge failed">{formatResultLabel(entry)}</span>
                          )}
                          <span className="weekly-score">{entry.attempts} {copy[language].leaderboardAttempts} · {copy[language].durationLabel}: {formatDuration(entry.durationMs)}</span>
                        </li>
                      ))}
                    </ol>
                  </article>
                  );
                })}
              </div>
            )}
          </div>

          {leaderboardLoading && <p className="leaderboard-status-note">{copy[language].leaderboardLoading}</p>}


          {(game.status === 'won' || game.status === 'lost') && !scoreSubmitted && (
            <div className="leaderboard-join-wrap">
              <button type="button" className="leaderboard-join-btn" onClick={() => setShowJoinPopup(true)}>
                {copy[language].joinBoardCta}
              </button>
            </div>
          )}

          {(game.status !== 'won' || scoreSubmitted) && (
            <p className="leaderboard-status-note">
              {game.status === 'lost'
                ? (scoreSubmitted ? copy[language].leaderboardFailedSubmitted : copy[language].leaderboardFailedHint)
                : (game.status !== 'won' ? copy[language].leaderboardLocked : copy[language].leaderboardSaved)}
            </p>
          )}



          <div className="my-scores" ref={scoreSpotlightRef} aria-label={copy[language].myScoresTitle}>
            <h3>{copy[language].myScoresTitle}</h3>
            <div className="my-scores-search-wrap">
              <input
                type="text"
                value={myScoresQuery}
                onChange={(e) => {
                  setMyScoresQuery(e.target.value.slice(0, 24));
                  setExpandedScoreKey('');
                  setShowPlayerDropdown(true);
                }}
                onFocus={() => setShowPlayerDropdown(true)}
                placeholder={copy[language].myScoresSearchPlaceholder}
                className="my-scores-search"
              />
              <button
                type="button"
                className="my-scores-dropdown-btn"
                aria-label="Toggle player list"
                onClick={() => setShowPlayerDropdown((prev) => !prev)}
              >
                ▾
              </button>
              {showPlayerDropdown && playerOptions.length > 0 && (
                <div className="my-scores-dropdown">
                  {playerOptions.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className="my-scores-dropdown-item"
                      onClick={() => {
                        setMyScoresQuery(name);
                        setExpandedScoreKey('');
                        setShowPlayerDropdown(false);
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {myScoresLoading && <p className="daily-tip">Loading...</p>}
            {!myScoresLoading && myScores.length === 0 && (
              <p className="daily-tip">{copy[language].myScoresEmpty}</p>
            )}
            {myScores.length > 0 && (
              <ul className="my-scores-list">
                {myScores.map((record) => {
                  const recordKey = getScoreRecordKey(record);
                  const hasReplay = Boolean(record.guesses?.length && record.evaluations?.length);
                  const canExpand = Boolean(record.answer);
                  const isExpanded = canExpand && expandedScoreKey === recordKey;

                  return (
                  <li key={recordKey} className={isExpanded ? 'is-expanded' : ''}>
                    <button
                      type="button"
                      className={`my-scores-row ${canExpand ? 'is-available' : ''}`}
                      onClick={() => openPlayerReplay(myScoresQuery.trim(), record)}
                      aria-label={`${copy[language].replayOpen}: ${formatDateTime(record)}`}
                      aria-expanded={canExpand ? isExpanded : undefined}
                      aria-controls={canExpand ? `score-replay-${recordKey}` : undefined}
                    >
                    <span className="my-scores-date">{formatDateTime(record)}</span>
                    {shouldShowResultBadge(record) && (
                      <span className="score-badge failed">{formatResultLabel(record)}</span>
                    )}
                    <span className="my-scores-attempts">
                      {record.attempts} {copy[language].leaderboardAttempts} · {copy[language].durationLabel}: {formatDuration(record.durationMs)}
                    </span>
                    {record.isPR && <span className="my-scores-pr"><AnimatedIcon name="trophy" size={15} />{copy[language].myScoresPR}</span>}
                    </button>
                    {isExpanded && (
                      <section className="score-replay" id={`score-replay-${recordKey}`} aria-label={`${copy[language].replayTitle} ${formatDateTime(record)}`}>
                        <p className="score-replay-word">{copy[language].replayWord}: <strong>{record.answer?.toUpperCase()}</strong></p>
                        {hasReplay ? (
                          <div className="wordlee-replay-board score-replay-board">
                            {record.guesses.map((guess, rowIndex) => (
                              <div className="wordlee-replay-row" key={`${guess}-${rowIndex}`}>
                                {guess.split('').map((letter, letterIndex) => (
                                  <span
                                    key={`${letter}-${letterIndex}`}
                                    className={`wordlee-replay-tile ${record.evaluations[rowIndex]?.[letterIndex] || 'absent'}`}
                                  >
                                    {letter.toUpperCase()}
                                  </span>
                                ))}
                              </div>
                            ))}
                          </div>
                        ) : <p className="score-replay-unavailable">{copy[language].replayUnavailable}</p>}
                      </section>
                    )}
                  </li>
                  );
                })}
              </ul>
            )}
          </div>

                    {leaderboardError && <p className="daily-error">{leaderboardError}</p>}
        </section>
      </div>
        
      </div>


      {showJoinPopup && game.status !== 'playing' && !scoreSubmitted && (
        <div className="join-popup" role="dialog" aria-modal="true" aria-label={game.status === 'lost' ? copy[language].joinBoardLostTitle : copy[language].joinBoardTitle}>
          <div className="join-popup-inner">
            <button type="button" className="join-popup-close" onClick={() => setShowJoinPopup(false)} aria-label="Close" disabled={leaderboardLoading}><AnimatedIcon name="x" size={17} /></button>
            <div className="join-popup-body">
              <p className="join-popup-kicker">Word-Lee</p>
              <h3>{game.status === 'lost' ? copy[language].joinBoardLostTitle : copy[language].joinBoardTitle}</h3>
              <p className="join-popup-lead">{game.status === 'lost' ? copy[language].joinBoardLostText : copy[language].joinBoardText}</p>
              <p className="join-popup-congrats">{game.status === 'lost' ? copy[language].joinBoardLostCongrats : copy[language].joinBoardCongrats}</p>
              <form className={`leaderboard-form ${leaderboardLoading ? 'is-loading' : ''}`} onSubmit={submitScore} aria-busy={leaderboardLoading}>
                <label htmlFor="leaderboard-name">{copy[language].leaderboardNameLabel}</label>
                <div className="leaderboard-form-row">
                  <input
                    id="leaderboard-name"
                    type="text"
                    value={scoreName}
                    disabled={leaderboardLoading}
                    onChange={(e) => {
                      setScoreName(e.target.value.slice(0, 24));
                      setNameChoice('');
                      setLeaderboardError('');
                    }}
                    placeholder={copy[language].leaderboardNamePlaceholder}
                  />
                  <button type="submit" disabled={leaderboardLoading}>
                    {leaderboardLoading ? copy[language].leaderboardSubmitLoading : copy[language].leaderboardSubmit}
                  </button>
                </div>
                {nameResolution && (
                  <div className="name-resolution-box" role="status" aria-live="polite">
                    {nameResolution.kind === 'exact' ? (
                      <p className="name-resolution-text">
                        {copy[language].leaderboardNameExists}: <strong>{nameResolution.suggestedName}</strong>
                      </p>
                    ) : (
                      <p className="name-resolution-text">
                        {copy[language].leaderboardNameSuggestion}: <strong>{nameResolution.suggestedName}</strong>?
                      </p>
                    )}
                    <p className="name-resolution-help">{copy[language].leaderboardNameDecision}</p>
                    <div className="name-resolution-actions">
                      <button type="button" className="name-choice-btn" onClick={applyExistingName} disabled={leaderboardLoading}>
                        {copy[language].leaderboardNameUseExisting}
                      </button>
                      <button type="button" className="name-choice-btn ghost" onClick={chooseCreateNewName} disabled={leaderboardLoading}>
                        {copy[language].leaderboardNameCreateNew}
                      </button>
                      <button type="button" className="name-choice-btn ghost" onClick={() => document.getElementById('leaderboard-name')?.focus()} disabled={leaderboardLoading}>
                        {copy[language].leaderboardNameEdit}
                      </button>
                    </div>
                    {nameChoice === 'create-new' && (
                      <p className="name-resolution-note">{copy[language].leaderboardNameCreatedNew}</p>
                    )}
                  </div>
                )}
                {leaderboardLoading && (
                  <div className="leaderboard-submit-skeleton" aria-hidden="true">
                    <span />
                    <span />
                  </div>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {replayNoticeIndex >= 0 && (
        <div className="replay-lock-toast" role="status" aria-live="polite">
          <div>
            <p className="replay-lock-toast-kicker">Word-Lee</p>
            <strong>{copy[language].todayReplayTitle}</strong>
            <p>{copy[language].todayReplayLocked[replayNoticeIndex]}</p>
          </div>
          <button
            type="button"
            className="replay-lock-toast-close"
            onClick={() => setReplayNoticeIndex(-1)}
            aria-label="Close"
          >
            <AnimatedIcon name="x" size={16} />
          </button>
        </div>
      )}

      <div className={`daily-ask-widget ${isChatOpen ? 'open' : ''}`}>
        <section className="daily-chat-panel" aria-label="Assistant panel" aria-hidden={!isChatOpen}>
          <header className="daily-chat-header">
            <div>
              <p className="daily-chat-title">{copy[language].askTitle}</p>
              <p className="daily-chat-subtitle">{copy[language].askSubtitle}</p>
            </div>
            <button type="button" className="daily-chat-close" onClick={() => setIsChatOpen(false)} aria-label="Close">
              <AnimatedIcon name="x" size={17} />
            </button>
          </header>

          <div className="daily-chat-box" role="log" aria-live="polite">
            {chatMessages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`daily-message ${message.role}`}>
                {message.content}
              </div>
            ))}
            {chatLoading && <div className="daily-message assistant">{copy[language].askThinking}</div>}
          </div>

          <form onSubmit={submitChat} className="daily-chat-form">
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={copy[language].askPlaceholder}
              autoComplete="off"
            />
            <button type="submit" disabled={chatLoading}>{copy[language].askSend}</button>
          </form>

          {chatError && <p className="daily-chat-error">{chatError}</p>}
        </section>
      </div>

      <FloatingUtilityBar
        className="daily-utility-dock"
        language={language}
        onToggleLanguage={() => navigate(getLanguageSwitchPath(location.pathname, language === 'en' ? 'nl' : 'en', location.search, location.hash))}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        askLabel={language === 'nl' ? 'Mail' : 'Email'}
        onAsk={() => { window.location.href = 'mailto:info@jaymian-lee.nl'; }}
        askAriaLabel={language === 'nl' ? 'Stuur een e-mail' : 'Send an email'}
      />
    </main>
  );
}

export default DailyWordPage;
