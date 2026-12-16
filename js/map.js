import * as maplibregl from 'https://cdn.jsdelivr.net/npm/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';

const TERRARIUM = {
    type: 'raster-dem',
    tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
    encoding: 'terrarium',
    tileSize: 256,
    maxzoom: 15,
    attribution: 'Terén: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank">Terrain Tiles</a> (EU-DEM – Copernicus, SRTM – USGS)',
};

const map = new maplibregl.Map({
    container: 'map',
    center: [18.447, 49.546], // Lysá hora
    zoom: 11,
    minZoom: 9,
    maxBounds: [[17.95, 49.16], [18.95, 49.80]], // Beskydy včetně Javorníků
    pitch: 65,
    maxPitch: 78, // výchozí maximum je 60
    bearing: -20,
    style: {
        version: 8,
        sources: {
            mapy: {
                type: 'raster',
                tiles: [`https://api.mapy.cz/v1/maptiles/outdoor/256@2x/{z}/{x}/{y}?apikey=${MAPY_CZ_API_KEY}`],
                tileSize: 256,
                maxzoom: 19,
                attribution: '<a href="https://api.mapy.cz/copyright" target="_blank">© Seznam.cz a.s. a další</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap</a>',
            },
            // MapLibre doporučuje pro terén a stínování oddělené zdroje.
            teren: TERRARIUM,
            stinovani: TERRARIUM,
        },
        layers: [
            { id: 'mapy', type: 'raster', source: 'mapy' },
            {
                id: 'stinovani',
                type: 'hillshade',
                source: 'stinovani',
                paint: { 'hillshade-exaggeration': 0.2 },
            },
        ],
        terrain: { source: 'teren', exaggeration: 1.4 },
    },
});

// Obloha a mlha v papírovém odstínu: krajina za hranicí oblasti se ztrácí k obzoru.
map.once('style.load', () => {
    map.setSky({
        'sky-color': '#f6f3ec',
        'horizon-color': '#efeadf',
        'fog-color': '#efeadf',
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
