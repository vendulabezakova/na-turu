// Trasy v mapě: čáry, značky a klikání. Data jsou v data/trasy/trasy.json.
import * as maplibregl from 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { map } from './map.js';

const SEDA = '#8c8570';

async function nactiJson(url) {
    // Prohlížeč se zeptá, jestli se soubor nezměnil, ať nezůstane u starých dat.
    const odpoved = await fetch(url, { cache: 'no-cache' });
    if (!odpoved.ok) throw new Error(`${url}: ${odpoved.status}`);
    return odpoved.json();
}

/** Načte seznam tras a ke každé její GeoJSON (trasa.data) a body čáry (trasa.body). */
export async function nactiTrasy() {
    const katalog = await nactiJson('data/trasy/trasy.json');
    await Promise.all(katalog.trasy.map(async (trasa) => {
        trasa.data = await nactiJson(trasa.geojson);
        trasa.body = trasa.data.features.flatMap((f) => f.geometry.coordinates);
    }));
    return katalog;
}

/** Přidá trasy do mapy. Vrací funkci, která je překreslí podle filtru a výběru. */
export function pridejTrasy(trasy, priKliku) {
    map.addSource('trasy', {
        type: 'geojson',
        data: {
            type: 'FeatureCollection',
            features: trasy.flatMap((trasa) => trasa.data.features.map((f) => ({
                type: 'Feature',
                properties: { trasa: trasa.id, barva: trasa.barva },
                geometry: f.geometry,
            }))),
        },
    });

    const sirka = (...hodnoty) => [
        'interpolate', ['linear'], ['zoom'], 8, hodnoty[0], 12, hodnoty[1], 16, hodnoty[2],
    ];
    const pridej = (id, paint) => map.addLayer({
        id,
        type: 'line',
        source: 'trasy',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint,
    }, 'prekryv-0'); // pod překryv

    // Čáry na zeleném podkladu zanikají, proto mají pod sebou světlý lem.
    pridej('trasy-ostatni-okraj', { 'line-color': '#ffffff', 'line-width': sirka(8, 8, 11) });
    pridej('trasy-ostatni', { 'line-color': ['get', 'barva'], 'line-width': sirka(4, 4, 6) });
    pridej('trasa-okraj', { 'line-color': '#ffffff', 'line-width': sirka(7, 11, 20) });
    pridej('trasa', { 'line-color': ['get', 'barva'], 'line-width': sirka(4, 7, 13) });
    // Neviditelná širší čára, aby se trasa dala trefit prstem.
    pridej('trasy-klik', { 'line-width': 28, 'line-opacity': 0 });

    map.on('click', 'trasy-klik', (e) => priKliku(e.features[0].properties.trasa));
    map.on('mouseenter', 'trasy-klik', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'trasy-klik', () => { map.getCanvas().style.cursor = ''; });

    let znacky = [];

    return function prekresli({ viditelne, vybrana, barevne }) {
        const vFiltru = ['in', ['get', 'trasa'], ['literal', viditelne.map((t) => t.id)]];
        const jeVybrana = ['==', ['get', 'trasa'], vybrana?.id ?? ''];
        // Barevné trasy (desktop) jsou v přehledu plné a vedle vybrané zeslábnou, jinak jsou šedé.
        const [krytiOkraje, krytiCary] = !barevne ? [0.8, 0.5] : vybrana ? [0.35, 0.35] : [1, 1];
        map.setPaintProperty('trasy-ostatni', 'line-color', barevne ? ['get', 'barva'] : SEDA);
        for (const [vrstva, kryti] of [['trasy-ostatni-okraj', krytiOkraje], ['trasy-ostatni', krytiCary]]) {
            map.setFilter(vrstva, ['!', jeVybrana]);
            map.setPaintProperty(vrstva, 'line-opacity', ['case', vFiltru, kryti, 0.1]);
        }
        map.setFilter('trasa-okraj', jeVybrana);
        map.setFilter('trasa', jeVybrana);
        map.setFilter('trasy-klik', vFiltru);

        znacky.forEach((z) => z.remove());
        znacky = vybrana ? vytvorZnacky(vybrana, priKliku) : [];
    };
}

function vytvorZnacky(trasa, priKliku) {
    const { start, nocleh, cil } = trasa.data.properties;
    const okruh = String(start.poloha) === String(cil.poloha);
    const mista = okruh
        ? [['Start a cíl', start]]
        : [['Start', start], ['Nocleh', nocleh], ['Cíl', cil]].filter(([, misto]) => misto);

    return mista.map(([popis, misto]) => {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = 'znacka';
        element.style.setProperty('--barva', trasa.barva);
        element.textContent = popis;
        element.addEventListener('click', (e) => {
            e.stopPropagation(); // ať klik nedostane i čára pod značkou
            priKliku(trasa.id);
        });
        const znacka = new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat(misto.poloha).addTo(map);
        // Marker si nastavuje vlastní aria-label, proto až po něm.
        element.title = misto.nazev;
        element.setAttribute('aria-label', `${popis}: ${misto.nazev}`);
        return znacka;
    });
}
