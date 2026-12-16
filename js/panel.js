// Panel s filtry, seznamem tras (mobil) a detailem trasy (desktop). Všechno se generuje
// z data/trasy/trasy.json.

const mnozne = new Intl.PluralRules('cs');
const TVARY = { one: 'trasa', few: 'trasy', many: 'trasy', other: 'tras' };

/** Číslo naformátuje s jednotkou, zástupný text v hranatých závorkách nechá být. */
export function hodnota(h, jednotka, desetin = 0) {
    if (typeof h !== 'number') return h;
    return `${h.toLocaleString('cs-CZ', { minimumFractionDigits: desetin })} ${jednotka}`;
}

export function prvek(znacka, trida, ...obsah) {
    const e = document.createElement(znacka);
    if (trida) e.className = trida;
    e.append(...obsah);
    return e;
}

export function tlacitko(trida, ...obsah) {
    const e = prvek('button', trida, ...obsah);
    e.type = 'button';
    return e;
}

/**
 * Vytvoří obsah panelu.
 * Volání zpět: filtr(typ, obtiznost), karta(id), ukazat(id), prehled().
 */
export function vytvorPanel(katalog, volani) {
    const panel = document.querySelector('.panel');
    const pocet = panel.querySelector('.pocet');
    const seznam = panel.querySelector('.seznam');
    const sbalit = panel.querySelector('.sbalit');
    const filtrovat = panel.querySelector('.filtrovat');
    const detail = panel.querySelector('.detail');
    const prazdno = prvek('p', 'prazdno', 'Pro tenhle výběr zatím nemám žádnou trasu.');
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

    const karty = new Map(katalog.trasy.map((trasa) => [trasa.id, vytvorKartu(trasa, katalog, volani)]));
    seznam.append(...[...karty.values()].map((k) => k.element), prazdno);

    function prepniSeznam(sbaleny) {
        panel.classList.toggle('sbaleny', sbaleny);
        sbalit.setAttribute('aria-expanded', String(!sbaleny));
        sbalit.textContent = sbaleny ? 'Seznam' : 'Sbalit';
    }
    sbalit.addEventListener('click', () => prepniSeznam(!panel.classList.contains('sbaleny')));

    // Filtry se na desktopu otevírají tlačítkem, na mobilu jsou vidět pořád.
    function prepniFiltry(otevrene) {
        panel.classList.toggle('filtry-otevrene', otevrene);
        filtrovat.setAttribute('aria-expanded', String(otevrene));
    }
    const jsouFiltryOtevrene = () => panel.classList.contains('filtry-otevrene');
    function zavriFiltry() {
        prepniFiltry(false);
        filtrovat.focus();
    }
    filtrovat.addEventListener('click', () => prepniFiltry(!jsouFiltryOtevrene()));
    panel.querySelector('.zavrit').addEventListener('click', zavriFiltry);
    filtrovat.hidden = false;

    function popisFiltru(pocetTras) {
        const nazvy = [
            katalog.typy.find((t) => t.id === filtr.typ),
            katalog.obtiznosti.find((o) => o.id === filtr.obtiznost),
        ].filter(Boolean).map((m) => m.filtr);
        return nazvy.length ? `Filtr: ${nazvy.join(', ')} (${pocetTras})` : `Filtrovat trasy (${pocetTras})`;
    }

    let vDetailu = null;
    function prekresliDetail(trasa) {
        if (trasa?.id === vDetailu) return;
        vDetailu = trasa?.id;
        panel.classList.toggle('s-detailem', Boolean(trasa));
        detail.hidden = !trasa;
        detail.replaceChildren(...(trasa ? obsahDetailu(trasa, katalog, volani.prehled) : []));
        panel.scrollTop = 0;
    }

    function prekresli({ viditelne, rozbalena, vybrana }) {
        filtrovat.textContent = popisFiltru(viditelne.length);
        prekresliDetail(vybrana);
        pocet.textContent = `${viditelne.length} ${TVARY[mnozne.select(viditelne.length)]}`;
        prazdno.hidden = viditelne.length > 0;
        for (const [id, karta] of karty) {
            karta.element.hidden = !viditelne.some((t) => t.id === id);
            karta.hlavicka.setAttribute('aria-expanded', String(id === rozbalena));
            karta.detail.hidden = id !== rozbalena;
        }
    }

    return {
        element: panel,
        prekresli,
        prepniSeznam,
        prepniFiltry,
        zavriFiltry,
        jsouFiltryOtevrene,
        zamerDetail: () => detail.querySelector('button').focus({ preventScroll: true }),
        zamerFiltr: () => filtrovat.focus({ preventScroll: true }),
        ukazKartu: (id) => karty.get(id).element.scrollIntoView({ block: 'nearest' }),
    };
}

