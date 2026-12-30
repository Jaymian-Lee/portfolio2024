'use strict';
// A flight threshold is a gift, never a purchase. IDs also identify the pixel art.
const sets = {
  balloon: [
    ['tulip', 'Hollandse tulp', 0, 'De klassieker met oranje banen en een geborduurde tulp.'],
    ['melon', 'Watermeloen', 12, 'Een sappige meloen die bij een goed antwoord pitjes wegschiet.'],
    ['delft', 'Delfts blauw', 0, 'Een draaiende molen op glanzend porselein.', 3],
    ['bee', 'Zoemzoen', 32, 'Zoemende vleugels en een wolkje stuifmeel.'],
    ['arcade', 'Speelhal', 60, 'Neonstrepen en een hartje dat oplicht als je scoort.'],
    ['glass', 'Bellenblaas', 90, 'Kijk dwars door het glas en blaas iriserende belletjes.'],
    ['shroom', 'Vliegenzwam', 0, 'Een gestippelde hoed met dwarrelende sporen.', 12],
    ['aurora', 'Poollicht', 135, 'Groene en lila lichtgolven dansen over de stof.'],
    ['cosmos', 'Kosmos', 210, 'Een sterrenstelsel met een eigen maan en vallende sterren.'],
    ['gold', 'Gouden eeuw', 300, 'Van massief goud. Laat het muntjes regenen!'],
    ['phoenix', 'Vuurvogel', 0, 'Vlammen slaan uit de vleugels bij zeldzame vondsten.', 40],
  ],
  pilot: [
    ['koos', 'Koos', 0, 'Rode sjaal, grote ogen en altijd klaar voor een high five.'],
    ['daisy', 'Madelief', 4, 'Een bloemetje dat opveert als Koos juicht.'],
    ['captain', 'Kapitein', 22, 'Marineblauw met een gouden anker en een wapperende sjaal.'],
    ['dj', 'DJ Kikker', 40, 'Koptelefoon met pulserende lichtjes en dansende muzieknootjes.'],
    ['pirate', 'Piraat', 0, 'Ooglapje, stippenbandana en een blinkende oorbel.', 7],
    ['wizard', 'Sterrenwacht', 80, 'Een paarse puntmuts vol vonken.'],
    ['astro', 'Ruimtereiziger', 120, 'Een bol vizier met reflecties en knipperende ontvangers.'],
    ['king', 'Koning Koos', 180, 'Robijnen en fonkelende punten op een koninklijke kroon.'],
    ['sakura', 'Kersenbloesem', 0, 'Roze bloesems en een briesje vol blaadjes.', 25],
  ],
  basket: [
    ['reed', 'Rietwerk', 0, 'Handgevlochten voor het Nederlandse luchtruim.'],
    ['clog', 'Klompenboot', 8, 'Een oer-Hollandse klomp met rode biezen.'],
    ['flowers', 'Bloembak', 25, 'Een balkon vol dansende tulpen.'],
    ['cloud', 'Schapenwolk', 0, 'Een zacht wolkje dat regent als de tijd om is.', 5],
    ['aquarium', 'Vissenkom', 55, 'Een goudvis zwemt mee tussen de waterplantjes.'],
    ['rocket', 'Straaljager', 85, 'Twee extra motoren met blauwe stuwvlammen.'],
    ['ufo', 'Vliegende schotel', 125, 'Een lichtkrans die bij de landing van kleur verschiet.'],
    ['treasure', 'Schatkist', 165, 'Een piratenschat met glanzende gouden munten.'],
    ['rainbow', 'Regenboog', 0, 'Zeven glinsterende lagen en een spoor van kleur.', 18],
  ],
};
module.exports = Object.entries(sets).flatMap(([slot, rows]) =>
  rows.map(([id, name, cost, description, flights = 0]) => ({ id, slot, name, cost, description, flights })),
);
