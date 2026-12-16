// Tah prstem nebo myší nahoru a dolů za panel, který vyjíždí zespodu.

const PRAH = 6; // o kolik px se musí ukazatel pohnout, než to je tah, a ne ťuknutí
const OKNO_MS = 100; // z posledních kolika ms se počítá rychlost

/**
 * Sleduje svislý tah za prvek.
 * - uchop: selektor části, za kterou jde táhnout i myší
 * - muze(cil): na začátku doteku vrátí, kam se smí táhnout: { nahoru, dolu }
 * - tahne(dy), konec(dy, rychlost v px/ms), zrus()
 */
export function pridejTah(prvek, { uchop, muze, tahne, konec, zrus }) {
    let tah = null;

    function zacni(x, y, cil) {
        tah = { x, y, smery: muze(cil), bezi: false, body: [[performance.now(), y]] };
    }

    /** Vrátí true, když pohyb patří panelu, a ne posouvání obsahu. */
    function pohni(x, y) {
        const dy = y - tah.y;
        if (!tah.bezi) {
            if (Math.abs(x - tah.x) > Math.abs(dy) || !(dy > 0 ? tah.smery.dolu : tah.smery.nahoru)) {
                if (Math.hypot(x - tah.x, dy) > PRAH) tah = null; // rozhodnuto: do konce doteku nic
                return false;
            }
            if (Math.abs(dy) <= PRAH) return true;
            tah.bezi = true;
        }
        const ted = performance.now();
        tah.body = [...tah.body.filter(([cas]) => ted - cas < OKNO_MS), [ted, y]];
        tahne(dy);
        return true;
    }

    function pust() {
        const { bezi, body, y } = tah;
        tah = null;
        if (!bezi) return false;
        const ted = performance.now();
        const posledni = body.at(-1)[1];
        const nedavne = body.filter(([cas]) => ted - cas < OKNO_MS);
        const rychlost = nedavne.length > 1 ? (posledni - nedavne[0][1]) / Math.max(ted - nedavne[0][0], 1) : 0;
        konec(posledni - y, rychlost);
        return true;
    }

    function prerus() {
        if (tah?.bezi) zrus();
        tah = null;
    }

    prvek.addEventListener('touchstart', (e) => {
        if (e.touches.length > 1) prerus();
        else zacni(e.touches[0].clientX, e.touches[0].clientY, e.target);
    }, { passive: true });
    prvek.addEventListener('touchmove', (e) => {
        if (tah && pohni(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault();
    }, { passive: false });
    prvek.addEventListener('touchend', (e) => {
        if (tah && pust()) e.preventDefault(); // ať z tahu nevznikne i ťuknutí
    });
    prvek.addEventListener('touchcancel', prerus);

    prvek.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0 || !e.target.closest(uchop)) return;
        const { nahoru: smiNahoru, dolu: smiDolu } = muze(e.target);
        if (!smiNahoru && !smiDolu) return;
        e.preventDefault(); // ať se místo tahu nepřenáší fotka nebo neoznačuje text
        zacni(e.clientX, e.clientY, e.target);
        const pohyb = (m) => { if (tah) pohni(m.clientX, m.clientY); };
        const konecTahu = () => {
            window.removeEventListener('pointermove', pohyb);
            if (!tah || !pust()) return;
            const potlac = (k) => { k.stopPropagation(); k.preventDefault(); };
            window.addEventListener('click', potlac, { capture: true, once: true });
            setTimeout(() => window.removeEventListener('click', potlac, true));
        };
        window.addEventListener('pointermove', pohyb);
        window.addEventListener('pointerup', konecTahu, { once: true });
    });
}
