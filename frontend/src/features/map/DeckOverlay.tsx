import { MapboxOverlay } from '@deck.gl/mapbox';
import { type RefObject, useEffect } from 'react';
import { useControl } from 'react-map-gl/maplibre';

interface DeckOverlayProps {
  overlayRef: RefObject<MapboxOverlay | null>;
  /** true while the pointer is over something pickable (a route or a checkpoint) */
  onPointerOver?: (overPickable: boolean) => void;
}

/**
 * Mounts deck.gl over MapLibre (overlaid canvas, camera-synced) and hands the overlay to the parent.
 * Not interleaved: @deck.gl/mapbox 9.4 reads `map.transform`, which MapLibre 6 no longer exposes.
 */
export function DeckOverlay({ overlayRef, onPointerOver }: DeckOverlayProps) {
  const overlay = useControl<MapboxOverlay>(() => new MapboxOverlay({ interleaved: false }));
  useEffect(() => {
    overlayRef.current = overlay;
    return () => {
      overlayRef.current = null;
    };
  }, [overlay, overlayRef]);
  useEffect(() => {
    overlay.setProps({ onHover: (info) => onPointerOver?.(Boolean(info.picked)) });
  }, [overlay, onPointerOver]);
  return null;
}
