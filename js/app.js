// Propojuje mapu, trasy a panel. Stav je na jednom místě, zbytek se podle něj překreslí.
import { stylNacten } from './map.js';
import { letNaPrehled, letNaTrasu, nastavOkraje, uvodniPohled } from './kamera.js';
import { nactiTrasy, pridejTrasy } from './trasy.js';
import { vytvorPanel } from './panel.js';
import { vytvorList } from './list.js';
import { sledujHistorii } from './historie.js';
import { vytvorStitky } from './stitky.js';
import { pridejTlacitko3D } from './naklon.js';

const mobil = window.matchMedia('(max-width: 699px)');
const panelPrvek = document.querySelector('.panel');
const filtrPanel = panelPrvek.querySelector('.filtr-panel');

// Všechno, co leží nad mapou a nemá to zakrýt štítky tras ani záběr.
const NAD_MAPOU = '.prehled, .mapy-logo, .maplibregl-ctrl-group, .maplibregl-ctrl-attrib';
let prekazky = [];
let zavrenyPanel = panelPrvek.getBoundingClientRect(); // celkový pohled počítá se zavřeným panelem, i když je zrovna otevřený
let poZmereni = () => {};

/** Kolik px dole zabírá na mobilu panel; nad ním jsou logo a atribuce. */
function vyskaDole() {
    const { list } = document.body.dataset;
    if (list === 'skryty') return panelPrvek.querySelector('.vratit').offsetHeight + 24;
    if (list) return parseFloat(document.body.style.getPropertyValue('--vyska-maleho')) || 0;
    return panelPrvek.matches('.filtry-otevrene') ? filtrPanel.offsetHeight : 0;
}

function zmerPrekazky() {
    const dole = mobil.matches ? vyskaDole() : 0;
    document.body.style.setProperty('--dole', `${dole}px`);

    const panel = panelPrvek.getBoundingClientRect();
    const ostatni = [...document.querySelectorAll(NAD_MAPOU)]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => r.width > 0);
    if (!panelPrvek.matches('.filtry-otevrene, .s-detailem')) zavrenyPanel = panel;
    prekazky = [panel, ...ostatni];
    if (dole) prekazky.push({ left: 0, right: innerWidth, top: innerHeight - dole, bottom: innerHeight });
    return ostatni;
}

nastavOkraje({
    trasa() {
        const ostatni = zmerPrekazky();
        if (!mobil.matches) {
            const left = panelPrvek.offsetLeft + panelPrvek.offsetWidth + 40;
            return { moznosti: [{ top: 70, right: 70, bottom: 50, left }], prekazky: [] };
        }
        // Nahoře je místo na popisky značek, dole na menší panel s logem a atribucí.
        const atribuce = Math.max(...ostatni.map((r) => innerHeight - vyskaDole() - r.top).filter((v) => v < 100));
        const kraj = { top: 90, right: 24, bottom: vyskaDole() + atribuce + 12, left: 24 };
        return { moznosti: [kraj, { ...kraj, right: 74 }], prekazky: ostatni };
    },
    prehled() {
        const ostatni = zmerPrekazky();
        const okraj = mobil.matches ? 4 : 20;
        const kraj = { top: okraj, right: okraj, bottom: okraj, left: okraj };
        // Celá plocha, nebo v nízkém okně jen místo vedle panelu.
        return {
            moznosti: [kraj, { ...kraj, left: zavrenyPanel.right + 20 }],
            prekazky: [zavrenyPanel, ...ostatni],
        };
    },
});

