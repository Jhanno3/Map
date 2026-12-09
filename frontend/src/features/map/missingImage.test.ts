import type { Map as MapLibreMap } from 'maplibre-gl';

import { fillMissingImage } from '@/features/map/missingImage';

type Image = { width: number; height: number; data: Uint8Array };

function fakeMap(existing: string[] = []) {
  const added = new Map<string, Image>();
  const map = {
    hasImage: (id: string) => existing.includes(id) || added.has(id),
    addImage: (id: string, image: Image) => added.set(id, image),
  } as unknown as MapLibreMap;
  return { map, added };
}

describe('fillMissingImage (the basemap style names icons its sprite lacks)', () => {
  it('draws a round dot of the named size for "circle-N"', () => {
    const { map, added } = fakeMap();
    fillMissingImage(map, 'circle-11');
    const image = added.get('circle-11')!;
    expect([image.width, image.height]).toEqual([11, 11]);
    const alpha = (x: number, y: number) => image.data[(y * 11 + x) * 4 + 3];
    expect(alpha(5, 5)).toBeGreaterThan(0); // centre: drawn
    expect(alpha(0, 0)).toBe(0); // corner: outside the circle
  });

  it('adds a transparent pixel for any other name, and never twice', () => {
    const { map, added } = fakeMap(['taken']);
    fillMissingImage(map, 'shield');
    fillMissingImage(map, 'taken');
    expect(added.get('shield')).toEqual({ width: 1, height: 1, data: new Uint8Array(4) });
    expect(added.has('taken')).toBe(false);
  });
});
