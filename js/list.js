// Detail trasy na mobilu jako panel zespodu. Má tři stavy: maly, vytazeny a skryty.
// Aktuální je v atributu data-list na <body>, polohu podle něj určuje css/main.css.
import { pridejTah } from './tah.js';

const mobil = window.matchMedia('(max-width: 699px)');
const STAVY = ['vytazeny', 'maly', 'skryty']; // shora dolů
const KROK = 40; // tah aspoň o tolik px přepne na sousední stav
const SVIH = 0.4; // nebo svižné trhnutí, px/ms
const DOBEH_MS = 200; // o kolik se počítá, že by panel po puštění ještě popojel

/** priZmene() se zavolá po každé změně stavu. */
export function vytvorList(panel, priZmene) {
    const detail = panel.querySelector('.detail');
    const vratit = panel.querySelector('.vratit');
    const stav = () => document.body.dataset.list;

    let vyskaMaleho = 0;

    /** Výška menšího stavu: od fotky po odkaz na počasí a etapy, který ve vytaženém stavu není. */
    function zmer() {
        const vice = detail.querySelector('.vice');
        if (!vice || !mobil.matches || stav() === 'vytazeny') return;
        vyskaMaleho = Math.round(vice.getBoundingClientRect().bottom - detail.getBoundingClientRect().top) + 8;
        document.body.style.setProperty('--vyska-maleho', `${vyskaMaleho}px`);
    }

    function nastav(novy) {
        detail.classList.remove('tahne');
        detail.style.transform = '';
        if (novy) document.body.dataset.list = novy;
        else delete document.body.dataset.list;

        const uchyt = detail.querySelector('.uchyt');
        uchyt?.setAttribute('aria-expanded', String(novy === 'vytazeny'));
        uchyt?.setAttribute('aria-label', novy === 'vytazeny' ? 'Zmenšit panel' : 'Vytáhnout panel');
        if (novy !== 'vytazeny') detail.querySelector('.detail-obsah')?.scrollTo(0, 0);
        zmer();
        priZmene();
    }

    const poloha = (s) => {
        const vyska = detail.offsetHeight;
        return { vytazeny: 0, maly: vyska - vyskaMaleho, skryty: vyska }[s];
    };

    pridejTah(detail, {
        uchop: '.detail-hlavicka',
        muze(cil) {
            if (!stav() || !mobil.matches) return {};
            if (stav() === 'maly' || cil.closest('.detail-hlavicka')) return { nahoru: true, dolu: true };
            // Z obsahu jde panel stáhnout, jen když byl na začátku doteku úplně nahoře.
            return { dolu: detail.querySelector('.detail-obsah').scrollTop <= 0 };
        },
        tahne(dy) {
            const y = Math.max(0, poloha(stav()) + dy);
            detail.classList.add('tahne');
            detail.style.transform = `translateY(${y}px)`;
        },
        konec(dy, rychlost) {
            const cil = poloha(stav()) + dy + rychlost * DOBEH_MS;
            let i = STAVY.map((s) => Math.abs(poloha(s) - cil)).reduce((n, v, k, vse) => (v < vse[n] ? k : n), 0);
            const ted = STAVY.indexOf(stav());
            if (i === ted && (Math.abs(dy) >= KROK || Math.abs(rychlost) >= SVIH)) i += Math.sign(dy);
            nastav(STAVY[Math.min(Math.max(i, 0), STAVY.length - 1)]);
        },
        zrus: () => nastav(stav()),
    });

    detail.addEventListener('click', (e) => {
        if (e.target.closest('.skryt')) {
            nastav('skryty');
            vratit.focus({ preventScroll: true });
        } else if (e.target.closest('.uchyt')) {
            nastav(stav() === 'vytazeny' ? 'maly' : 'vytazeny');
        } else if (e.target.closest('.vice')) {
            nastav('vytazeny');
            detail.querySelector('.uchyt').focus({ preventScroll: true }); // odkaz právě zmizel
        }
    });
    panel.querySelector('.prouzek').addEventListener('click', () => nastav('maly'));
    vratit.addEventListener('click', () => {
        nastav('maly');
        detail.querySelector('.uchyt').focus({ preventScroll: true });
    });

    return {
        stav,
        nastav,
        zmer,
        otevri(trasa) {
            vratit.textContent = trasa.nazev;
            nastav('maly');
        },
    };
}
