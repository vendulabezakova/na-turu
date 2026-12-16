// Panel s filtry a detailem trasy. Všechno se generuje z data/trasy/trasy.json.
import { vytvorPocasi } from './pocasi.js';
import { hodnota, odkaz, prvek, tlacitko } from './prvky.js';
import { pridejTah } from './tah.js';

const mobil = window.matchMedia('(max-width: 699px)');

const mnozne = new Intl.PluralRules('cs');
const TVARY = { one: 'trasa', few: 'trasy', many: 'trasy', other: 'tras' };

/**
 * Vytvoří obsah panelu.
 * Volání zpět: filtr({ typ, obtiznost }), prepnutyFiltry(), prehled().
 */
export function vytvorPanel(katalog, volani) {
    const panel = document.querySelector('.panel');
    const pocet = panel.querySelector('.pocet');
    const filtrPanel = panel.querySelector('.filtr-panel');
    const filtrovat = panel.querySelector('.filtrovat');
    const detail = panel.querySelector('.detail');
    const prazdno = panel.querySelector('.prazdno');
    const filtr = { typ: null, obtiznost: null };

    function radekFiltru(klic, popis, vse, moznosti, sPoctem) {
        const radek = prvek('div', 'filtr');
        radek.setAttribute('role', 'group');
        radek.setAttribute('aria-label', popis);
        const tlacitka = [{ id: null, filtr: vse }, ...moznosti].map((m) => {
            const t = tlacitko('volba', m.filtr);
            if (sPoctem) {
                const n = katalog.trasy.filter((x) => m.id === null || x[klic] === m.id).length;
                t.append(' ', prvek('span', 'volba-pocet', String(n)));
            }
            t.setAttribute('aria-pressed', String(m.id === null));
            t.addEventListener('click', () => {
                filtr[klic] = m.id;
                tlacitka.forEach((x) => x.setAttribute('aria-pressed', String(x === t)));
                volani.filtr({ ...filtr });
            });
            return t;
        });
        radek.append(prvek('span', 'filtr-popis', popis), prvek('div', 'volby', ...tlacitka));
        return radek;
    }

    panel.querySelector('.filtry').append(
        radekFiltru('typ', 'Typ', 'Všechny', katalog.typy, true),
        radekFiltru('obtiznost', 'Náročnost', 'Jakákoli', katalog.obtiznosti, false),
    );

    function prepniFiltry(otevrene) {
        panel.classList.toggle('filtry-otevrene', otevrene);
        filtrovat.setAttribute('aria-expanded', String(otevrene));
        filtrPanel.classList.remove('tahne');
        filtrPanel.style.transform = '';
        volani.prepnutyFiltry();
    }
    const jsouFiltryOtevrene = () => panel.classList.contains('filtry-otevrene');
    function zavriFiltry() {
        prepniFiltry(false);
        filtrovat.focus();
    }
    filtrovat.addEventListener('click', () => prepniFiltry(!jsouFiltryOtevrene()));
    panel.querySelector('.zavrit').addEventListener('click', zavriFiltry);
    filtrovat.hidden = false;
    panel.querySelector('.zpet').addEventListener('click', volani.prehled);

    // Na mobilu je filtr panel zespodu a zavře se i tahem dolů.
    pridejTah(filtrPanel, {
        uchop: '.uchyt-filtru',
        muze: () => ({ dolu: mobil.matches && filtrPanel.scrollTop <= 0 }),
        tahne(dy) {
            filtrPanel.classList.add('tahne');
            filtrPanel.style.transform = `translateY(${Math.max(0, dy)}px)`;
        },
        konec: (dy, rychlost) => (dy > 80 || rychlost > 0.4 ? zavriFiltry() : prepniFiltry(true)),
        zrus: () => prepniFiltry(true),
    });

    function popisFiltru(pocetTras) {
        const nazvy = [
            katalog.typy.find((t) => t.id === filtr.typ),
            katalog.obtiznosti.find((o) => o.id === filtr.obtiznost),
        ].filter(Boolean).map((m) => m.filtr);
        return nazvy.length ? `Filtr: ${nazvy.join(', ')} (${pocetTras})` : `Filtrovat trasy (${pocetTras})`;
    }

    let idDetailu = null;
    function prekresliDetail(trasa) {
        if (trasa?.id === idDetailu) return;
        idDetailu = trasa?.id;
        panel.classList.toggle('s-detailem', Boolean(trasa));
        detail.hidden = !trasa;
        detail.replaceChildren(...(trasa ? obsahDetailu(trasa, katalog, volani.prehled) : []));
        detail.scrollTop = 0;
    }

    function prekresli({ viditelne, vybrana }) {
        filtrovat.textContent = popisFiltru(viditelne.length);
        filtrovat.classList.toggle('aktivni', Boolean(filtr.typ || filtr.obtiznost));
        prekresliDetail(vybrana);
        pocet.textContent = `${viditelne.length} ${TVARY[mnozne.select(viditelne.length)]}`;
        prazdno.hidden = viditelne.length > 0;
    }

    return {
        prekresli,
        prepniFiltry,
        zavriFiltry,
        jsouFiltryOtevrene,
        zamerDetail: () => (mobil.matches ? panel.querySelector('.zpet') : detail.querySelector('.vsechny'))
            .focus({ preventScroll: true }),
        zamerFiltr: () => filtrovat.focus({ preventScroll: true }),
    };
}

