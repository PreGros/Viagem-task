'use strict';

/**
 * Mapa parcel okresu Jičín.
 *
 * Mapa s rastrovým podkladem OpenStreetMap, hranice katastrálních území z vlastního API nad podkladem OSM
 */

const CONFIG = {
    center: [15.3515, 50.4366], // Jičín
    zoom: 13,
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

// --- vrstvy

function addLayers() {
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

// --- UI

function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle('error', isError);
}
