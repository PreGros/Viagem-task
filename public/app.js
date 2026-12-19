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
const detailEl = document.getElementById('detail');
const detailTitleEl = document.getElementById('detail-title');
const detailListEl = document.getElementById('detail-list');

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
    loadParcels();
});

map.on('moveend', scheduleParcelLoad); // po dokončení pohybu, zavolá scheduleParcelLoad
map.on('click', (event) => selectParcelAt(event.lngLat));
map.on('mouseenter', 'parcely-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
map.on('mouseleave', 'parcely-fill', () => { map.getCanvas().style.cursor = ''; });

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

    map.addSource('vybrana', { type: 'geojson', data: EMPTY });
    map.addLayer({
        id: 'vybrana-fill',
        type: 'fill',
        source: 'vybrana',
        paint: { 'fill-color': '#0969da', 'fill-opacity': 0.3 },
    });
    map.addLayer({
        id: 'vybrana-line',
        type: 'line',
        source: 'vybrana',
        paint: { 'line-color': '#0969da', 'line-width': 3 },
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

async function selectParcelAt(lngLat) {
    const url = `/api/parcely/bod?lon=${lngLat.lng.toFixed(7)}&lat=${lngLat.lat.toFixed(7)}`;

    try {
        const feature = await fetchJson(url);
        map.getSource('vybrana').setData(feature);
        showDetail(feature.properties);
    } catch (error) {
        map.getSource('vybrana').setData(EMPTY);
        if (error.status === 404) {
            hideDetail();
            setStatus('V tomto místě není žádná naimportovaná parcela.');
            return;
        }
        setStatus(`Detail parcely se nepodařilo načíst: ${error.message}`, true);
    }
}

// --- UI

function showDetail(p) {
    detailTitleEl.textContent = `Parcela ${p.cislo}`;

    const rows = [
        ['Katastrální území', `${p.katastralni_uzemi.nazev} (${p.katastralni_uzemi.kod})`],
        ['Druh parcely', p.druh_parcely],
        ['Druh pozemku', p.druh_pozemku],
        ['Způsob využití', p.zpusob_vyuziti ?? '–'],
        ['Výměra', `${p.vymera_m2.toLocaleString('cs-CZ')} m²`],
    ];

    detailListEl.replaceChildren(...rows.flatMap(([label, value]) => {
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.textContent = value;
        return [dt, dd];
    }));

    detailEl.hidden = false;
}

function hideDetail() {
    detailEl.hidden = true;
}

function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle('error', isError);
}
