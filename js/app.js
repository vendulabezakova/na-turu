// Propojuje mapu, trasy a panel. Stav je na jednom místě, zbytek se podle něj překreslí.
import { stylNacten } from './map.js';
import { letNaPrehled, letNaTrasu, nastavOkraje, uvodniPohled } from './kamera.js';
import { nactiTrasy, pridejTrasy } from './trasy.js';
import { vytvorPanel } from './panel.js';
import { vytvorStitky } from './stitky.js';

const mobil = window.matchMedia('(max-width: 699px)');
const panelPrvek = document.querySelector('.panel');

// Všechno, co leží nad mapou a nemá to zakrýt štítky tras ani celkový pohled.
const NAD_MAPOU = '.prehled, .mapy-logo, .maplibregl-ctrl-group, .maplibregl-ctrl-attrib';
let prekazky = [];
let zavrenyPanel = panelPrvek.getBoundingClientRect(); // celkový pohled počítá se zavřeným panelem, i když je zrovna otevřený
let poZmereni = () => {};

function zmerPrekazky() {
    const panel = panelPrvek.getBoundingClientRect();
    const ostatni = [...document.querySelectorAll(NAD_MAPOU)].map((e) => e.getBoundingClientRect());
    if (!panelPrvek.matches('.filtry-otevrene, .s-detailem')) zavrenyPanel = panel;
    prekazky = [panel, ...ostatni];
    return [zavrenyPanel, ...ostatni];
}

// Na mobilu je panel dole a záběry se počítají do zbytku. Na desktopu je v přehledu jen v rohu,
// u vybrané trasy se počítá s celým levým krajem.
const okrajeMobil = () => ({ top: 70, right: 24, bottom: panelPrvek.offsetHeight + 60, left: 24 });
nastavOkraje({
    trasa: () => (mobil.matches
        ? okrajeMobil()
        : { top: 70, right: 70, bottom: 50, left: panelPrvek.offsetLeft + panelPrvek.offsetWidth + 40 }),
    prekazky: () => (mobil.matches ? [] : zmerPrekazky()),
    prehled() {
        if (mobil.matches) return [okrajeMobil()];
        const kraj = { top: 20, right: 20, bottom: 20, left: 20 };
        // Celá plocha, nebo v nízkém okně jen místo vedle panelu.
        return [kraj, { ...kraj, left: zavrenyPanel.right + 20 }];
    },
});

const hlidac = new ResizeObserver(() => {
    document.body.style.setProperty('--vyska-panelu', `${panelPrvek.offsetHeight}px`);
    zmerPrekazky();
    poZmereni();
});
[document.body, panelPrvek, ...document.querySelectorAll(NAD_MAPOU)].forEach((e) => hlidac.observe(e));

async function spust() {
    const katalog = await nactiTrasy();
    const najdi = (id) => katalog.trasy.find((t) => t.id === id);
    const stav = { typ: null, obtiznost: null, vybrana: null, rozbalena: null };
    let prekresliMapu = () => {};
    let prekresliStitky = () => {};

    const panel = vytvorPanel(katalog, {
        filtr(filtr) {
            Object.assign(stav, filtr);
            prekresli();
        },
        karta(id) {
            if (stav.rozbalena === id) {
                stav.rozbalena = null;
                prekresli();
            } else {
                vyber(id);
            }
        },
        ukazat(id) {
            if (mobil.matches) panel.prepniSeznam(true); // ať je z mapy vidět co nejvíc
            vyber(id);
        },
        prehled: zpetNaPrehled,
    });

    function prekresli() {
        const viditelne = katalog.trasy.filter((t) => (
            (!stav.typ || t.typ === stav.typ) && (!stav.obtiznost || t.obtiznost === stav.obtiznost)));
        // Trasa, která vypadla z filtru, už není vybraná.
        if (!viditelne.some((t) => t.id === stav.vybrana)) stav.vybrana = null;
        if (!viditelne.some((t) => t.id === stav.rozbalena)) stav.rozbalena = null;
        const vybrana = najdi(stav.vybrana);
        panel.prekresli({ viditelne, rozbalena: stav.rozbalena, vDetailu: mobil.matches ? undefined : vybrana });
        prekresliMapu({ viditelne, vybrana, barevne: !mobil.matches });
        zmerPrekazky();
        prekresliStitky(vybrana || mobil.matches ? [] : viditelne); // na mobilu je místo nich seznam
    }

    function vyber(id) {
        stav.vybrana = id;
        stav.rozbalena = id;
        prekresli();
        if (!mobil.matches) panel.zamerDetail();
        letNaTrasu(najdi(id).body);
    }

    function zpetNaPrehled() {
        stav.vybrana = null;
        stav.rozbalena = null;
        panel.prepniFiltry(false);
        prekresli();
        if (!mobil.matches) panel.zamerFiltr();
        letNaPrehled();
    }

    document.querySelector('.prehled').addEventListener('click', zpetNaPrehled);
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || mobil.matches) return;
        if (stav.vybrana) zpetNaPrehled();
        else if (panel.jsouFiltryOtevrene()) panel.zavriFiltry();
    });
    mobil.addEventListener('change', () => prekresli());

    prekresli();
    await Promise.all([stylNacten, document.fonts.ready]);
    uvodniPohled();
    const vyberVMape = (id) => {
        panel.prepniSeznam(false);
        vyber(id);
        panel.ukazKartu(id);
    };
    prekresliMapu = pridejTrasy(katalog.trasy, vyberVMape);
    const stitky = vytvorStitky(katalog, vyberVMape, () => prekazky);
    prekresliStitky = stitky.prekresli;
    poZmereni = stitky.rozmisti;
    prekresli();
}

spust().catch((chyba) => {
    console.error(chyba);
    panelPrvek.classList.add('chyba');
    panelPrvek.querySelector('.pocet').textContent = 'Trasy se nepodařilo načíst.';
});
