// Propojuje mapu, trasy a panel. Stav je na jednom místě, zbytek se podle něj překreslí.
import { stylNacten } from './map.js';
import { letNaPrehled, letNaTrasu, nastavOkraje, uvodniPohled } from './kamera.js';
import { nactiTrasy, pridejTrasy } from './trasy.js';
import { vytvorPanel } from './panel.js';

const mobil = window.matchMedia('(max-width: 699px)');
const panelPrvek = document.querySelector('.panel');

// Panel zakrývá část mapy: záběry se počítají do zbytku a atribuce se posune nad něj.
nastavOkraje(() => (mobil.matches
    ? { top: 70, right: 24, bottom: panelPrvek.offsetHeight + 60, left: 24 }
    : { top: 70, right: 70, bottom: 50, left: panelPrvek.offsetLeft + panelPrvek.offsetWidth + 40 }));
new ResizeObserver(() => {
    document.body.style.setProperty('--vyska-panelu', `${panelPrvek.offsetHeight}px`);
}).observe(panelPrvek);

async function spust() {
    const katalog = await nactiTrasy();
    const najdi = (id) => katalog.trasy.find((t) => t.id === id);
    const stav = { typ: null, obtiznost: null, vybrana: null, rozbalena: null };
    let prekresliMapu = () => {};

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
    });

    function prekresli() {
        const viditelne = katalog.trasy.filter((t) => (
            (!stav.typ || t.typ === stav.typ) && (!stav.obtiznost || t.obtiznost === stav.obtiznost)));
        // Trasa, která vypadla z filtru, už není vybraná.
        if (!viditelne.some((t) => t.id === stav.vybrana)) stav.vybrana = null;
        if (!viditelne.some((t) => t.id === stav.rozbalena)) stav.rozbalena = null;
        panel.prekresli({ viditelne, rozbalena: stav.rozbalena });
        prekresliMapu({ viditelne, vybrana: najdi(stav.vybrana) });
    }

    function vyber(id) {
        stav.vybrana = id;
        stav.rozbalena = id;
        prekresli();
        letNaTrasu(najdi(id).body);
    }

    document.querySelector('.prehled').addEventListener('click', () => {
        stav.vybrana = null;
        stav.rozbalena = null;
        prekresli();
        letNaPrehled();
    });

    prekresli();
    await Promise.all([stylNacten, document.fonts.ready]);
    uvodniPohled();
    prekresliMapu = pridejTrasy(katalog.trasy, (id) => {
        panel.prepniSeznam(false);
        vyber(id);
        panel.ukazKartu(id);
    });
    prekresli();
}

spust().catch((chyba) => {
    console.error(chyba);
    panelPrvek.querySelector('.pocet').textContent = 'Trasy se nepodařilo načíst.';
});
