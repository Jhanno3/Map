import { useEffect } from 'react';
import { useMap } from 'react-map-gl/maplibre';

import { fillMissingImage } from './missingImage';

/** Draws the images the basemap style names but does not ship, instead of MapLibre warning. */
export function MissingImages() {
  const { current } = useMap();
  useEffect(() => {
    const map = current?.getMap();
    if (!map) return undefined;
    map.setMissingStyleImageResolver((id) => fillMissingImage(map, id));
    return () => {
      map.setMissingStyleImageResolver(null);
    };
  }, [current]);
  return null;
}
