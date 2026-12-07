import { MapboxOverlay } from '@deck.gl/mapbox';
import { type RefObject, useEffect } from 'react';
import { useControl } from 'react-map-gl/maplibre';

/** Mounts deck.gl over MapLibre (overlaid canvas, camera-synced) and hands the overlay to the parent. */
export function DeckOverlay({ overlayRef }: { overlayRef: RefObject<MapboxOverlay | null> }) {
  const overlay = useControl<MapboxOverlay>(() => new MapboxOverlay({ interleaved: false }));
  useEffect(() => {
    overlayRef.current = overlay;
    return () => {
      overlayRef.current = null;
    };
  }, [overlay, overlayRef]);
  return null;
}
