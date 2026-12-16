// Předpověď počasí pro dny trasy z Open-Meteo (https://open-meteo.com/en/docs).
import { odkaz, prvek, tlacitko } from './prvky.js';

const DNI_DOPREDU = 7;
const NEJISTE_OD = 5; // od kolikátého dne dopředu se předpověď může ještě změnit
const NEJBLIZSICH = 3; // kolik dní má tlačítko hned, ostatní jsou pod „jiný den“
const PLATNOST_MS = 60 * 60 * 1000;
const PASMO = 'Europe/Prague';
const [OD_HODINY, DO_HODINY] = [7, 19];
const BOURKA = [95, 96, 97, 99]; // kódy počasí WMO

const pamet = new Map(); // id trasy -> { cas, predpoved }

/* Dny jsou řetězce RRRR-MM-DD, stejné jako v odpovědi API. Počítá se s nimi v UTC, ať nevadí změna času. */
const dnes = () => new Intl.DateTimeFormat('sv-SE', { timeZone: PASMO }).format(new Date());
const naDatum = (den) => new Date(`${den}T00:00Z`);
const posun = (den, o) => new Date(naDatum(den).getTime() + o * 864e5).toISOString().slice(0, 10);
const popisDne = (den, tvar) => naDatum(den).toLocaleDateString('cs-CZ', {
    weekday: tvar, day: 'numeric', month: 'numeric', timeZone: 'UTC',
}).replace('. ', '.\u00a0');

/** Start, nejvyšší bod a cíl dne; počítá je scripts/gpx_to_geojson.py. */
const bodyDne = ({ properties: d }) => [d.start, d.nejvyssi_bod, d.cil];

async function stahni(trasa) {
    const body = trasa.data.features.flatMap(bodyDne);
    const seznam = (hodnotaBodu) => body.map(hodnotaBodu).join(',');
    const dotaz = new URLSearchParams({
        latitude: seznam((b) => b.poloha[1]),
        longitude: seznam((b) => b.poloha[0]),
        elevation: seznam((b) => b.vyska_m),
        hourly: 'temperature_2m,apparent_temperature,precipitation,precipitation_probability,wind_gusts_10m,weather_code',
        daily: 'sunrise,sunset',
        timezone: PASMO,
        forecast_days: DNI_DOPREDU + 1, // první je dnešek
    });
    const odpoved = await fetch(`https://api.open-meteo.com/v1/forecast?${dotaz}`, { signal: AbortSignal.timeout(15000) });
    if (!odpoved.ok) throw new Error(`Open-Meteo: ${odpoved.status}`);
    const data = await odpoved.json();
    if (!Array.isArray(data) || data.length !== body.length || data.some((d) => !d.hourly?.time)) {
        throw new Error('Open-Meteo: nečekaná odpověď');
    }
    return { stazeno: new Date(), mista: data.map((d) => d.hourly), slunce: data.map((d) => d.daily) };
}

/** Předpověď z paměti, nebo nově stažená. Nepovedené stažení se nepamatuje. */
function nacti(trasa) {
    const ulozene = pamet.get(trasa.id);
    if (ulozene && Date.now() - ulozene.cas < PLATNOST_MS) return ulozene.predpoved;
    const predpoved = stahni(trasa);
    pamet.set(trasa.id, { cas: Date.now(), predpoved });
    predpoved.catch(() => pamet.delete(trasa.id));
    return predpoved;
}

/**
 * Hodnoty jednoho místa a dne. Teplota platí v danou hodinu, srážky, nárazy a kód počasí za
 * hodinu předchozí, proto u nich 7–19 h začíná údajem v 8:00. Chybí-li některá, vrátí null.
 */
function hodnoty(misto, velicina, den) {
    const prvni = velicina.includes('temperature') ? OD_HODINY : OD_HODINY + 1;
    const vysledek = [];
    for (let h = prvni; h <= DO_HODINY; h++) {
        const i = misto.time.indexOf(`${den}T${String(h).padStart(2, '0')}:00`);
        const x = misto[velicina]?.[i];
        if (typeof x !== 'number') return null;
        vysledek.push(x);
    }
    return vysledek;
}

