/**
 * MapLibre 6 loads its worker from a file next to its own module, which bundlers move.
 * Point it at the worker file Vite emits instead (dev and build).
 */
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

setWorkerUrl(workerUrl);
