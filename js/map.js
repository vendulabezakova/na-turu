import * as maplibregl from 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';

const TERRARIUM = {
    type: 'raster-dem',
    tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    encoding: 'terrarium',
    tileSize: 256,
    maxzoom: 15,
    attribution: 'Terén: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Terrain Tiles</a> (EU-DEM – Copernicus, SRTM – USGS)',
};

const PAPIR = '#efeadf'; // barva okolí, oblohy i mlhy; stejná je v css/main.css

// Tvar Beskyd a Javorníků, vytváří ho scripts/vytvor_oblast.py. Každá feature je jedna
// vrstva překryvu: další má okraj o kus uvnitř a nižší krytí, takže se krajina ztrácí postupně.
const oblast = await (await fetch('data/oblast.geojson')).json();
const okrajVrstvy = (vrstva) => vrstva.geometry.coordinates[0];

/** Polygon přes celý svět s dírou ve tvaru vrstvy. */
function prekryv(vrstva) {
    const svet = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
    return {
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [svet, okrajVrstvy(vrstva)] },
    };
}

// Obrys oblasti, kterou má vidět celkový pohled.
export const OBLAST = okrajVrstvy(oblast.features[0]);

// Obdélník kolem oblasti s malou rezervou ve stupních. Hlídá se jen střed mapy, protože
// maxBounds by na mobilu a vedle panelu nedovolily ukázat celou oblast.
const REZERVA = 0.02;
const [delky, sirky] = [0, 1].map((osa) => OBLAST.map((bod) => bod[osa]));
const HRANICE = [
    [Math.min(...delky) - REZERVA, Math.min(...sirky) - REZERVA],
    [Math.max(...delky) + REZERVA, Math.max(...sirky) + REZERVA],
];
let nejmensiZoom = 7;
const omez = (n, min, max) => Math.min(Math.max(n, min), max);

// Největší náklon roste se zoomem: při oddálení 55°, o tři stupně zoomu blíž už 78°.
const NAKLON = { oddaleno: 55, zblizka: 78, behemZoomu: 3 };
const nejvetsiNaklon = (zoom) => NAKLON.oddaleno
    + (NAKLON.zblizka - NAKLON.oddaleno) * omez((zoom - nejmensiZoom) / NAKLON.behemZoomu, 0, 1);

export const map = new maplibregl.Map({
    container: 'map',
    center: [18.45, 49.47], // přesný celkový pohled nastaví app.js podle velikosti displeje
    zoom: 9,
    minZoom: nejmensiZoom,
    transformConstrain: (stred, zoom) => ({
        center: new maplibregl.LngLat(
            omez(stred.lng, HRANICE[0][0], HRANICE[1][0]),
            omez(stred.lat, HRANICE[0][1], HRANICE[1][1]),
        ),
        zoom: omez(zoom, nejmensiZoom, 22),
    }),
    pitch: 50,
    maxPitch: NAKLON.zblizka,
    // Volá se při každém pohybu kamery, i během přeletu.
    transformCameraUpdate: ({ zoom, pitch }) => ({ pitch: Math.min(pitch, nejvetsiNaklon(zoom)) }),
    bearing: -20,
    style: {
        version: 8,
        sources: {
            mapy: {
                type: 'raster',
                tiles: [`https://api.mapy.cz/v1/maptiles/outdoor/256@2x/{z}/{x}/{y}?apikey=${MAPY_CZ_API_KEY}`],
                tileSize: 256,
                maxzoom: 19,
                bounds: HRANICE.flat(), // zbytek zakrývá překryv, dlaždice by se stahovaly zbytečně
                attribution: '<a href="https://api.mapy.cz/copyright" target="_blank">© Seznam.cz a.s. a další</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>',
            },
            // MapLibre doporučuje pro terén a stínování oddělené zdroje.
            teren: TERRARIUM,
            stinovani: TERRARIUM,
            ...Object.fromEntries(oblast.features.map((vrstva, i) => [
                `prekryv-${i}`,
                { type: 'geojson', data: prekryv(vrstva) },
            ])),
        },
        layers: [
            { id: 'pozadi', type: 'background', paint: { 'background-color': PAPIR } },
            { id: 'mapy', type: 'raster', source: 'mapy' },
            {
                id: 'stinovani',
                type: 'hillshade',
                source: 'stinovani',
                paint: { 'hillshade-exaggeration': 0.2 },
            },
            ...oblast.features.map(({ properties: { kryti } }, i) => ({
                id: `prekryv-${i}`,
                type: 'fill',
                source: `prekryv-${i}`,
                paint: { 'fill-color': PAPIR, 'fill-opacity': kryti },
            })),
        ],
        terrain: { source: 'teren', exaggeration: 1.4 },
    },
});

export function nastavNejmensiZoom(zoom) {
    nejmensiZoom = zoom;
    map.setMinZoom(zoom);
}

export const stylNacten = new Promise((hotovo) => map.once('style.load', hotovo));

// Obloha, obzor i mlha mají barvu okolí, aby na horizontu nebyla žádná hrana.
map.once('style.load', () => {
    map.setSky({
        'sky-color': PAPIR,
        'horizon-color': PAPIR,
        'fog-color': PAPIR,
        'sky-horizon-blend': 0.8,
        'horizon-fog-blend': 0.8,
        'fog-ground-blend': 0, // 0 = nejsilnější mlha
        'atmosphere-blend': 0,
    });
});

map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }));

// Logo je povinná součást atribuce Mapy.cz. Je nahoře, protože dole by ho na mobilu překryl text atribuce.
map.addControl({
    onAdd() {
        this.container = document.createElement('div');
        this.container.className = 'maplibregl-ctrl mapy-logo';
        this.container.innerHTML = '<a href="https://mapy.com/" target="_blank"><img src="https://api.mapy.cz/img/api/logo.svg" alt="Mapy.com"></a>';
        return this.container;
    },
    onRemove() {
        this.container.remove();
    },
}, 'top-left');
