// Tlačítko a gesto Zpět: nejdřív zavřou filtr nebo detail, teprve pak odejdou ze stránky.
// Každé otevření přidá záznam do historie prohlížeče, zavření ho zase odebere.

/**
 * - stav() vrátí, co je otevřené: { hloubka, ... }, hloubka 0 je přehled
 * - obnov(stav) stránku do uloženého stavu vrátí
 * Vrací funkci, která se má zavolat po každé změně.
 */
export function sledujHistorii(stav, obnov) {
    const hloubka = () => history.state?.hloubka ?? 0;
    let cekam = false; // prohlížeč se právě vrací na naši žádost

    function vratSe(o) {
        cekam = true;
        history.go(-o);
    }

    function srovnej() {
        if (cekam) return;
        const ted = stav();
        if (ted.hloubka < hloubka()) {
            vratSe(hloubka() - ted.hloubka);
            return;
        }
        while (hloubka() < ted.hloubka) history.pushState({ ...ted, hloubka: hloubka() + 1 }, '');
        history.replaceState(ted, '');
    }

    window.addEventListener('popstate', (e) => {
        if (cekam) {
            cekam = false;
            srovnej(); // mezitím se mohlo otevřít něco jiného
        } else {
            obnov(e.state ?? { hloubka: 0 });
        }
    });

    // Po obnovení stránky je vidět přehled, ale historie si může pamatovat otevřený detail.
    if (hloubka()) vratSe(hloubka());
    return srovnej;
}
