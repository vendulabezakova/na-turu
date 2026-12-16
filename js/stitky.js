// Štítky s názvy tras v přehledu. Každý je Marker ukotvený na trase: linka vede z kotvy
// k obdélníku a obdélník se při pohybu mapy posune, kdyby měl něco zakrýt.
import * as maplibregl from 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { map } from './map.js';
import { hodnota, prvek, tlacitko } from './prvky.js';

const MEZERA = 8; // nejmenší odstup obdélníku od všeho ostatního v px
const NAVRAT = 12; // o kolik víc místa musí být, aby se štítek vrátil na místo z trasy.json
const POSUN = [0, -90]; // když trasa nemá v trasy.json vlastní stitek_posun

// Náhradní místa pro střed obdélníku: kruhy kolem kotvy.
const NAHRADNI = [];
for (let r = 60; r <= 700; r += 40) {
    for (let uhel = 0; uhel < 360; uhel += 15) {
        const rad = (uhel * Math.PI) / 180;
        NAHRADNI.push([Math.round(r * Math.cos(rad)), Math.round(r * Math.sin(rad))]);
    }
}

/** Bod trasy zhruba v polovině její délky. */
function polovina(body) {
    const useky = body.slice(1).map((b, i) => (
        new maplibregl.LngLat(...body[i].slice(0, 2)).distanceTo(new maplibregl.LngLat(...b.slice(0, 2)))));
    let zbyva = useky.reduce((a, b) => a + b, 0) / 2;
    const i = useky.findIndex((usek) => (zbyva -= usek) <= 0);
    return body[i + 1].slice(0, 2);
}

/** Bod za kamerou by se promítl na nesmyslné místo obrazovky. */
function predKamerou(poloha) {
    const bod = maplibregl.MercatorCoordinate.fromLngLat(poloha);
    const stred = maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
    const svet = 512 * 2 ** map.getZoom();
    const rad = Math.PI / 180;
    const uhel = map.getBearing() * rad;
    const dolu = (-(bod.x - stred.x) * Math.sin(uhel) + (bod.y - stred.y) * Math.cos(uhel)) * svet;
    const kamera = map.getContainer().clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() / 2) * rad);
    return kamera - dolu * Math.sin(map.getPitch() * rad) > kamera * 0.05;
}

const obdelnik = ({ bod, sirka, vyska }, [x, y]) => ({
    left: bod.x + x - sirka / 2,
    right: bod.x + x + sirka / 2,
    top: bod.y + y - vyska / 2,
    bottom: bod.y + y + vyska / 2,
});

const prekryvaSe = (a, b, mezera) => a.left < b.right + mezera && a.right > b.left - mezera
    && a.top < b.bottom + mezera && a.bottom > b.top - mezera;

const jakoObdelnik = ({ x, y }) => ({ left: x, right: x, top: y, bottom: y });

/** Protíná úsečka a–b obdélník? */
function protina(a, b, { left, right, top, bottom }) {
    let [od, po] = [0, 1];
    for (const [start, smer, min, max] of [[a.x, b.x - a.x, left, right], [a.y, b.y - a.y, top, bottom]]) {
        if (smer === 0) {
            if (start < min || start > max) return false;
        } else {
            const [t1, t2] = [(min - start) / smer, (max - start) / smer];
            od = Math.max(od, Math.min(t1, t2));
            po = Math.min(po, Math.max(t1, t2));
        }
    }
    return od <= po;
}

/**
 * Vytvoří štítky. prekazky() vrací obdélníky (panel, ovládání), kterým se mají vyhnout.
 */
