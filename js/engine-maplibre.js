// 地球儀の描画エンジン（MapLibre GL JS v5 の globe 投影）。
// app.js はこのファイルの createEngine だけを使う。別エンジン（globe.gl など）に替えるときは
// 同じ形（setData / select / flyTo / onSelect）を持つファイルを作って差し替える。

const STYLE = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const COLORS = { C: '#f2c94c', N: '#4fbf7a', M: '#e8604c', danger: '#ff3b3b' };

export function createEngine(container, { onSelect }) {
  const maplibregl = window.maplibregl;
  if (!maplibregl) return Promise.reject(new Error('MapLibre GL JS を読み込めませんでした'));

  const map = new maplibregl.Map({
    container,
    style: STYLE,
    center: [138, 28],
    zoom: 1.4,
    minZoom: 0.6,
    maxZoom: 16,
    attributionControl: { compact: true },
    renderWorldCopies: false,
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: false }), 'bottom-right');

  return new Promise((resolve, reject) => {
    map.on('error', (e) => { if (!map.loaded()) reject(e.error ?? new Error('地図の読み込みに失敗しました')); });
    map.on('style.load', () => {
      map.setProjection({ type: 'globe' });
      // ズームアウト時だけ大気のハローを出す
      map.setSky({
        'sky-color': '#0b1640',
        'horizon-color': '#3a6ed8',
        'fog-color': '#0b1640',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.5,
        'fog-ground-blend': 0.6,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 4, 1, 6, 0],
      });
    });
    map.on('load', () => {
      addLayers(map);
      resolve(api(map, onSelect));
    });
  });
}

function symbolFont(map) {
  // ベースマップが持っているフォントを流用（グリフ切れで落ちないように）
  for (const l of map.getStyle().layers) {
    const f = l.layout?.['text-font'];
    if (Array.isArray(f) && f.every((x) => typeof x === 'string')) return f;
  }
  return null;
}

function addLayers(map) {
  map.addSource('sites', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: [] },
    cluster: true,
    clusterRadius: 38,
    clusterMaxZoom: 5,
    promoteId: 'id',
  });
  map.addLayer({
    id: 'clusters', type: 'circle', source: 'sites', filter: ['has', 'point_count'],
    paint: {
      'circle-color': 'rgba(143,196,255,0.22)',
      'circle-stroke-color': 'rgba(190,220,255,0.65)',
      'circle-stroke-width': 1,
      'circle-radius': ['step', ['get', 'point_count'], 12, 10, 16, 40, 21, 120, 27],
    },
  });
  const font = symbolFont(map);
  if (font) {
    map.addLayer({
      id: 'cluster-count', type: 'symbol', source: 'sites', filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': font, 'text-size': 12, 'text-allow-overlap': true },
      paint: { 'text-color': '#eef1fa' },
    });
  }
  const color = ['match', ['get', 'cat'], 'C', COLORS.C, 'N', COLORS.N, 'M', COLORS.M, '#cccccc'];
  map.addLayer({
    id: 'sites-glow', type: 'circle', source: 'sites', filter: ['!', ['has', 'point_count']],
    paint: { 'circle-color': color, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 7, 8, 14], 'circle-opacity': 0.18, 'circle-blur': 0.8 },
  });
  map.addLayer({
    id: 'sites', type: 'circle', source: 'sites', filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': color,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 3.6, 8, 7],
      'circle-stroke-color': ['case', ['boolean', ['get', 'danger'], false], COLORS.danger, 'rgba(255,255,255,0.75)'],
      'circle-stroke-width': ['case', ['boolean', ['get', 'danger'], false], 2.2, 0.6],
    },
  });
  map.addLayer({
    id: 'selected', type: 'circle', source: 'sites', filter: ['==', ['get', 'id'], ''],
    paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 13, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 },
  });
}

function api(map, onSelect) {
  const pointer = () => { map.getCanvas().style.cursor = 'pointer'; };
  const unpointer = () => { map.getCanvas().style.cursor = ''; };
  for (const id of ['sites', 'clusters']) { map.on('mouseenter', id, pointer); map.on('mouseleave', id, unpointer); }

  map.on('click', 'clusters', async (e) => {
    const f = e.features[0];
    const src = map.getSource('sites');
    try {
      const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id);
      map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(zoom + 0.3, 12) });
    } catch { map.easeTo({ center: f.geometry.coordinates, zoom: map.getZoom() + 2 }); }
  });
  map.on('click', 'sites', (e) => onSelect(String(e.features[0].properties.id)));

  return {
    setData(fc) { map.getSource('sites').setData(fc); },
    select(id) { map.setFilter('selected', ['==', ['get', 'id'], id ?? '']); },
    flyTo(coord, { duration } = {}) {
      return new Promise((res) => {
        map.once('moveend', res);
        map.flyTo({ center: coord, zoom: Math.max(map.getZoom(), 6), speed: 0.9, curve: 1.6, duration, essential: true });
      });
    },
  };
}
