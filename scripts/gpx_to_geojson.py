#!/usr/bin/env python3
"""Převede GPX trasy na GeoJSON pro mapu: dva úseky (den 1, den 2) a souhrnné údaje.

Spuštění z kořene projektu:
    python3 scripts/gpx_to_geojson.py

Všechna čísla se počítají z původních bodů GPX, zjednodušuje se jen kreslená čára.
U každého dne je i start, nejvyšší bod a cíl s výškou, stahuje se pro ně předpověď počasí.
Stoupání a klesání je prostý součet výškových rozdílů mezi sousedními body, bez vyhlazení.
"""
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

SLOZKA = Path(__file__).resolve().parent.parent / "data" / "trasy"
VSTUP = SLOZKA / "javorniky-2-dny.gpx"
VYSTUP = SLOZKA / "javorniky-2-dny.geojson"

NAZEV = "Javorníky přes Bačkárku, 2 dny"
START = "Halenkov, zast."
NOCLEH = "Chata Bačkárka"
CIL = "Velké Karlovice"
NOCLEH_POLOHA = (18.3748, 49.3277)  # lon, lat; trasa se dělí v nejbližším bodě

TOLERANCE_M = 5
POLOMER_ZEME_M = 6371008.8
GPX = {"g": "http://www.topografix.com/GPX/1/1"}


def nacti_body(soubor):
    """Vrátí body trasy jako (lon, lat, výška)."""
    return [
        (float(b.get("lon")), float(b.get("lat")), float(b.find("g:ele", GPX).text))
        for b in ET.parse(soubor).iterfind(".//g:trkpt", GPX)
    ]


def vzdalenost(a, b):
    """Vzdálenost dvou bodů v metrech (haversine)."""
    lat1, lat2 = math.radians(a[1]), math.radians(b[1])
    h = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2
    )
    return 2 * POLOMER_ZEME_M * math.asin(math.sqrt(h))


def statistiky(body):
    dvojice = list(zip(body, body[1:]))
    rozdily = [b[2] - a[2] for a, b in dvojice]
    return {
        "km": round(sum(vzdalenost(a, b) for a, b in dvojice) / 1000, 1),
        "stoupani_m": round(sum(r for r in rozdily if r > 0)),
        "klesani_m": round(-sum(r for r in rozdily if r < 0)),
    }


def odchylka(p, a, b):
    """Vzdálenost bodu p od úsečky ab v metrech (v lokální rovině kolem a)."""
    na_stupen = math.radians(1) * POLOMER_ZEME_M
    kx = na_stupen * math.cos(math.radians(a[1]))
    px, py = (p[0] - a[0]) * kx, (p[1] - a[1]) * na_stupen
    bx, by = (b[0] - a[0]) * kx, (b[1] - a[1]) * na_stupen
    delka2 = bx * bx + by * by
    t = max(0, min(1, (px * bx + py * by) / delka2)) if delka2 else 0
    return math.hypot(px - t * bx, py - t * by)


def zjednodus(body, tolerance):
    """Douglas-Peucker."""
    nechat = {0, len(body) - 1}
    useky = [(0, len(body) - 1)]
    while useky:
        od, do = useky.pop()
        nejdal, kde = 0, None
        for i in range(od + 1, do):
            d = odchylka(body[i], body[od], body[do])
            if d > nejdal:
                nejdal, kde = d, i
        if nejdal > tolerance:
            nechat.add(kde)
            useky += [(od, kde), (kde, do)]
    return [body[i] for i in sorted(nechat)]


def poloha(bod):
    return [bod[0], bod[1]]


def misto(bod):
    return {"vyska_m": round(bod[2]), "poloha": poloha(bod)}


def den(cislo, body, odkud, kam):
    cara = zjednodus(body, TOLERANCE_M)
    nejvyssi = max(body, key=lambda b: b[2])
    print(f"den {cislo}: {len(body)} -> {len(cara)} bodů, {statistiky(body)}, nejvýš {nejvyssi[2]:.0f} m")
    return {
        "type": "Feature",
        "properties": {
            "den": cislo,
            "odkud": odkud,
            "kam": kam,
            **statistiky(body),
            "start": misto(body[0]),
            "nejvyssi_bod": misto(nejvyssi),
            "cil": misto(body[-1]),
        },
        "geometry": {"type": "LineString", "coordinates": [poloha(b) for b in cara]},
    }


def main():
    body = nacti_body(VSTUP)
    deleni = min(range(len(body)), key=lambda i: vzdalenost(body[i], NOCLEH_POLOHA))
    nejvyssi = max(body, key=lambda b: b[2])
    print(f"dělení {vzdalenost(body[deleni], NOCLEH_POLOHA):.0f} m od noclehu")

    trasa = {
        "type": "FeatureCollection",
        "properties": {
            "nazev": NAZEV,
            **statistiky(body),
            "nejvyssi_bod": misto(nejvyssi),
            "start": {"nazev": START, "poloha": poloha(body[0])},
            "nocleh": {"nazev": NOCLEH, "poloha": poloha(body[deleni])},
            "cil": {"nazev": CIL, "poloha": poloha(body[-1])},
        },
        "features": [
            den(1, body[: deleni + 1], START, NOCLEH),
            den(2, body[deleni:], NOCLEH, CIL),
        ],
    }
    print(f"celkem: {statistiky(body)}, nejvýš {nejvyssi[2]:.0f} m")
    VYSTUP.write_text(json.dumps(trasa, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
