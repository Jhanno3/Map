import type { Map as MapLibreMap } from 'maplibre-gl';

/** A small grey dot in place of a "circle-N" icon the basemap style asks for but does not ship. */
function dot(size: number): { width: number; height: number; data: Uint8Array } {
  const data = new Uint8Array(size * size * 4);
  const r = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r);
      const alpha = Math.max(0, Math.min(1, r - 1 - d)); // soft 1 px edge
      data.set([125, 138, 153, Math.round(alpha * 200)], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

/** Fills an image the style names but its sprite lacks (the dark style's "circle-11"). */
export function fillMissingImage(map: MapLibreMap, id: string) {
  if (map.hasImage(id)) return;
  const size = /^circle-(\d+)$/.exec(id)?.[1];
  map.addImage(id, size ? dot(Number(size)) : { width: 1, height: 1, data: new Uint8Array(4) });
}