async function spust() {
    const katalog = await nactiTrasy();
    const stav = { typ: null, obtiznost: null, vybrana: null };
    let prekresliMapu = () => {};
    let prekresliStitky = () => {};
    let srovnejHistorii = () => {};

    const poZmene = () => {
        zmerPrekazky();
        poZmereni();
        srovnejHistorii();
    };
    const list = vytvorList(panelPrvek, poZmene);
    const panel = vytvorPanel(katalog, {
        filtr(filtr) {
            Object.assign(stav, filtr);
            prekresli();
        },
        prepnutyFiltry: poZmene,
        prehled: zpetNaPrehled,
    });
    pridejTlacitko3D();

    const hlidac = new ResizeObserver(() => {
        list.zmer();
        zmerPrekazky();
        poZmereni();
    });
    [document.body, panelPrvek, filtrPanel, ...document.querySelectorAll(NAD_MAPOU)].forEach((e) => hlidac.observe(e));

    function prekresli() {
        const viditelne = katalog.trasy.filter((t) => (
            (!stav.typ || t.typ === stav.typ) && (!stav.obtiznost || t.obtiznost === stav.obtiznost)));
        // Trasa, která vypadla z filtru, už není vybraná.
        const vybrana = viditelne.find((t) => t.id === stav.vybrana);
        stav.vybrana = vybrana?.id ?? null;
        panel.prekresli({ viditelne, vybrana });
        prekresliMapu({ viditelne, vybrana });
        zmerPrekazky();
        prekresliStitky(vybrana ? [] : viditelne, mobil.matches);
    }

    function vyber(id) {
        const trasa = katalog.trasy.find((t) => t.id === id);
        stav.vybrana = id;
        prekresli();
        list.otevri(trasa);
        panel.prepniFiltry(false);
        panel.zamerDetail();
        letNaTrasu(trasa.body);
    }

    function zpetNaPrehled() {
        stav.vybrana = null;
        list.nastav(null);
        panel.prepniFiltry(false);
        prekresli();
        panel.zamerFiltr();
        letNaPrehled();
    }

    /** Vrátí stránku do stavu z historie prohlížeče (tlačítka Zpět a Vpřed). */
    function obnov(ulozeny) {
        const trasa = katalog.trasy.find((t) => t.id === ulozeny.vybrana);
        if (trasa) {
            if (stav.vybrana !== trasa.id) vyber(trasa.id);
            // Vytažený panel má vlastní záznam, o krok níž je vždycky menší.
            if (mobil.matches) list.nastav(ulozeny.hloubka < 2 && ulozeny.list === 'vytazeny' ? 'maly' : ulozeny.list);
        } else if (stav.vybrana) {
            zpetNaPrehled();
        }
        if (!trasa && Boolean(ulozeny.filtry) !== panel.jsouFiltryOtevrene()) panel.prepniFiltry(Boolean(ulozeny.filtry));
    }

    document.querySelector('.prehled').addEventListener('click', zpetNaPrehled);
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (stav.vybrana && mobil.matches && list.stav() === 'vytazeny') list.nastav('maly');
        else if (stav.vybrana) zpetNaPrehled();
        else if (panel.jsouFiltryOtevrene()) panel.zavriFiltry();
    });
    mobil.addEventListener('change', () => {
        prekresli();
        srovnejHistorii();
    });

    prekresli();
    await Promise.all([stylNacten, document.fonts.ready]);
    uvodniPohled();
    prekresliMapu = pridejTrasy(katalog.trasy, vyber);
    const stitky = vytvorStitky(katalog, vyber, () => prekazky);
    prekresliStitky = stitky.prekresli;
    poZmereni = stitky.rozmisti;
    prekresli();

    srovnejHistorii = sledujHistorii(() => {
        const ulozeny = { vybrana: stav.vybrana, list: list.stav(), filtry: panel.jsouFiltryOtevrene() };
        if (stav.vybrana) return { ...ulozeny, hloubka: mobil.matches && ulozeny.list === 'vytazeny' ? 2 : 1 };
        return { ...ulozeny, hloubka: ulozeny.filtry ? 1 : 0 };
    }, obnov);
}

spust().catch((chyba) => {
    console.error(chyba);
    panelPrvek.classList.add('chyba');
    panelPrvek.querySelector('.pocet').textContent = 'Trasy se nepodařilo načíst.';
});
