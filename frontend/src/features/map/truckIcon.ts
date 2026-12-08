/**
 * The truck on the map: a small top-down semi (cab + trailer) with light and shadow so it reads as
 * 3D, pointing north. The map turns it to face the road (`headingAt`). Drawn at twice its shown
 * size so it stays sharp on high-density screens.
 */
const W = 64;
const H = 128;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 32 64">
  <defs>
    <linearGradient id="trailer" x1="0" x2="1">
      <stop offset="0" stop-color="#9aa6b2"/><stop offset=".45" stop-color="#ffffff"/>
      <stop offset=".7" stop-color="#e3e8ee"/><stop offset="1" stop-color="#8794a1"/>
    </linearGradient>
    <linearGradient id="cab" x1="0" x2="1">
      <stop offset="0" stop-color="#2a7fa3"/><stop offset=".45" stop-color="#8fdaf5"/>
      <stop offset=".7" stop-color="#4fb3d9"/><stop offset="1" stop-color="#256f8f"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b1a24"/><stop offset="1" stop-color="#2b4757"/>
    </linearGradient>
    <filter id="shadow" x="-50%" y="-20%" width="200%" height="140%">
      <feGaussianBlur stdDeviation="1.6"/>
    </filter>
  </defs>
  <rect x="7.5" y="5" width="19" height="57" rx="4" fill="#000" opacity=".55" filter="url(#shadow)"/>
  <rect x="7" y="20.5" width="18" height="40" rx="2" fill="url(#trailer)" stroke="#5d6b78" stroke-width=".6"/>
  <path d="M10 25h12M10 33h12M10 41h12M10 49h12M10 57h12" stroke="#b9c3cd" stroke-width=".5"/>
  <rect x="14" y="17.5" width="4" height="3.5" fill="#39444f"/>
  <rect x="8" y="3" width="16" height="15" rx="3.5" fill="url(#cab)" stroke="#1e5f7b" stroke-width=".6"/>
  <path d="M10 6.2q6-2.4 12 0l-.8 3.6q-5.2-1.6-10.4 0z" fill="url(#glass)"/>
  <rect x="10.5" y="11.5" width="11" height="4.5" rx="1" fill="#3a9cc4" opacity=".7"/>
  <rect x="6.3" y="7" width="1.9" height="2.6" rx=".6" fill="#1e5f7b"/>
  <rect x="23.8" y="7" width="1.9" height="2.6" rx=".6" fill="#1e5f7b"/>
  <rect x="9.6" y="3.3" width="2.6" height="1.2" rx=".5" fill="#fff4c2"/>
  <rect x="19.8" y="3.3" width="2.6" height="1.2" rx=".5" fill="#fff4c2"/>
</svg>`;

export const TRUCK_ICON = {
  url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  width: W,
  height: H,
  anchorX: W / 2,
  anchorY: H / 2,
};

/** Height of the truck on screen, in pixels. */
export const TRUCK_SIZE_PX = 46;