export function vytvorStitky(katalog, priKliku, prekazky) {
    const stitky = katalog.trasy.map((trasa) => {
        const typ = katalog.typy.find((t) => t.id === trasa.typ).popisek;
        const delka = hodnota(trasa.delka_km, 'km', 1);

        const tlacitkoStitku = tlacitko('stitek-trasy',
            prvek('span', 'trasa-nazev', trasa.nazev),
            prvek('span', 'stitek-udaje', `${typ} · ${delka}`));
        tlacitkoStitku.setAttribute('aria-label', `${trasa.nazev}, ${typ}, ${delka}. Zobrazit detail trasy`);
        tlacitkoStitku.addEventListener('click', (e) => {
            e.stopPropagation(); // ať klik nedostane i čára pod štítkem
            priKliku(trasa.id);
        });

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const linka = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        svg.setAttribute('aria-hidden', 'true');
        svg.append(linka);

        const element = prvek('div', 'kotva', svg, tlacitkoStitku);
        element.style.setProperty('--barva', trasa.barva);
        const poloha = polovina(trasa.body);
        const marker = new maplibregl.Marker({ element, opacityWhenCovered: '1' }).setLngLat(poloha);
        return { trasa, element, tlacitko: tlacitkoStitku, linka, marker, poloha, chtene: POSUN, posun: POSUN };
    });
    let zobrazene = [];
    let maloMista = false; // na malém displeji záleží na tom, který štítek se umístí první
    let stesnane = false; // některý štítek kříží cizí linku nebo se nevejde

    function zmer(stitek) {
        stitek.sirka = stitek.tlacitko.offsetWidth;
        stitek.vyska = stitek.tlacitko.offsetHeight;
    }

    function umisti(stitek, hotove, kotvy) {
        const { clientWidth, clientHeight } = map.getContainer();
        const zabrane = [...prekazky(), ...hotove.map((h) => h.obdelnik)];
        const volno = (posun, mezera, hezky) => {
            const o = obdelnik(stitek, posun);
            if (o.left < mezera || o.top < mezera
                || o.right > clientWidth - mezera || o.bottom > clientHeight - mezera) return false;
            if (prekryvaSe(o, jakoObdelnik(stitek.bod), mezera)) return false;
            if (zabrane.some((z) => prekryvaSe(o, z, mezera))) return false;
            if (!hezky) return true;
            // Navíc se linky nemají křížit s cizími obdélníky a obdélník nemá zakrýt cizí kotvu.
            const konec = { x: stitek.bod.x + posun[0], y: stitek.bod.y + posun[1] };
            return !kotvy.some((k) => k !== stitek && prekryvaSe(o, jakoObdelnik(k.bod), mezera))
                && !hotove.some((h) => protina(stitek.bod, konec, h.obdelnik) || protina(h.bod, h.konec, o));
        };
        const daleko = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

        if (volno(stitek.chtene, MEZERA + NAVRAT, true)) return stitek.chtene;
        if (volno(stitek.posun, MEZERA, true)) return stitek.posun; // ať štítek zbytečně neposkakuje
        const podleVzdalenosti = NAHRADNI
            .map((n) => [daleko(n, stitek.posun) + daleko(n, stitek.chtene) + Math.hypot(...n), n])
            .sort((a, b) => a[0] - b[0])
            .map(([, n]) => n);
        const hezke = podleVzdalenosti.find((n) => volno(n, MEZERA, true));
        stesnane ||= !hezke;
        return hezke ?? podleVzdalenosti.find((n) => volno(n, MEZERA, false));
    }

    /** Najde místa pro štítky v daném pořadí. Nastaví stesnane. */
    function rozvrhni(poradi, kotvy) {
        stesnane = false;
        const posuny = new Map();
        const hotove = [];
        for (const s of poradi.filter((p) => kotvy.includes(p))) {
            const posun = umisti(s, hotove, kotvy);
            if (!posun) continue;
            const [x, y] = posun;
            posuny.set(s, posun);
            hotove.push({ bod: s.bod, konec: { x: s.bod.x + x, y: s.bod.y + y }, obdelnik: obdelnik(s, posun) });
        }
        return posuny;
    }

    function rozmisti() {
        if (!zobrazene.length) return;
        const { clientWidth, clientHeight } = map.getContainer();
        const kotvy = zobrazene.filter((s) => {
            s.bod = map.project(s.poloha);
            return s.bod.x >= 0 && s.bod.x <= clientWidth && s.bod.y >= 0 && s.bod.y <= clientHeight
                && predKamerou(s.poloha);
        });
        let posuny = rozvrhni(zobrazene, kotvy);
        for (let i = 1; maloMista && stesnane && i < zobrazene.length; i++) {
            const jine = rozvrhni([...zobrazene.slice(i), ...zobrazene.slice(0, i)], kotvy);
            if (!stesnane) posuny = jine;
        }
        for (const s of zobrazene) {
            const posun = posuny.get(s);
            s.element.classList.toggle('mimo', !posun);
            if (!posun) continue;
            s.posun = posun;
            const [x, y] = posun;
            s.tlacitko.style.transform = `translate(${Math.round(x - s.sirka / 2)}px, ${Math.round(y - s.vyska / 2)}px)`;
            s.linka.setAttribute('x2', x);
            s.linka.setAttribute('y2', y);
        }
    }

    // Velikost se změní, až se donačte písmo.
    const hlidac = new ResizeObserver(() => {
        zobrazene.forEach(zmer);
        rozmisti();
    });
    stitky.forEach((s) => hlidac.observe(s.tlacitko));

    ['move', 'moveend', 'terrain', 'idle'].forEach((u) => map.on(u, rozmisti));

    return {
        rozmisti,
        /** Nechá v mapě jen štítky daných tras. Pro malý displej mají v trasy.json vlastní posun. */
        prekresli(trasy, naMobilu) {
            maloMista = naMobilu;
            for (const s of stitky) s.chtene = s.trasa[naMobilu ? 'stitek_posun_mobil' : 'stitek_posun'] ?? POSUN;
            zobrazene = stitky.filter((s) => trasy.includes(s.trasa));
            for (const s of stitky) {
                if (!zobrazene.includes(s)) {
                    s.marker.remove();
                } else if (!s.element.isConnected) {
                    s.marker.addTo(map);
                    s.element.removeAttribute('aria-label'); // Marker přidává obecný, název má tlačítko
                    s.posun = s.chtene;
                    zmer(s);
                }
            }
            rozmisti();
        },
    };
}
