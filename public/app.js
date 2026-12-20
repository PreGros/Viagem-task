'use strict';

/**
 * Mapa parcel okresu Jičín.
 *
 * Mapa s rastrovým podkladem OpenStreetMap, hranice katastrálních území z vlastního API nad podkladem OSM,
 * detail parcely po kliknutí (podle bodu), barvy parcel podle typu pozemku (číselník RÚIAN)
 */

const CONFIG = {
    center: [15.3515, 50.4366], // Jičín
    zoom: 13,
    // Parcely se načítají, jen když je výřez menší než tato plocha (° × °).
    maxParcelArea: 0.00015,
    parcelLimit: 5000,
    debounceMs: 300,
};

/** Druh pozemku: kód → [název, barva], kódy podle číselníku RÚIAN */
const LAND_TYPE = {
    2: ['orná půda', '#ecd98f'],
    3: ['chmelnice', '#b9cc6e'],
    4: ['vinice', '#b18ccf'],
    5: ['zahrada', '#a5d977'],
    6: ['ovocný sad', '#86c264'],
    7: ['trvalý travní porost', '#cde8ad'],
    8: ['trvalý travní porost', '#cde8ad'],
    10: ['lesní pozemek', '#4f9a5a'],
    11: ['vodní plocha', '#79b8e0'],
    13: ['zastavěná plocha a nádvoří', '#e0957f'],
    14: ['ostatní plocha', '#c8c8c8'],
};

const EMPTY = { type: 'FeatureCollection', features: [] };

const statusEl = document.getElementById('status');
const detailEl = document.getElementById('detail');
const detailTitleEl = document.getElementById('detail-title');
const detailListEl = document.getElementById('detail-list');
const panelEl = document.getElementById('panel');
const panelToggleEl = document.getElementById('panel-toggle');

panelToggleEl.addEventListener('click', () => {
    setPanelCollapsed(!panelEl.classList.contains('collapsed'));
});

// Na mobilu začít se sbaleným panelem, ať má mapa víc místa
if (window.matchMedia('(max-width: 700px)').matches) {
    setPanelCollapsed(true);
}

const map = new maplibregl.Map({
    container: 'map',
    center: CONFIG.center,
    zoom: CONFIG.zoom,
    maxZoom: 19,
    attributionControl: false,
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
    addAttribution();
    addLayers();
    renderLegend();
    loadCadastralAreas();
    loadParcels();
});

map.on('moveend', scheduleParcelLoad); // po dokončení pohybu, zavolá scheduleParcelLoad
map.on('click', (event) => selectParcelAt(event.lngLat));
map.on('mouseenter', 'parcely-fill', () => { map.getCanvas().style.cursor = 'pointer'; });
map.on('mouseleave', 'parcely-fill', () => { map.getCanvas().style.cursor = ''; });

// --- vrstvy

function addLayers() {
    const typeColor = ['match', ['get', 'druh_pozemku_kod']];
    for (const [kod, [, color]] of Object.entries(LAND_TYPE)) {
        typeColor.push(Number(kod), color);
    }
    typeColor.push('#c8c8c8'); // výchozí barva pro neznámý kód
    
    // Parcely se přidávají první (hranice k.ú. je překryjou)
    map.addSource('parcely', { type: 'geojson', data: EMPTY });
    map.addLayer({
        id: 'parcely-fill',
        type: 'fill',
        source: 'parcely',
        paint: { 'fill-color': typeColor, 'fill-opacity': 0.45 },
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

function renderLegend() {
    const legendEl = document.getElementById('legend');
    const seen = new Set();

    for (const [name, color] of Object.values(LAND_TYPE)) {
        if (seen.has(name)) {
            continue; // kódy 7 a 8 mají stejný název
        }
        seen.add(name);

        const item = document.createElement('li');
        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.style.background = color;
        item.append(swatch, name);
        legendEl.append(item);
    }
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

    const bounds = map.getBounds();
    const area = (bounds.getEast() - bounds.getWest()) * (bounds.getNorth() - bounds.getSouth());

    if (area > CONFIG.maxParcelArea) {
        map.getSource('parcely').setData(EMPTY);
        setStatus('Přibližte mapu pro zobrazení hranic parcel.');
        return;
    }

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

    const bounds = map.getBounds();
    const area = (bounds.getEast() - bounds.getWest()) * (bounds.getNorth() - bounds.getSouth());

    if (area > CONFIG.maxParcelArea) {
        setStatus('Přibližte mapu pro výběr parcely.');
        return;
    }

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

function addAttribution() {
    map.addControl(new maplibregl.AttributionControl({
        customAttribution: 'Katastrální data: <a href="https://cuzk.gov.cz/Predpisy/Podminky-poskytovani-prostor-dat-a-sitovych-sluzeb/Podminky-poskytovani-prostorovych-dat-CUZK.aspx">ČÚZK, 2026</a> (RÚIAN, CC BY 4.0)',
    }));

    const attribution = map.getContainer().querySelector('.maplibregl-ctrl-attrib.maplibregl-compact');
    attribution?.classList.remove('maplibregl-compact-show');
    attribution?.removeAttribute('open');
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

    setPanelCollapsed(false); // po kliknutí na parcelu ukázat detail

    detailEl.hidden = false;
}

function hideDetail() {
    detailEl.hidden = true;
}

function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle('error', isError);
}

function setPanelCollapsed(collapsed) {
    panelEl.classList.toggle('collapsed', collapsed);
    panelToggleEl.setAttribute('aria-expanded', String(!collapsed));
    panelToggleEl.textContent = collapsed ? 'Zobrazit' : 'Skrýt';
}