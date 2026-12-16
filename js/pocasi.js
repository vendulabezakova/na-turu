// Předpověď počasí pro dny trasy z Open-Meteo (https://open-meteo.com/en/docs).
import { prvek, tlacitko } from './prvky.js';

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
});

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
function souhrn(mista, den) {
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

/** Východ a západ slunce, např. „Světlo 7:40–15:50“; časy chodí jako RRRR-MM-DDTHH:MM. */
function svetlo(slunce, den) {
    const i = slunce?.time?.indexOf(den) ?? -1;
    const casy = [slunce?.sunrise?.[i], slunce?.sunset?.[i]];
    if (!casy.every(Boolean)) return [];
    return [prvek('p', 'pocasi-drobne', `Světlo ${casy.map((c) => c.slice(11).replace(/^0/, '')).join('–')}`)];
}

const cislo = (x) => x.toLocaleString('cs-CZ', { maximumFractionDigits: 1 }).replace('-', '−');
const rozmezi = ([od, po]) => (od === po ? cislo(od) : `${cislo(od)} až ${cislo(po)}`) + '\u00a0°C'; // nedělitelná mezera

function vypisDne(trasaDne, den, posunDne, mista, slunce) {
    const nadpis = prvek('h4', '', `Den ${trasaDne.properties.den ?? 1} · ${popisDne(den, 'long')}, ${OD_HODINY}–${DO_HODINY} h`);
    const data = posunDne <= DNI_DOPREDU ? souhrn(mista, den) : null;
    if (!data) return prvek('div', 'pocasi-den', nadpis, prvek('p', '', 'Předpověď zatím není'));

    if (posunDne >= NEJISTE_OD) nadpis.append(' ', prvek('span', 'pocasi-mozna', 'může se ještě změnit'));
    const udaj = (popis, h) => prvek('div', '', prvek('dt', '', popis), prvek('dd', '', h));
    const { vrchol } = data;
    const radek = prvek('p', 'pocasi-vrchol', [
        `Nejvyšší bod (${cislo(trasaDne.properties.nejvyssi_bod.vyska_m)}\u00a0m\u00a0n.\u00a0m.): pocitově ${rozmezi(vrchol.pocitova)}`,
        `nárazy ${vrchol.narazy}\u00a0km/h`,
        ...(vrchol.bourka ? ['bouřka'] : []),
    ].join(', '));
    radek.classList.toggle('varovani', vrchol.bourka
        || vrchol.narazy >= POCASI_NARAZY_KMH
        || vrchol.pocitova[0] <= POCASI_POCITOVA_C);

    return prvek('div', 'pocasi-den',
        nadpis,
        ...svetlo(slunce, den),
        prvek('dl', '',
            udaj('Teplota', rozmezi(data.teplota)),
            udaj('Srážky', `${cislo(data.srazky_mm)} mm (${data.pravdepodobnost} %)`),
            udaj('Nárazy větru', `${data.narazy} km/h`)),
        prvek('p', 'pocasi-drobne', 'pro start, nejvyšší bod a cíl dne'),
        radek);
}

function odkaz(adresa, text) {
    const a = prvek('a', '', text);
    a.href = adresa;
    a.target = '_blank';
    return a;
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
        const t = tlacitko('volba', ['dnes', 'zítra'][i] ?? popisDne(posun(prvniDen, i), 'short'));
        t.hidden = i >= NEJBLIZSICH && i !== doSoboty;
        t.addEventListener('click', () => {
            vybrany = i;
            prekresli();
        });
        return t;
    });
    const jiny = tlacitko('volba', 'jiný den');
    jiny.addEventListener('click', () => {
        const prvniSkryte = tlacitka.find((t) => t.hidden);
        tlacitka.forEach((t) => { t.hidden = false; });
        jiny.remove();
        prvniSkryte.focus();
    });

    function prekresli() {
        tlacitka.forEach((t, i) => t.setAttribute('aria-pressed', String(i === vybrany)));
        if (!predpoved) return;
        dny.replaceChildren(...trasa.data.features.map((den, i) => (
            vypisDne(den, posun(prvniDen, vybrany + i), vybrany + i, predpoved.mista.slice(i * 3, i * 3 + 3), predpoved.slunce[i * 3]))));
    }
    prekresli();

    nacti(trasa).then((p) => {
        predpoved = p;
        const cas = p.stazeno.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' });
        zdroj.append(`Staženo ${cas} · zdroj `, odkaz('https://open-meteo.com/', 'Open-Meteo'),
            ' (', odkaz('https://creativecommons.org/licenses/by/4.0/deed.cs', 'CC BY 4.0'), ')');
        prekresli();
    }).catch((chyba) => {
        console.error(chyba);
        dny.replaceChildren(prvek('p', '', 'Předpověď se nepodařilo načíst'));
    });

    const volby = prvek('div', 'volby', ...tlacitka, jiny);
    volby.setAttribute('role', 'group');
    volby.setAttribute('aria-label', 'Kdy vyrážíš?');
    return prvek('section', 'pocasi',
        prvek('h3', '', 'Počasí na trase'),
        prvek('p', 'pocasi-otazka', 'Kdy vyrážíš?'),
        volby, dny, zdroj);
}
