'use strict';

/**
 * Mapa parcel okresu Jičín
 *
 * Mapa s rastrovým podkladem OpenStreetMap
 */

const CONFIG = {
    center: [15.3515, 50.4366],
    zoom: 13,
};

const statusEl = document.getElementById('status');

const map = new maplibregl.Map({
    container: 'map',
    center: CONFIG.center,
    zoom: CONFIG.zoom,
    maxZoom: 19,
    attributionControl: { customAttribution: 'Katastrální data © ČÚZK (RÚIAN)' },
    style: {
        version: 8,
        sources: {
            osm: {
                type: 'raster',
                tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
                tileSize: 256,
                maxzoom: 19,
                attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
            },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
    },
});

map.addControl(new maplibregl.NavigationControl(), 'top-right');
map.addControl(new maplibregl.ScaleControl(), 'bottom-left');

map.on('load', () => {
    setStatus('Mapa načtena.');
});

// --- UI -------------------------------------------------------------------

function setStatus(message, isError = false) {
    statusEl.textContent = message;
    statusEl.classList.toggle('error', isError);
}
