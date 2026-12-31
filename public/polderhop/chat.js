import { merchant } from './pim.js';
import { drop, drops } from './shop.js';

// Draw each line once before reshuffling. Store only line indices, never names or scores.
const bags = new Map();
export function pick(key, lines) {
  const id = 'phPim.' + key;
  let bag = bags.get(key);
  if (!bag) {
    try {
      bag = JSON.parse(localStorage.getItem(id));
    } catch {}
  }
  if (!Array.isArray(bag?.left) || bag.size !== lines.length) bag = { left: [], size: lines.length };
  if (!bag.left.length) {
    const left = lines.map((_, i) => i);
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [left[i], left[j]] = [left[j], left[i]];
    }
    if (left.length > 1 && left.at(-1) === bag.last)
      [left[0], left[left.length - 1]] = [left.at(-1), left[0]];
    bag.left = left;
  }
  bag.last = bag.left.pop();
  bags.set(key, bag);
  try {
    localStorage.setItem(id, JSON.stringify(bag));
  } catch {}
  return lines[bag.last] || lines[0];
}
function hello(name, p, state, today) {
  const hour = Number(
    new Intl.DateTimeFormat('nl-NL', {
      timeZone: 'Europe/Amsterdam',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  const time =
    hour < 6 ? 'Nachtvlucht' : hour < 12 ? 'Goedemorgen' : hour < 18 ? 'Goedemiddag' : 'Goedenavond';
  const opener = pick('hello.' + today.key, [
    today.greeting + ' ' + name + '!',
    'Ahoy, ' + name + '!',
    time + ', ' + name + '!',
    'Ha ' + name + ', spring aan boord!',
    'Hé ' + name + ', pas op voor de natte plank!',
    'Kijk nou, daar heb je ' + name + '!',
    'Psst, ' + name + '! Hier onder de plu!',
    'Welkom aan dek, ' + name + '!',
    'Hé ' + name + '! Pak een krukje.',
  ]);
  const latest = state?.phase === 'finish' ? state : null;
  const last = latest?.reward;
  const outfit = p.equipped;
  let line;
  if (p.weekly)
    line = 'Weekkampioen! Ik heb ' + drops(p.weekly) + ' voor je opzijgezet. Mijn hele plu zat vol!';
  else if (last?.gift && p.flights === state.progress?.flights)
    line = pick('gift', [
      'Ik heb een pakje voor je. Er staat “' + last.gift + '” op. Zullen we het openmaken?',
      'Je cadeau ligt klaar! Met ' + p.flights + ' dagvluchten heb je ' + last.gift + ' verdiend.',
    ]);
  else if (last?.earned)
    line = pick('flight', [
      'Ik zag je op ' +
        (latest.score * 10).toLocaleString('nl-NL') +
        ' meter! Vanaf hier leek je mandje wel een stroopwafel.',
      'Je laatste vlucht leverde ' + drops(last.earned) + ' op. Ik heb ze zelf geteld. Twee keer.',
      'Met ' + latest.score + ' punten heb je de meeuwen wel even stil gekregen.',
      'Zullen we iets moois uitzoeken voor dagvlucht nummer ' + (p.flights + 1) + '?',
    ]);
  else if (!p.canEarn)
    line = pick('guest', [
      'Alles passen mag! Wil je ook druppels verdienen? Maak dan een account aan of log in.',
      'Mijn plu staat al klaar. Log in of maak een account aan om druppels te sparen.',
      'Als gast kun je cadeaus vrijspelen. Met een account verdien je ook druppels!',
      'Zin om wat te passen? Dat kan zo. Voor druppels heb je een account nodig.',
      'Ik ben Pim Plens! Met een account vang ik druppels voor je op bij elke dagvlucht.',
      'Je kunt hier alles uitproberen. Maak een account aan om druppels te verdienen.',
    ]);
  else if (!p.flights)
    line = pick('first', [
      'Ik ben Pim Plens. Ik spaar druppels en verkoop alles wat je ballon een beetje gekker maakt.',
      'Zo te zien ben je nog droog. Na je eerste dagvlucht rammelen de druppels al in je potje!',
      'Mijn eerste klant met zo’n mooie ballon vandaag. Even passen? Dat is gratis.',
      'Geen regen op komst? Met een dagvlucht vul je ook je potje.',
      'Ik ben Pim. Dat eendje daar is mijn boekhouder. Hij rekent alles om naar brood.',
      'Mooie dag voor een eerste dagvlucht. Ik zal de druppels voor je opvangen!',
    ]);
  else
    line = pick('regular', [
      p.coins
        ? 'Nog steeds droog onder mijn plu. Je hebt al ' + drops(p.coins) + ' gespaard!'
        : 'Je potje is leeg. Heb je nog een medaille klaarstaan op je vliegpas?',
      'Ik herken je aan je landing. Al ' + p.flights + ' keer gevlogen en nog geen deuk in mijn dak!',
      outfit.pilot === 'king'
        ? 'Majesteit! Zal ik uw kroon even oppoetsen?'
        : 'De wind staat goed. De koffie ook. Zin om wat te passen?',
      outfit.balloon === 'glass'
        ? 'Ik zag je glazen ballon pas toen je vlak voor me hing!'
        : 'Ik heb de plank voor je uitgelegd. De eenden vonden het ook een goed idee.',
      p.available
        ? 'Ik tel ' + p.available + ' dingen die je nu kunt kopen. Zal ik iets uitzoeken?'
        : 'Ik heb de mandjes net in de was gezet. Pas op, ze glimmen nogal.',
    ]);
  if (!p.weekly && !last?.gift && today.effects.length)
    return opener + ' ' + pick('weather.' + today.name, [today.line, line]);
  return opener + ' ' + line;
}
export function visit({ dialog, profile, progress, state, shop, effect, api, today }) {
  dialog(
    'Pim Plens',
    `<div id="visit">
 <button class="portrait" aria-label="Geef Pim een high five" title="Geef Pim een high five"><canvas width="180" height="90"></canvas><span>Tik op Pim</span></button>
 <div class="pim-tag">Pim Plens <span>De Luchtkraam</span><strong>${drop} ${progress.coins}</strong></div>
 <div class="speech" role="status" aria-live="polite"></div>
 <div class="replies">
 <button data-chat="tip">Wat raad je aan?</button><button data-chat="why">Waarom die plu?</button>
 <button data-chat="save">Hoe spaar ik?</button><button data-chat="dance">Doe de regendans!</button>
 </div>
 <button class="primary enter-shop">Bekijk de winkel ›</button>
 </div>`,
  );
  const root = document.querySelector('#visit'),
    modal = root.closest('dialog');
  const $ = (s) => root.querySelector(s);
  const react = merchant($('canvas'));
  const name = profile?.name || 'piloot';
  const enter = $('.enter-shop');
  const gift = state?.phase === 'finish' ? state.reward?.gift : null;
  let preview,
    revision = 0;
  function say(text, pose = 'hello', item) {
    preview = item?.id;
    $('.speech').textContent = text;
    enter.textContent = item ? 'Bekijk ' + item.name + ' ›' : 'Bekijk de winkel ›';
    react(pose);
  }
  say(hello(name, progress, state, today), gift ? 'gift' : 'hello');
  modal.scrollTop = 0;
  enter.focus({ preventScroll: true });
  enter.onclick = () => shop(gift, preview);
  let stock;
  async function tip(turn) {
    stock ??= api('shop');
    try {
      const { catalog, progress: p } = await stock;
      if (!root.isConnected || !modal.open || turn !== revision) return;
      const available = catalog
        .filter((i) => i.cost && !p.owned.includes(i.id))
        .sort((a, b) => a.cost - b.cost);
      const options = available.filter((i) => i.cost <= p.coins);
      const next = catalog.filter((i) => i.flights && !p.owned.includes(i.id)).sort((a, b) => a.flights - b.flights)[0];
      const ideas = options.map((item) => ({
        item,
        text:
          'Mijn tip voor jou, ' +
          name +
          '? ' +
          item.name +
          ' voor ' +
          drops(item.cost) +
          '. ' +
          item.description,
      }));
      if (next) {
        const left = next.flights - p.flights;
        ideas.push({
          item: next,
          text:
            'Nog ' +
            left +
            (left === 1 ? ' dagvlucht' : ' dagvluchten') +
            ' en je krijgt ' +
            next.name +
            ' cadeau. Wil je alvast passen?',
        });
      }
      if (!options.length && available.length) {
        const item = available[0];
        ideas.push({
          item,
          text:
            'Voor ' + item.name + ' heb je nog ' + drops(item.cost - p.coins) + ' nodig. ' + item.description,
        });
      }
      if (!ideas.length) {
        const item = pick('collection', catalog);
        say('Je hebt alles al, ' + name + '! Ik zou vandaag voor ' + item.name + ' gaan.', 'tip', item);
        return;
      }
      const idea = pick('tip', ideas);
      say(idea.text, 'tip', idea.item);
    } catch {
      stock = null;
      if (root.isConnected && turn === revision)
        say('Mijn voorraadlijst is overboord gewaaid. Vraag het me zo nog eens.', 'wink');
    }
  }
  root.addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button || button === enter) return;
    const action = button.dataset.chat || 'wave';
    revision++;
    effect(action === 'dance' ? 'jump' : 'tap');
    switch (action) {
      case 'tip':
        tip(revision);
        break;
      case 'wave':
        say(
          pick('wave', [
            'Plats! Een natte high five voor ' + name + '!',
            'High vijf! Of vier? Ik raak altijd de tel kwijt bij mijn zwemvliezen.',
            'Kijk nou, mijn hele mouw zit onder. Nog een keer?',
            'Dat hoorde de molenaar aan de overkant ook, ' + name + '!',
            'Mooi gemikt! Ik dacht even dat je mijn plu wilde lenen.',
          ]),
          'wave',
        );
        break;
      case 'dance':
        say(
          pick('dance', [
            'Links, rechts, plens! Kijk, een buitje van precies drie seconden.',
            'Ik noem dit de polderpolka. Niet te hard stampen, anders zinkt de winkel!',
            'Eén, twee, kwak! Hé ' + name + ', jij kent de pasjes ook!',
            'Die wolk was van mij. De volgende is van het KNMI.',
            'En dát, ' + name + ', is waarom ik die paraplu bij me heb.',
          ]),
          'dance',
        );
        break;
      case 'why':
        say(
          pick('why', [
            'Als ik hem dichtdoe, begint het te regenen. Dat risico neem ik niet.',
            'Ik ben een kikker, ' + name + '. Ik wil zélf kiezen wanneer ik nat word.',
            'Mijn plu is eigenlijk een piepkleine luchtballon. Alleen de mand ontbreekt nog.',
            'Ooit vloog er een meeuw over met een patatje oorlog. Sindsdien gaat hij nooit meer dicht.',
            'Mijn oma zei altijd dat je zuinig moet zijn op elke druppel. Dus ik vang ze op!',
            'Bij zon is het een parasol. Twee voor de prijs van één, dat noem ik handel.',
          ]),
          'wink',
        );
        break;
      case 'save':
        if (!progress.canEarn) {
          say(
            pick('guest-save', [
              'Maak in de winkel een account aan of log in. Vanaf je volgende dagvlucht vang ik druppels voor je op!',
              'Om druppels te verdienen heb je een account nodig. Ingelogd? Dan spaar je met elke dagvlucht.',
              'Log in of maak een account aan in de winkel. Een dagvlucht levert dan al 10 druppels op!',
            ]),
            'tip',
          );
          break;
        }
        say(
          pick('save', [
            'Een dagvlucht is 10 druppels waard. Voor elke 100 punten komt er eentje bij.',
            'Na 5 oefenvluchten met punten krijg je Proefpiloot. Vlieg door voor de rangen bij 20, 50 en 100!',
            'Vier geheimen verstopt in de polder! Op je vliegpas vind je bij Prestaties een hint per geheim.',
            'Eindig je om middernacht op plek 1? Dan krijg je 10 extra druppels. Ook als je die plek deelt.',
            'De meeste dagpunten van maandag tot en met zondag? Dan liggen er bij je volgende bezoek 50 extra druppels klaar.',
            'Na drie dagvluchten krijg je de Delfts blauwe ballon cadeau. Hij past precies bij mijn servies!',
          ]),
          'tip',
        );
        break;
    }
  });
}