/** Souhrn dne ze tří míst (start, nejvyšší bod, cíl), nebo null, když předpověď není celá. */
function souhrn(mista, slunce, den) {
    const vsude = (velicina) => mista.map((m) => hodnoty(m, velicina, den));
    const [teploty, srazky, pravdepodobnosti, narazy] = [
        'temperature_2m', 'precipitation', 'precipitation_probability', 'wind_gusts_10m',
    ].map(vsude);
    const pocitova = hodnoty(mista[1], 'apparent_temperature', den);
    const kody = hodnoty(mista[1], 'weather_code', den);
    if ([...teploty, ...srazky, ...pravdepodobnosti, ...narazy, pocitova, kody].includes(null)) return null;

    const soucet = (h) => h.reduce((a, b) => a + b, 0);
    const cele = (x) => Math.round(x) + 0; // + 0, aby nevyšlo „-0“
    return {
        svetlo: svetlo(slunce, den),
        teplota: [Math.min(...teploty.flat()), Math.max(...teploty.flat())].map(cele),
        srazky_mm: Math.max(...srazky.map(soucet)),
        pravdepodobnost: cele(Math.max(...pravdepodobnosti.flat())),
        narazy: cele(Math.max(...narazy.flat())),
        vrchol: {
            pocitova: [Math.min(...pocitova), Math.max(...pocitova)].map(cele),
            narazy: cele(Math.max(...narazy[1])),
            bourka: kody.some((k) => BOURKA.includes(k)),
        },
    };
}

/** Východ a západ slunce, např. „7:40–15:50“; časy chodí jako RRRR-MM-DDTHH:MM. */
function svetlo(slunce, den) {
    const i = slunce?.time?.indexOf(den) ?? -1;
    const casy = [slunce?.sunrise?.[i], slunce?.sunset?.[i]];
    return casy.every(Boolean) ? casy.map((c) => c.slice(11).replace(/^0/, '')).join('–') : '–';
}

const cislo = (x) => x.toLocaleString('cs-CZ', { maximumFractionDigits: 1 }).replace('-', '−');
const rozmezi = ([od, po]) => (od === po ? cislo(od) : `${cislo(od)} až ${cislo(po)}`) + '\u00a0°C'; // nedělitelná mezera
const vyjmenuj = (casti) => casti.join(', ').replace(/, ([^,]*)$/, ' a $1');

const RADKY = [
    ['Světlo', (d) => d.svetlo],
    ['Teplota', (d) => rozmezi(d.teplota)],
    ['Srážky', (d) => `${cislo(d.srazky_mm)}\u00a0mm (${d.pravdepodobnost}\u00a0%)`],
    ['Nárazy větru', (d) => `${d.narazy}\u00a0km/h`],
    ['Pocitově nahoře', (d) => rozmezi(d.vrchol.pocitova)],
];

/** Tabulka se dny ve sloupcích. Den je { datum, posun, data }, data jsou null mimo předpověď. */
function tabulka(dny) {
    const bunka = (znacka, rozsah, ...obsah) => {
        const b = prvek(znacka, '', ...obsah);
        if (rozsah) b.scope = rozsah;
        return b;
    };
    const hlavicka = dny.map((d) => bunka('th', 'col',
        popisDne(d.datum, 'short'),
        ...(d.data && d.posun >= NEJISTE_OD ? [prvek('span', 'pocasi-mozna', 'může se ještě změnit')] : [])));
    const radky = RADKY.map(([popis, hodnotaDne], i) => prvek('tr', '', bunka('th', 'row', popis),
        ...dny.flatMap((d) => {
            if (d.data) return [bunka('td', '', hodnotaDne(d.data))];
            if (i > 0) return []; // zabírá ji buňka z prvního řádku
            const neni = bunka('td', '', 'Předpověď zatím není');
            neni.rowSpan = RADKY.length;
            return [neni];
        })));
    return prvek('table', 'pocasi-tabulka',
        prvek('thead', '', prvek('tr', '', bunka('td', ''), ...hlavicka)),
        prvek('tbody', '', ...radky));
}

const V_DEN = ['v neděli', 'v pondělí', 'v úterý', 've středu', 've čtvrtek', 'v pátek', 'v sobotu'];

/**
 * Věta o tom, co na nejvyšším bodě překračuje hranice z js/config.js; jinak prázdné pole.
 * U větru a zimy jmenuje jen den, kdy je to nejhorší.
 */
