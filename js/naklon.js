// Tlačítko 3D u plus a minus (jen na mobilu): přepíná plochý pohled a náklon.
import { map } from './map.js';
import { naklon } from './kamera.js';
import { tlacitko } from './prvky.js';

export function pridejTlacitko3D() {
    const t = tlacitko('tlacitko-3d', '3D');
    t.setAttribute('aria-label', 'Náklon mapy (3D)');
    const prekresli = () => t.setAttribute('aria-pressed', String(map.getPitch() > 1));
    t.addEventListener('click', () => naklon(map.getPitch() <= 1));
    map.on('pitch', prekresli);
    prekresli();
    document.querySelector('.maplibregl-ctrl-zoom-out').after(t);
}
