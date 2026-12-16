// Výpočet záběrů a pohyby kamery.
import { map, nastavNejmensiZoom, OBLAST } from './map.js';

const PREHLED = { pitch: 50, bearing: -12 };
const DRIFT = { stupneZaS: 1, dojezd: 2, snimkuZaS: 30 }; // délka je v js/config.js
const ODSTUP = 16; // mezera v px mezi oblastí a panelem nebo ovládáním v celkovém pohledu
const ZDROJE_DLAZDIC = ['mapy', 'teren', 'stinovani'];

let okrajeTrasy = () => ({ top: 0, right: 0, bottom: 0, left: 0 });
let okrajePrehledu = () => [okrajeTrasy()];
let prekazkyPrehledu = () => [];

/**
 * Nastaví funkce, které vracejí odsazení záběru od krajů (panel, ovládání). Pro celkový pohled
 * jich je víc na výběr a k nim obdélníky, kterým se má vyhnout.
 */
export function nastavOkraje({ trasa, prehled, prekazky }) {
    okrajeTrasy = trasa;
    okrajePrehledu = prehled;
    prekazkyPrehledu = prekazky;
}

/**
 * Najde záběr, do kterého se vejdou všechny body i při náklonu. Vestavěné
 * fitBounds náklon nepočítá a u šikmého pohledu část trasy usekne.
 */
function zaber(body, { pitch, bearing, padding, prekazky = [], maxZoom = 14 }) {
    const { clientWidth: sirka, clientHeight: vyska } = map.getContainer();
    const volnaSirka = Math.max(sirka - padding.left - padding.right, 80);
    const volnaVyska = Math.max(vyska - padding.top - padding.bottom, 80);

    const rad = Math.PI / 180;
    const [sinB, cosB] = [Math.sin(bearing * rad), Math.cos(bearing * rad)];
    const [sinP, cosP] = [Math.sin(pitch * rad), Math.cos(pitch * rad)];
    const kamera = vyska / 2 / Math.tan((map.getVerticalFieldOfView() / 2) * rad);

    // Souřadnice ve světě o velikosti 512 px, otočené podle směru pohledu.
    const otocene = body.map(([lng, lat]) => {
        const x = ((lng + 180) / 360) * 512;
        const y = (0.5 - Math.asinh(Math.tan(lat * rad)) / (2 * Math.PI)) * 512;
        return [x * cosB + y * sinB, -x * sinB + y * cosB];
    });
    const jeVPrekazce = (x, y) => prekazky.some((p) => (
        x > p.left - ODSTUP && x < p.right + ODSTUP && y > p.top - ODSTUP && y < p.bottom + ODSTUP));
    const stredRozsahu = (h) => (Math.min(...h) + Math.max(...h)) / 2;
    const rozsah = (h) => Math.max(...h) - Math.min(...h);

    // Pro daný zoom posouvá střed, dokud nejsou body uprostřed; vrátí null, když se nevejdou.
    function zkus(zoom) {
        const meritko = 2 ** zoom;
        let sx = stredRozsahu(otocene.map((b) => b[0]));
        let sy = stredRozsahu(otocene.map((b) => b[1]));
        let naObrazovce;
        for (let i = 0; i < 12; i++) {
            naObrazovce = otocene.map(([x, y]) => {
                const dy = (y - sy) * meritko;
                const hloubka = kamera - dy * sinP;
                if (hloubka <= 0) return null; // bod je za kamerou
                return [((x - sx) * meritko * kamera) / hloubka, (dy * cosP * kamera) / hloubka];
            });
            if (naObrazovce.includes(null)) return null;
            sx += stredRozsahu(naObrazovce.map((b) => b[0])) / meritko;
            sy += stredRozsahu(naObrazovce.map((b) => b[1])) / cosP / meritko;
        }
        const vejdeSe = rozsah(naObrazovce.map((b) => b[0])) <= volnaSirka
            && rozsah(naObrazovce.map((b) => b[1])) <= volnaVyska
            && !naObrazovce.some(([x, y]) => jeVPrekazce(
                padding.left + volnaSirka / 2 + x,
                padding.top + volnaVyska / 2 + y,
            ));
        return vejdeSe ? [sx, sy] : null;
    }

    let [od, po] = [5, maxZoom];
    for (let i = 0; i < 20; i++) {
        const pul = (od + po) / 2;
        if (zkus(pul)) od = pul;
        else po = pul;
    }
    const [sx, sy] = zkus(od);
    const x = sx * cosB - sy * sinB;
    const y = sx * sinB + sy * cosB;
    return {
        center: [(x / 512) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 512))) / rad],
        zoom: od,
        pitch,
        bearing,
        padding,
    };
}