function varovani(dny) {
    const platne = dny.filter((d) => d.data).map((d) => ({ ...d.data.vrchol, kdy: V_DEN[naDatum(d.datum).getUTCDay()] }));
    if (!platne.length) return [];
    const vitr = platne.reduce((a, b) => (b.narazy > a.narazy ? b : a));
    const zima = platne.reduce((a, b) => (b.pocitova[0] < a.pocitova[0] ? b : a));
    const bourka = platne.filter((d) => d.bourka).map((d) => d.kdy);

    const jevy = [];
    if (vitr.narazy >= POCASI_NARAZY_KMH) jevy.push(['silný vítr', `${vitr.kdy} v nárazech až ${vitr.narazy}\u00a0km/h`]);
    if (zima.pocitova[0] <= POCASI_POCITOVA_C) jevy.push(['velká zima', `${zima.kdy} pocitově až ${cislo(zima.pocitova[0])}\u00a0°C`]);
    if (bourka.length) jevy.push(['bouřka', vyjmenuj(bourka)]);
    if (!jevy.length) return [];

    const [[jev, podrobnosti]] = jevy;
    const veta = jevy.length === 1
        ? `${jev}, ${podrobnosti}`
        : vyjmenuj(jevy.map(([j, p]) => `${j} (${p})`));
    return [prvek('p', 'pocasi-varovani', `Na hřebeni bude ${veta}.`)];
}

/** „so 19. 12.“, měsíc je zvlášť, protože na mobilu se do záložky nevejde. */
function popisSMesicem(den) {
    const [zacatek, mesic] = popisDne(den, 'short').split('\u00a0');
    return [zacatek, prvek('span', 'mesic', `\u00a0${mesic}`)];
}

/** Sekce „Počasí na trase“. Předpověď se začne stahovat hned, jak sekce vznikne. */
export function vytvorPocasi(trasa) {
    const prvniDen = dnes();
    const doSoboty = (6 - naDatum(prvniDen).getUTCDay() + 7) % 7;
    let vybrany = doSoboty;
    let predpoved = null;

    const dny = prvek('div', 'pocasi-dny');
    const zdroj = prvek('p', 'pocasi-drobne');
    dny.setAttribute('role', 'status');
    dny.append(prvek('p', '', 'Načítám předpověď…'));

    const tlacitka = Array.from({ length: DNI_DOPREDU + 1 }, (_, i) => {
        const t = tlacitko('zalozka');
        if (i < 2) t.append(['dnes', 'zítra'][i]);
        else t.append(...popisSMesicem(posun(prvniDen, i)));
        t.hidden = i >= NEJBLIZSICH && i !== doSoboty;
        t.addEventListener('click', () => {
            vybrany = i;
            prekresli();
        });
        return t;
    });
    const jiny = tlacitko('zalozka jiny', 'jiný den');
    jiny.addEventListener('click', () => {
        const prvniSkryte = tlacitka.find((t) => t.hidden);
        tlacitka.forEach((t) => { t.hidden = false; });
        jiny.remove();
        prvniSkryte.focus();
    });

    function prekresli() {
        tlacitka.forEach((t, i) => t.setAttribute('aria-pressed', String(i === vybrany)));
        if (!predpoved) return;
        const prehledDnu = trasa.data.features.map((_, i) => {
            const posunDne = vybrany + i;
            const datum = posun(prvniDen, posunDne);
            const mista = predpoved.mista.slice(i * 3, i * 3 + 3);
            const data = posunDne <= DNI_DOPREDU ? souhrn(mista, predpoved.slunce[i * 3], datum) : null;
            return { datum, posun: posunDne, data };
        });
        dny.replaceChildren(tabulka(prehledDnu), ...varovani(prehledDnu));
    }
    prekresli();

    nacti(trasa).then((p) => {
        predpoved = p;
        const cas = {
            datum: p.stazeno.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' }),
            hodiny: p.stazeno.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }),
        };
        zdroj.append(
            prvek('span', 'pocasi-platnost', `Pro start, nejvyšší bod a cíl každého dne, ${OD_HODINY}–${DO_HODINY} h.`),
            `Staženo ${cas.datum} v ${cas.hodiny} z `, odkaz('https://open-meteo.com/', 'Open-Meteo'),
            ' (', odkaz('https://creativecommons.org/licenses/by/4.0/deed.cs', 'CC BY 4.0'), ')',
        );
        prekresli();
    }).catch((chyba) => {
        console.error(chyba);
        dny.replaceChildren(prvek('p', '', 'Předpověď se nepodařilo načíst'));
    });

    const volby = prvek('div', 'zalozky', ...tlacitka, jiny);
    volby.setAttribute('role', 'group');
    volby.setAttribute('aria-label', 'Kdy vyrážíš?');
    return prvek('section', 'pocasi',
        prvek('h3', '', 'Počasí na trase'),
        volby, dny, zdroj);
}
