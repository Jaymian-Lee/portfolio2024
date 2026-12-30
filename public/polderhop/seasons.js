// The server supplies a Dutch civil day (YYYY-MM-DD). Calendar arithmetic uses
// UTC dates throughout, so neither the player's timezone nor DST shifts a feast.
const dutch = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam' });
export const localDay = (now = new Date()) => dutch.format(now);
export const seasons = {
  winter: {
    name: 'Winter',
    accent: '#a5eaff',
    shade: '#498cca',
    sky: ['#273d72', '#5769a3', '#998ec0', '#e09fb1', '#ffe7b5'],
    water: ['#ba9eb6', '#647da1', '#325575', '#142b4b'],
    trees: ['#213456', '#376083', '#7fa7c9', '#eafaff'],
    line: 'De daken zijn wit en de kachel brandt in de molen. Zie je de sneeuwvlokken in het licht?',
    greeting: 'Warme choco aan boord,',
    symbol: 'snow',
  },
  lente: {
    name: 'Lente',
    accent: '#ffaccc',
    shade: '#d95587',
    sky: ['#456bb2', '#5aabd0', '#94d5dc', '#ffcac0', '#fff3b9'],
    water: ['#f6b8a2', '#79b6ba', '#297679', '#163e5a'],
    trees: ['#593963', '#c65d8e', '#ff9cb0', '#ffe2d4'],
    line: 'De eerste tulpen staan langs de kant. De wind blaast de bloesem tot boven de molen.',
    greeting: 'Bloesem op je neus,',
    symbol: 'flower',
  },
  zomer: {
    name: 'Zomer',
    accent: '#ffda64',
    shade: '#ce6c28',
    sky: ['#284594', '#268dca', '#5acddc', '#ffd58a', '#fff3a0'],
    water: ['#febb6c', '#45afb8', '#146992', '#16395a'],
    trees: ['#154451', '#247267', '#56a453', '#bfda6a'],
    line: 'De lucht trilt boven de dijk. Een vlieger danst op de wind en de vuurvliegjes komen tevoorschijn.',
    greeting: 'IJskoude limonade,',
    symbol: 'sun',
  },
  herfst: {
    name: 'Herfst',
    accent: '#ffad62',
    shade: '#bb4c32',
    sky: ['#564172', '#9c5773', '#da7560', '#ffab5d', '#ffe499'],
    water: ['#d57c59', '#96616a', '#483952', '#201e3c'],
    trees: ['#552740', '#ac4030', '#e97229', '#ffc053'],
    line: 'De polder kleurt koperrood. Tussen het riet piepen paddenstoelen tevoorschijn.',
    greeting: 'Uitwaaien op het dek,',
    symbol: 'leaf',
  },
};
function easterSunday(y) {
  // Gregorian computus (Meeus/Jones/Butcher).
  const a = y % 19,
    b = Math.floor(y / 100),
    c = y % 100;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - Math.floor(b / 4) - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const shift = (ms, days) => iso(ms + days * 86400000);
export function calendar(year) {
  const easter = easterSunday(year);
  const king = Date.UTC(year, 3, 27);
  const list = [];
  function add(date, name, effect, line, duration = 1) {
    const day = typeof date === 'number' ? shift(easter, date) : year + '-' + date;
    list.push({ day, until: shift(Date.parse(day), duration - 1), name, effect, line });
  }
  add(
    '01-01',
    'Nieuwjaarsdag',
    'fireworks',
    'Gelukkig ' + year + '! Boven de dijk knalt het nieuwe vliegjaar in alle kleuren uit elkaar.',
  );
  add('02-14', 'Valentijnsdag', 'hearts', 'Koos stuurt je een hartje. Er zweven er nog meer boven het dorp!');
  add(
    -49,
    'Carnaval',
    'carnival',
    'De optocht is de lucht in gegaan. Zelfs de molen draagt vandaag een slinger!',
    3,
  );
  add(
    -2,
    'Goede Vrijdag',
    'dawn',
    'Het is stil langs de waterkant. De eerste zonnestralen vallen op de bloesem.',
  );
  add(
    0,
    'Pasen',
    'eggs',
    'Koos heeft gekleurde eieren tussen de tulpen verstopt. Speur langs de waterkant!',
    2,
  );
  add(
    new Date(king).getUTCDay() === 0 ? '04-26' : '04-27',
    'Koningsdag',
    'orange',
    'Oranje boven! De vlaggen hangen uit en Pim heeft zijn hele kraam in het oranje gestoken.',
  );
  add(
    '05-05',
    'Bevrijdingsdag',
    'freedom',
    'Rood, wit en blauw boven de dijk. Vandaag vieren we de vrijheid.',
  );
  add(
    39,
    'Hemelvaart',
    'kites',
    'De dauw hangt nog boven het land. De eerste vliegers zijn al los van de grond.',
  );
  add(
    49,
    'Pinksteren',
    'flowers',
    'De dijk staat in bloei. De wind neemt de bloemblaadjes mee op je vlucht.',
    2,
  );
  add(
    '06-21',
    'Midzomervlucht',
    'kites',
    'Een lange, lichte avond aan het water. Wie krijgt zijn vlieger het hoogst?',
  );
  add(
    '08-12',
    'Sterrenregen',
    'meteors',
    'De Perseïden trekken over de polder. Doe een wens bij elke vallende ster!',
    2,
  );
  add(
    '10-31',
    'Halloween',
    'spooky',
    'De pompoenen gloeien in het riet. Kijk uit voor de vleermuizen boven de molen!',
  );
  add(
    '11-11',
    'Sint-Maarten',
    'lanterns',
    'De lampionnen gaan aan. Pim heeft al drie liedjes gezongen en één mandarijn verdiend.',
  );
  add(
    '12-05',
    'Pakjesavond',
    'gifts',
    'Op de kade staan pakjes met gouden linten. Wie heeft er een wortel voor het paard?',
  );
  add('12-24', 'Kerstavond', 'christmas', 'De ster op de kerstboom gaat aan. In de huisjes brandt al licht.');
  add(
    '12-25',
    'Kerstmis',
    'christmas',
    'Fijne kerst! De dennen dragen lichtjes en de pakjes staan klaar aan het water.',
    2,
  );
  add(
    '12-27',
    'Winterlicht',
    'lanterns',
    'Tussen kerst en oudjaar laat Pim elke avond wenslichtjes opstijgen. Welke wens geef jij mee?',
    4,
  );
  add(
    '12-31',
    'Oudejaarsavond',
    'fireworks',
    'De oliebollen zijn op en de lucht staat in bloei. De laatste vlucht van ' + year + '!',
  );
  return list.sort((a, b) => a.day.localeCompare(b.day));
}
export function scenery(day) {
  const month = Number(day.slice(5, 7));
  const season = ['winter', 'lente', 'zomer', 'herfst'][Math.floor((month % 12) / 3)];
  const base = seasons[season];
  const events = calendar(Number(day.slice(0, 4))).filter((e) => day >= e.day && day <= e.until);
  const effects = events.map((e) => e.effect);
  const name = events.map((e) => e.name).join(' & ') || base.name;
  const night = effects.some((e) =>
    ['fireworks', 'spooky', 'meteors', 'lanterns', 'christmas', 'gifts'].includes(e),
  );
  const orange = effects.includes('orange');
  return {
    ...base,
    day,
    season,
    name,
    effects,
    night,
    line: events.map((e) => e.line).join(' ') || base.line,
    accent: orange ? '#ffae46' : night ? '#ffe095' : base.accent,
    shade: orange ? '#d94b22' : night ? '#db7654' : base.shade,
    sky: effects.includes('dawn')
      ? ['#40466c', '#976f92', '#fea282', '#ffd8a4', '#fff4d8']
      : effects.includes('meteors')
        ? ['#121831', '#131f40', '#202e64', '#434682', '#9f6b9b']
        : night
          ? ['#172044', '#24326b', '#384585', '#866eab', '#ffc495']
          : base.sky,
    water: night ? ['#916389', '#504980', '#263661', '#101c39'] : base.water,
    key: season + '-' + effects.join('-'),
  };
}
