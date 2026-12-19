'use strict';

/**
 * Mapa parcel okresu Jičín.
 *
 * Mapa s rastrovým podkladem OpenStreetMap, hranice katastrálních území z vlastního API nad podkladem OSM
 */

const CONFIG = {
    center: [15.3515, 50.4366], // Jičín
    zoom: 13,
    minParcelZoom: 16,          // zoom kdy se načítají parcely
    parcelLimit: 5000,
    debounceMs: 400,
};

const EMPTY = { type: 'FeatureCollection', features: [] };

const statusEl = document.getElementById('status');

const map = new maplibregl.Map({
    container: 'map',
    center: CONFIG.center,
    zoom: CONFIG.zoom,
    maxZoom: 19,
    attributionControl: {
        customAttribution: 'Katastrální data: <a href="https://cuzk.gov.cz/Predpisy/Podminky-poskytovani-prostor-dat-a-sitovych-sluzeb/Podminky-poskytovani-prostorovych-dat-CUZK.aspx">ČÚZK, 2026</a> (RÚIAN, CC BY 4.0)',
    },
    style: {
        version: 8,
        sources: {
            osm: {
                type: 'raster',
                tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
                tileSize: 256,
                maxzoom: 19,
                attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
            },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
    },
});

map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.addControl(new maplibregl.ScaleControl(), 'bottom-left');

map.on('load', () => {
    addLayers();
    loadCadastralAreas();
});

map.on('moveend', scheduleParcelLoad); // po dokončení pohybu, zavolá scheduleParcelLoad

// --- vrstvy

function addLayers() {
    // Parcely se přidávají první (hranice k.ú. je překryjou)
    map.addSource('parcely', { type: 'geojson', data: EMPTY });
    map.addLayer({
        id: 'parcely-fill',
        type: 'fill',
        source: 'parcely',
        paint: { 'fill-color': '#c8c8c8', 'fill-opacity': 0.45 },
    });
    map.addLayer({
        id: 'parcely-line',
        type: 'line',
        source: 'parcely',
        paint: { 'line-color': '#3d3d3d', 'line-width': 0.6 },
    });

    map.addSource('katastralni-uzemi', { type: 'geojson', data: EMPTY });
    map.addLayer({
        id: 'katastralni-uzemi-line',
        type: 'line',
        source: 'katastralni-uzemi',
        paint: { 'line-color': '#a40e26', 'line-width': 2 },
    });
}

// --- data

async function fetchJson(url, signal) {
    const response = await fetch(url, { signal });
    const body = await response.json().catch(() => null);

    if (!response.ok) {
        const error = new Error(body?.error ?? `HTTP ${response.status}`);
        error.status = response.status;
        throw error;
    }

    return body;
}

async function loadCadastralAreas() {
    try {
        const data = await fetchJson('/api/katastralni-uzemi');
        map.getSource('katastralni-uzemi').setData(data);
        setStatus(`Načteno ${data.features.length} katastrálních území.`);
    } catch (error) {
        setStatus(`Hranice katastrálních území se nepodařilo načíst: ${error.message}`, true);
    }
}

let parcelTimer = null;
let parcelRequest = null;

function scheduleParcelLoad() {
    clearTimeout(parcelTimer);
    parcelTimer = setTimeout(loadParcels, CONFIG.debounceMs);
}

async function loadParcels() {
    parcelRequest?.abort(); // zruší starší požadavek 

    if (map.getZoom() < CONFIG.minParcelZoom) {
        map.getSource('parcely').setData(EMPTY);
        setStatus('Přibližte mapu pro zobrazení hranic parcel.');
        return;
    }

    const bounds = map.getBounds();
    const bbox = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]
        .map((value) => value.toFixed(6))
        .join(',');

    parcelRequest = new AbortController();
    const started = performance.now();

    try {
        const data = await fetchJson(`/api/parcely?bbox=${bbox}`, parcelRequest.signal);
        map.getSource('parcely').setData(data);

        const count = data.features.length;
        const ms = Math.round(performance.now() - started);
        setStatus(count >= CONFIG.parcelLimit
            ? `Zobrazeno prvních ${count} parcel – přibližte mapu (${ms} ms).`
            : `Načteno ${count} parcel za ${ms} ms.`);
    } catch (error) {
        if (error.name === 'AbortError') {
            return;
        }
        setStatus(`Parcely se nepodařilo načíst: ${error.message}`, true);
    }
}

// --- UI

function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle('error', isError);
}