/** Detail vybrané trasy. Úchyt a odkaz na počasí jsou vidět jen na mobilu, obsluhuje je js/list.js. */
function obsahDetailu(trasa, katalog, zpet) {
    const udaj = (popis, h) => prvek('div', '', prvek('dt', '', popis), prvek('dd', '', h));
    const nejvyssi = trasa.data.properties.nejvyssi_bod;
    return [
        hlavickaDetailu(trasa, katalog, zpet),
        prvek('div', 'detail-obsah',
            ...(trasa.demo ? [prvek('p', 'stitek', 'ukázka – není skutečná trasa')] : []),
            zastavky(trasa),
            prvek('dl', 'souhrn',
                udaj('Celkem', hodnota(trasa.delka_km, 'km', 1)),
                udaj('Stoupání', hodnota(trasa.stoupani_m, 'm')),
                udaj('Nejvyšší bod', hodnota(nejvyssi?.vyska_m ?? '[m]', 'm')),
                udaj('Čas chůze', hodnota(trasa.cas_h, 'h'))),
            tlacitko('vice', trasa.demo ? 'Zobrazit etapy' : 'Zobrazit počasí a etapy'),
            ...(trasa.demo ? [] : [vytvorPocasi(trasa)]),
            odkaz(trasa.clanek, 'Článek o trase', 'clanek'),
            prvek('p', 'spoje', 'Spoje připravuju.')),
    ];
}

/** Návrat, název a fotka; bez fotky (nebo když se nenačte) je text tmavý na pozadí panelu. */
function hlavickaDetailu(trasa, katalog, zpet) {
    const typ = katalog.typy.find((t) => t.id === trasa.typ);
    const obtiznost = katalog.obtiznosti.find((o) => o.id === trasa.obtiznost);

    const vsechny = tlacitko('vsechny', '← Všechny trasy');
    const zavrit = tlacitko('zavrit-detail', '×');
    zavrit.setAttribute('aria-label', 'Zavřít detail trasy');
    [vsechny, zavrit].forEach((t) => t.addEventListener('click', zpet));

    const nazev = prvek('h2', '', trasa.nazev);
    nazev.id = 'detail-nazev';
    const hlavicka = prvek('header', 'detail-hlavicka',
        tlacitko('uchyt'),
        prvek('div', 'detail-lista', vsechny, tlacitko('skryt', 'Skrýt panel'), zavrit),
        prvek('div', '', nazev, prvek('p', '', `${typ.v_detailu}, ${obtiznost.v_detailu}`)));

    if (trasa.foto) {
        const foto = prvek('img', '');
        foto.alt = trasa.foto_alt;
        foto.draggable = false;
        foto.addEventListener('error', () => {
            foto.remove();
            hlavicka.classList.remove('s-fotkou');
        });
        foto.src = trasa.foto;
        hlavicka.classList.add('s-fotkou');
        hlavicka.prepend(foto);
    }
    return hlavicka;
}

/** Start, noclehy a cíl pod sebou, mezi nimi údaje jednotlivých dnů. */
function zastavky(trasa) {
    const dny = trasa.data.features.map((f) => f.properties);
    const { start, cil } = trasa.data.properties;
    const useky = dny.map((d) => prvek('p', 'usek',
        prvek('span', 'usek-km', hodnota(d.km ?? trasa.delka_km, 'km', 1)),
        prvek('span', '', `↑ ${hodnota(d.stoupani_m ?? trasa.stoupani_m, 'm')}`),
        prvek('span', '', `↓ ${hodnota(d.klesani_m ?? trasa.klesani_m, 'm')}`),
        ...(dny.length > 1 ? [prvek('span', 'usek-den', `${d.den}. den`)] : [])));
    const zastavka = (popis, nazev, ...usek) => prvek('li', '',
        prvek('span', 'jen-ctecka', `${popis}: `), prvek('span', 'zastavka-nazev', nazev), ...usek);

    return prvek('ol', 'zastavky',
        zastavka('Start', dny[0].odkud ?? start.nazev, useky[0]),
        ...dny.slice(0, -1).map((d, i) => zastavka('Nocleh', d.kam, useky[i + 1])),
        zastavka('Cíl', dny.at(-1).kam ?? cil.nazev));
}