function zaberPrehledu() {
    const prekazky = prekazkyPrehledu();
    const prehled = okrajePrehledu()
        .map((padding) => zaber(OBLAST, { ...PREHLED, padding, prekazky }))
        .reduce((a, b) => (b.zoom > a.zoom ? b : a)); // ten, kde je oblast největší
    nastavNejmensiZoom(prehled.zoom); // dál než na celou oblast se oddálit nedá
    return prehled;
}

export function letNaTrasu(body) {
    ukonciUvod();
    map.flyTo({ ...zaber(body, { pitch: 60, bearing: 0, padding: okrajeTrasy() }), maxDuration: 3500 });
}

export function letNaPrehled() {
    ukonciUvod();
    map.flyTo({ ...zaberPrehledu(), maxDuration: 3500 });
}

/**
 * Pozastaví nebo obnoví výběr dlaždic. Otáčení kolem středu by jinak stahovalo další,
 * protože MapLibre je vybírá podle směru pohledu. Není to veřejné API, proto ty otazníky:
 * kdyby v nové verzi zmizelo, drift poběží dál, jen stáhne pár dlaždic navíc.
 */
function dlazdice(akce) {
    ZDROJE_DLAZDIC.forEach((id) => map.style?.tileManagers?.[id]?.[akce]?.());
}

let zastavDrift = () => {};
let ukonciUvod = () => {};

/** Úvodní záběr s krátkým pomalým otáčením, které se po zastavení už nevrátí. */
export function uvodniPohled() {
    let uvod = true; // uživatel ještě do ničeho nezasáhl
    map.jumpTo(zaberPrehledu());

    const udalosti = ['pointerdown', 'touchstart', 'wheel', 'click', 'keydown'];
    ukonciUvod = () => {
        if (!uvod) return;
        uvod = false;
        zastavDrift();
        udalosti.forEach((u) => window.removeEventListener(u, ukonciUvod, true));
        dlazdice('resume');
        map.triggerRepaint();
    };
    udalosti.forEach((u) => window.addEventListener(u, ukonciUvod, { capture: true, passive: true }));

    map.on('resize', () => {
        const prehled = zaberPrehledu();
        if (!uvod) return;
        zastavDrift();
        dlazdice('resume');
        map.jumpTo({ ...prehled, bearing: map.getBearing() });
    });

    spustDrift();
}

function spustDrift() {
    const omezenyPohyb = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (omezenyPohyb || navigator.connection?.saveData || document.hidden) return;

    const mobil = window.matchMedia('(max-width: 699px)').matches;
    const plneS = mobil ? DRIFT_MAX_MOBIL_S : DRIFT_MAX_S;
    const { stupneZaS, dojezd, snimkuZaS } = DRIFT;
    const rozestup = 1000 / snimkuZaS - 4; // rezerva, aby nevypadl snímek kvůli zaokrouhlení
    let snimek;
    let zacatek;
    let posledni = -Infinity;

    function krok(cas) {
        zacatek ??= cas;
        const t = (cas - zacatek) / 1000;
        if (cas - posledni >= rozestup) {
            posledni = cas;
            // Nejdřív stálá rychlost, v dojezdu klesá rovnoměrně k nule.
            const d = Math.min(Math.max(t - plneS, 0), dojezd);
            const uhel = stupneZaS * (Math.min(t, plneS) + d - (d * d) / (2 * dojezd));
            map.setBearing(PREHLED.bearing + uhel);
        }
        if (t < plneS + dojezd) snimek = requestAnimationFrame(krok);
        else zastavDrift();
    }

    function spust() {
        dlazdice('pause');
        snimek = requestAnimationFrame(krok);
    }

    const priSkryti = () => { if (document.hidden) zastavDrift(); };
    document.addEventListener('visibilitychange', priSkryti);
    map.once('idle', spust); // až je mapa poprvé celá vykreslená

    zastavDrift = () => {
        cancelAnimationFrame(snimek);
        map.off('idle', spust);
        document.removeEventListener('visibilitychange', priSkryti);
        zastavDrift = () => {};
    };
}
