# Type-Lee — Monkeytype-onderzoek en implementatie

Onderzocht op 10 november 2026. De live Monkeytype-interface vermeldde versie **v26.43.0**. De opdracht: de fijne, uitgebreide typervaring vertalen naar een meteen speelbare game in het bestaande portfolio-Lab, met Nederlandse en Engelse woorden en een eigen identiteit.

## Onderzoeksmethode en primaire bronnen

De live homepage en volledige instellingenpagina zijn in de browser bekeken. Alle instellingenbeschrijvingen zijn gelezen, inclusief de categorieën gedrag, invoer, geluid, cursor, uiterlijk, thema en verborgen elementen. Daarnaast zijn de openbare standaardconfiguratie en officiële uitleg van de meetwaarden bekeken. De zoekmachineversie van de productiepagina gaf alleen een JavaScript-fallback; voor de daadwerkelijke bediening en actuele opties is daarom de live browser gebruikt.

- [Monkeytype — live typtest](https://monkeytype.com/): positionering van het typvlak, moduskeuze, lengtes, taalkeuze, focusfeedback, herstart en snelmenu.
- [Monkeytype — live instellingen](https://monkeytype.com/settings): de onderstaande instellingeninventaris en exacte verschillen tussen normaal, expert en master.
- [Officiële projectbeschrijving](https://github.com/monkeytypegame/monkeytype): het productdoel en hoofdfunctionaliteit.
- [Officiële standaardconfiguratie](https://github.com/monkeytypegame/monkeytype/blob/master/frontend/src/ts/constants/default-config.ts): standaardwaarden en samenhang tussen opties.
- [Officiële uitleg van de meetwaarden](https://dev.monkeytype.com/about): WPM, bruto WPM, nauwkeurigheid, consistentie en resultaatgrafieken. Deze ontwikkelpagina is een aanvullende bron; de live productie-interface is leidend voor actuele bediening.
- [Officiële Nederlandse taaldata](https://github.com/monkeytypegame/monkeytype/blob/master/frontend/static/languages/dutch.json): gecontroleerd hoe een afzonderlijke taal als woordenpool wordt gemodelleerd. Type-Lee bevat eigen samengestelde woordenlijsten en eigen oefenteksten.

## 1. Wat de typervaring goed maakt

Het dominante onderdeel is het typvlak. De letters blijven op hun plek en krijgen direct een andere kleur wanneer je typt. Je hoeft je blik niet te verplaatsen tussen een opdracht en een afzonderlijk invoerveld. Niet-getypte woorden zijn gedempt, correcte letters worden duidelijker en fouten krijgen een herkenbare foutkleur. De timer start bij de eerste invoer.

De meest gebruikte instellingen staan direct boven de test: leestekens, cijfers, testsoort en lengte. Taal staat vlak bij de woorden. Minder gebruikte opties verdwijnen naar een uitgebreide instellingenpagina of het toetsenbordmenu. Zo blijft oefenen snel, terwijl ervaren gebruikers veel kunnen aanpassen.

De gebruikscyclus is kort: instellen, typen, resultaat bekijken, opnieuw. Tab en Enter maken die laatste stap snel. Escape opent een doorzoekbaar commandovenster. Focusverlies wordt duidelijk aangegeven. Het originele product heeft daarnaast accounts, online records, leaderboards en sociale integraties.

**Vertaling naar Type-Lee:** hetzelfde directe typmodel en dezelfde korte oefencyclus. Een eigen groen Lab-thema, speelse trainingsvormen en voortgang zorgen voor een andere identiteit. Geen Monkeytype-logo, frontendcode, woordbestanden of stijlen overgenomen.

## 2. Inventaris van de testmodi

| Monkeytype-onderdeel | Werking onderzocht | Type-Lee |
| --- | --- | --- |
| Tijd | Een vaste duur; blijven typen tot de timer afloopt | 15/30/60/120 seconden, eigen duur van 5–600 seconden |
| Woorden | Afronden na een bepaald aantal woorden | 10/25/50/100 woorden, eigen aantal 1–500 |
| Citaten | Een doorlopende tekst met hoofdletters en interpunctie | Eigen Nederlandse en Engelse teksten, kort/gemiddeld/lang |
| Zen | Vrij typen zonder een voorgeschreven tekst | Vrije invoer; afronden met Enter of de knop; tempo gemeten, nauwkeurigheid niet beoordeeld |
| Eigen tekst | Zelf oefenmateriaal invoeren | Plakken in een apart venster, tot 10.000 tekens; witruimte normaliseren |
| Leestekens en cijfers | Woordgeneratie uitbreiden | Onafhankelijke schakelaars voor reguliere woordtests |
| Taal en woordenlijsten | Andere taal, grotere woordenpool, codevarianten | NL en EN; dagelijkse woorden, uitgebreid, code/symbolen |
| Bijzondere varianten | Woorden, presentatie of invoer veranderen | Hoofdletters, omgekeerde woorden, binaire tekst, wisselende hoofdletters |

De originele site heeft veel grotere woordenlijsten en zeer veel talen. Type-Lee richt zich op twee zorgvuldig ingevulde talen. De exacte aantallen woorden zijn zichtbaar in de instellingen; er wordt geen fictief “1k”-label gebruikt.

## 3. Gedrag en foutregels

De belangrijkste vondst: **expert en master verschillen van elkaar**. Expert laat je een typefout herstellen, maar faalt als je het onjuiste woord met spatie instuurt. Master faalt onmiddellijk bij een foutieve aanslag. Dit gedrag is in Type-Lee afzonderlijk geïmplementeerd en getest.

Verder onderzocht:

| Optiegroep | Varianten bij Monkeytype | Keuze in Type-Lee |
| --- | --- | --- |
| Herstarten | Normaal toetsenbordpad of snelle herstarttoets | Standaard Tab → Enter; optioneel direct Tab, alleen binnen het typveld |
| Stop bij fout | Uit, woord, letter | Alle drie; foutieve aanslagen blijven meetellen wanneer invoer wordt geblokkeerd |
| Backspacebeleid | Vrij corrigeren en verschillende zekerheidsniveaus | Terug naar fout woord; vrijheid om ook correcte woorden terug te halen; alleen huidig woord; helemaal geen backspace |
| Strikte spaties | Lege spaties kunnen als invoer meetellen | Instelbaar; standaard worden lege spaties genegeerd |
| Snel afronden | Laatste woord sneller bevestigen | Instelbaar; fouten blijven fouten, expert/master blijven leidend |
| Blind typen | Foutkleuren verbergen tijdens de test | Instelbaar; resultaten rekenen fouten wel mee |
| Accenten | Optionele vereenvoudiging van diakritische tekens | Instelbaar; hoofdletters blijven onderscheidend |
| Minimumprestaties | Minimale snelheid, nauwkeurigheid en woordburst | Minimum WPM en nauwkeurigheid; controle na vijf seconden |
| Automatische verwijdering | Letter/woord verwijderen bij fout, ook strengere varianten | Niet als afzonderlijke instelling opgenomen; expliciete foutcorrectie en stopmodi zijn beschikbaar |
| Shift- en layoutemulatie | Tegenovergestelde shift afdwingen, toetsen softwarematig omzetten | Systeeminvoer blijft leidend; vier visuele toetsenbordindelingen |

Bij het herstellen van een fout wordt de eerdere verkeerde aanslag niet uit de nauwkeurigheid verwijderd. Een hersteld woord is ook geen foutloos combowoord. Woorden met fouten worden verzameld voor gerichte oefening.

## 4. Cursor, presentatie en concentratie

Monkeytype biedt een afzonderlijke tempo-cursor, cursortypes en snelheden, live meetwaarden, kleur/zichtbaarheid van de timer, accentuering van letters of woorden, verdwijnen/vervagen van getypte woorden, horizontale tapeweergave, lijnscrolling, regellimieten, lettertypes en toetsenbordweergaves.

Type-Lee biedt vier cursortypes, vloeiend scrollen, instelbare lettergrootte, drie lettertypefamilies, WPM/CPM, live snelheid en nauwkeurigheid, een balk/tekst/geen timerindicator en tonen/vervagen/verbergen van getypte woorden. Het toetsenbord kan statisch zijn, de laatste aanslag laten zien of de volgende toets aanwijzen. De visuele indelingen zijn QWERTY, AZERTY, Dvorak en Colemak.

Het ghosttempo wordt in WPM ingesteld. Reguliere tests tonen de positie van de ghost bij het betreffende woord. Een race geeft twee afzonderlijke voortgangsbalken. Het doel is een zichtbaar en begrijpelijk tempo; een record van een ander type test wordt niet stilzwijgend als tegenstander gebruikt.

Horizontale tape, alle Monkeytype-fonts, exacte cursorinterpolatie, dynamische woordeffecten en OS-layoutemulatie zijn geen onderdeel van deze implementatie. Het typvlak gebruikt een native tekstveld voor daadwerkelijke invoer en een eigen letterweergave voor feedback.

## 5. Geluid en thema’s

Monkeytype heeft veel samples van echte mechanische toetsenborden, synthetische tonen, foutgeluiden en tijdwaarschuwingen. Type-Lee heeft drie lokale, synthetische toetsgeluiden, een afzonderlijk foutgeluid en een volumeregelaar. Er worden geen geluidsbestanden opgehaald.

Zes complete kleurthema’s: Lab lime, Golden hour, Deep sea, Rose garden, Field notes en After hours. Field notes is een licht thema; de overige thema’s zijn donker. Thema’s veranderen direct, zonder te wachten op de volgende test. Browservoorkeur voor minder beweging en de aanvullende instelling in de game worden gerespecteerd.

De eigen visuele richting: een rustig groen oefenatelier met monospace typografie en een frisse limoengroene accentkleur. Het typvlak is de hoofdruimte. Trainingskaarten zijn echte acties. De drie belangrijkste bewegingen zijn een korte intro, duidelijke cursor/voortgang en snelle kaart- en dialoogovergangen. Tijdens typen vervagen de secundaire onderdelen.

## 6. Resultaten en vergelijkbare records

Onderzochte meetwaarden: netto WPM, bruto WPM, juiste aanslagen, tekenfouten en een tijdgrafiek. Type-Lee maakt het onderscheid expliciet:

- WPM normaliseert juiste woordtekens naar vijf tekens per woord en zestig seconden. Een gedeeltelijk getypt laatste woord draagt alleen met zijn juiste begin bij.
- Bruto WPM gebruikt alle overgebleven getypte tekens, inclusief onjuiste woorden.
- Nauwkeurigheid gebruikt juiste invoer gedeeld door totale invoer; foutcorrectie wist eerdere fouten niet.
- Tekenuitsplitsing: correct, onjuist, extra en overgeslagen.
- Consistentie gebruikt de variatie in het tempo per seconde, met een eigen begrensde schaal van 0–100. Dit is geen belofte van numerieke gelijkheid aan Monkeytype.
- De grafiek toont snelheid, bruto snelheid en foutmomenten per seconde.

Persoonlijke records worden gescheiden op taal, modus, lengte, woordenlijst, moeilijkheid, cijfers, leestekens, modifier, blindmodus, accentbeleid, backspacebeleid en foutstopbeleid. Tekstlengtes, eigen teksten en dagelijkse challenges hebben aanvullende sleutels. Foutentraining is apart gemarkeerd. Zen heeft geen persoonlijk snelheidsrecord.

Een timer gebruikt werkelijk verstreken tijd. Een achtergrondtab of focusverlies pauzeert de test niet. Invoer na het verlopen van de klok wordt niet alsnog aan de score toegevoegd. Alleen voltooide, niet-gefaalde tests van ten minste één seconde met getypte woorden worden opgeslagen en beloond.

## 7. Eigen gamelaag

- **Race:** 50 woorden tegen een ghost; standaard 60 WPM, instelbaar. Winnen vereist een hoger tempo en minimaal 95% nauwkeurigheid.
- **Survival:** zestig seconden, drie levens. Een onjuist ingestuurd woord kost één leven.
- **Dagelijks:** een reproduceerbare woordenreeks per taal en Amsterdamse kalenderdag. Duur en woordgeneratie staan vast; modifiers en moeilijkheidsregels veranderen de challenge niet.
- **Combo’s:** alleen achtereenvolgende woorden zonder verkeerde aanslagen tellen mee.
- **XP en levels:** voltooide tests verdienen punten voor correct werk, nauwkeurigheid en combo’s. De XP-drempel voor volgende levels groeit.
- **Twaalf prestaties:** onder andere eerste test, testmijlpalen, foutloos typen, snelheid, twee talen, dagelijkse challenge, survival en master.
- **Negen trainingen:** warming-up, precisie, ghostrace, survival, uithoudingsvermogen, code, master, cijfers/leestekens en zwakke woorden.
- **Dagdoelen:** drie tests, een nauwkeurige test van minstens tien woorden en de dagelijkse challenge.
- **Reeks:** opeenvolgende oefendagen volgens de tijdzone Europe/Amsterdam.

Dit zijn lokale spelmechanieken. Er worden geen online tegenstanders, online ranglijsten of gesynchroniseerde accounts gesuggereerd.

## 8. Opslag, toegankelijkheid en integratie

Instellingen, XP en de laatste 500 geldige resultaten staan in één versiegebonden browseropslag. Back-ups zijn te exporteren en te importeren. Import voegt resultaten samen via unieke resultaat-ID’s. De hoogste XP-stand blijft behouden. Ongeldige bestanden worden afgewezen. Als opslag niet lukt, verschijnt een melding met de exportmogelijkheid. Een afzonderlijke actie kan voortgang wissen, met een tweede bevestiging in de interface.

De interface en hulpkopie zijn Nederlands/Engels. De woordentaal is daarvan onafhankelijk. Dialogen hebben labels, Escape-sluiting en toetsenbordfocus binnen het venster. De test heeft een beschrijvend label en verborgen leeshulp. Op kleine schermen schuiven de navigatie en trainingsacties mee; de instellingen passen zich aan tot één kolom. De portfolio-chatknop wordt alleen op de Type-Lee-pagina verborgen om het typveld vrij te houden.

Geïntegreerd op `/type-lee` en `/nl/type-lee`, met een vermelding in beide Lab-overzichten, metadata, taalalternatieven, sitemap en de bestaande buildroutes. De bestaande React-stack en hosting blijven bruikbaar; er zijn geen nieuwe afhankelijkheden of externe diensten nodig voor de game.

## 9. Verificatie

Automatische controles behandelen de generator, beide talen, dagelijkse reproduceerbaarheid, alle kernmodi, moeilijkheid, foutstop, backspace, diakritische tekens, survival, timing, WPM/tekentelling, recordcategorieën, corrupte opslag en Amsterdamse daggrenzen. De bestaande portfoliotests blijven onderdeel van de suite.

Handmatig in de browser geverifieerd:

- Een volledige test met herstelde fout, resultaten, XP, prestaties en gerichte herhaling.
- Instellingenvensters, themawissel en de toetsenbordhulp.
- Mobiel typvlak en instellingen op 390 × 844; geen horizontale pagina-overflow.
- Interface- en woordentaalwisseling, ook na herladen.
- Eigen tekst met hoofdletters, leestekens, accenten en cijfers; afgerond op 100% nauwkeurigheid.
- Survival: drie verkeerde ingestuurde woorden geven een eindresultaat zonder XP.
- Een echte test van vijf seconden eindigt op precies 5,0 seconden.
- Dagelijkse woorden blijven gelijk na herladen.
- Escape opent het snelmenu; zoeken en navigeren naar instellingen werkt.
- Een export met drie tests en 102 XP is weer geïmporteerd; de interface bevestigde herstel van de resultaten en XP.
- De gebruikte testresultaten zijn daarna gewist en de standaardinstellingen hersteld.
- Type-Lee opent via de nieuwe vermelding in het Nederlandse Lab.

**Eindcontrole:** 32 tests geslaagd in twee testsuites; productiebuild inclusief metadata voor 46 routes geslaagd; sitemap geldig XML; metadata voor beide nieuwe routes aanwezig; `git diff --check` geslaagd. De bestaande CRA-afhankelijkheden melden verouderingswaarschuwingen, maar de strikte productiebuild slaagt.
