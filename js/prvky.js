// Pomocné funkce pro tvorbu prvků stránky.

/** Číslo naformátuje s jednotkou, zástupný text v hranatých závorkách nechá být. */
export function hodnota(h, jednotka, desetin = 0) {
    if (typeof h !== 'number') return h;
    return `${h.toLocaleString('cs-CZ', { minimumFractionDigits: desetin })} ${jednotka}`;
}

export function prvek(znacka, trida, ...obsah) {
    const e = document.createElement(znacka);
    if (trida) e.className = trida;
    e.append(...obsah);
    return e;
}

export function tlacitko(trida, ...obsah) {
    const e = prvek('button', trida, ...obsah);
    e.type = 'button';
    return e;
}

export function odkaz(adresa, text, trida) {
    const a = prvek('a', trida, text);
    a.href = adresa;
    a.target = '_blank';
    return a;
}