function vytvorKartu(trasa, katalog, volani) {
    const typ = katalog.typy.find((t) => t.id === trasa.typ);
    const obtiznost = katalog.obtiznosti.find((o) => o.id === trasa.obtiznost);

    const tecka = prvek('span', 'tecka');
    tecka.style.background = trasa.barva;
    const udaje = [
        typ.popisek,
        hodnota(trasa.delka_km, 'km', 1),
        `↑${hodnota(trasa.stoupani_m, 'm')}`,
        obtiznost.popisek,
    ].join(' · ');
    const hlavicka = tlacitko('trasa-hlavicka', tecka, prvek('span', '',
        prvek('span', 'trasa-nazev', trasa.nazev),
        prvek('span', 'trasa-udaje', udaje)));
    hlavicka.addEventListener('click', () => volani.karta(trasa.id));

    const detail = prvek('div', 'trasa-detail');
    detail.id = `trasa-${trasa.id}`;
    hlavicka.setAttribute('aria-controls', detail.id);
    if (trasa.demo) detail.append(prvek('p', 'stitek', 'ukázka – není skutečná trasa'));
    detail.append(prvek('p', '', trasa.popis));
    if (trasa.data.features.length > 1) detail.append(tabulkaDni(trasa));
    const nejvyssi = trasa.data.properties.nejvyssi_bod;
    if (nejvyssi) detail.append(prvek('p', '', `Nejvyšší bod: ${hodnota(nejvyssi.vyska_m, 'm n. m.')}`));
    const ukazat = tlacitko('ukazat', 'Zobrazit na mapě');
    ukazat.addEventListener('click', () => volani.ukazat(trasa.id));
    detail.append(ukazat, prvek('p', 'priprava', 'Článek na blogu: v přípravě'), prvek('p', 'priprava', 'Spoje: v přípravě'));

    return { element: prvek('li', 'trasa', hlavicka, detail), hlavicka, detail };
}

/** Detail vybrané trasy na desktopu. */
function obsahDetailu(trasa, katalog, zpet) {
    const typ = katalog.typy.find((t) => t.id === trasa.typ);
    const obtiznost = katalog.obtiznosti.find((o) => o.id === trasa.obtiznost);

    const vsechny = tlacitko('vsechny', '← Všechny trasy');
    const zavrit = tlacitko('zavrit-detail', '×');
    zavrit.setAttribute('aria-label', 'Zavřít detail trasy');
    [vsechny, zavrit].forEach((t) => t.addEventListener('click', zpet));

    const nazev = prvek('h2', '', trasa.nazev);
    nazev.id = 'detail-nazev';
    const udaj = (popis, h) => prvek('div', '', prvek('dt', '', popis), prvek('dd', '', h));

    return [
        prvek('div', 'detail-lista', vsechny, zavrit),
        nazev,
        prvek('p', 'detail-typ', `${typ.popisek} · ${obtiznost.popisek}`),
        ...(trasa.demo ? [prvek('p', 'stitek', 'ukázka – není skutečná trasa')] : []),
        prvek('dl', '',
            udaj('Délka', hodnota(trasa.delka_km, 'km', 1)),
            udaj('Stoupání', hodnota(trasa.stoupani_m, 'm')),
            udaj('Klesání', hodnota(trasa.klesani_m, 'm')),
            udaj('Čas chůze', hodnota(trasa.cas_h, 'h'))),
        prvek('p', '', trasa.popis),
        ...(trasa.data.features.length > 1 ? [tabulkaDni(trasa)] : []),
        prvek('p', 'priprava', 'Spoje: v přípravě'),
        prvek('p', 'priprava', 'Článek na blogu (v přípravě)'),
    ];
}

function tabulkaDni(trasa) {
    const radek = (znacka, hodnoty) => prvek('tr', '', ...hodnoty.map((h, i) => {
        const bunka = prvek(i ? znacka : 'th', '', h);
        if (bunka.tagName === 'TH') bunka.scope = znacka === 'th' ? 'col' : 'row';
        return bunka;
    }));
    const cisla = (popis, km, nahoru, dolu) => radek('td', [
        popis, hodnota(km, 'km', 1), `↑${hodnota(nahoru, 'm')}`, `↓${hodnota(dolu, 'm')}`,
    ]);
    return prvek('table', '',
        prvek('tbody', '', ...trasa.data.features.map(({ properties: d }) => (
            cisla(`Den ${d.den}`, d.km, d.stoupani_m, d.klesani_m)))),
        prvek('tfoot', '', cisla('Celkem', trasa.delka_km, trasa.stoupani_m, trasa.klesani_m)));
}
