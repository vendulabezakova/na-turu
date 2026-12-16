#!/usr/bin/env python3
"""Vytvoří data/oblast.geojson: organický tvar Beskyd a Javorníků pro masku okolí.

Závislosti: shapely, pyproj (Ubuntu: sudo apt install python3-shapely python3-pyproj)
Spuštění z kořene projektu (stahuje z Overpass API):
    python3 scripts/vytvor_oblast.py

Výstup má jeden polygon pro každou vrstvu masky, od největšího po nejmenší.
Data © přispěvatelé OpenStreetMap, licence ODbL.
"""
import json
import math
import random
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon, mapping
from shapely.ops import polygonize, transform, unary_union

# --- Nastavení -------------------------------------------------------------
BUFFER_KM = 12  # okraj kolem pohoří, rozumně 10–20
VRSTVY = [(0, 1), (2, 0.5), (4, 0.3), (6, 0.15)]  # (odsazení dovnitř v km, krytí masky)
ZAOBLENI_KM = 8  # poloměr, kterým se zaoblí rohy, výběžky a zálivy
SUM_KM = 1.2  # největší výchylka okraje
SUM_VLNY = (5, 12)  # nejmenší a největší počet vln po obvodu
SUM_SEMINKO = 7
REZERVA_TRAS_KM = 3

PLOCHY = {
    1757595: "Beskid Śląski (Slezské Beskydy)",
    1934498: "Moravsko-sliezske Beskydy (slovenská část)",
    1934487: "Javorníky (slovenská část)",
    # Česká strana pohoří nemá v OSM plochu, jen popisnou čáru. Zastupuje ji CHKO.
    2006951: "CHKO Beskydy",
}
CARY = {
    1245876660: "Moravskoslezské Beskydy (popisná čára)",
    1245876661: "Javorníky (popisná čára)",
}
# Města, která nesmí být vidět: název v OSM -> kolik km kolem středu vyříznout.
VYNECHAT = {"Ostrava": 11, "Žilina": 9}
# ---------------------------------------------------------------------------

KOREN = Path(__file__).resolve().parent.parent
VYSTUP = KOREN / "data" / "oblast.geojson"
OVERPASS = "https://overpass-api.de/api/interpreter"

# Místní rovina v metrech se středem v Beskydech.
ROVINA = "+proj=aeqd +lat_0=49.45 +lon_0=18.5 +datum=WGS84 +units=m"
do_metru = Transformer.from_crs("EPSG:4326", ROVINA, always_xy=True).transform
do_stupnu = Transformer.from_crs(ROVINA, "EPSG:4326", always_xy=True).transform


def stahni():
    mesta = "".join(f'node["place"="city"]["name"="{m}"](48.9,17.9,50,19);' for m in VYNECHAT)
    dotaz = (
        "[out:json][timeout:90];("
        f"relation(id:{','.join(map(str, PLOCHY))});"
        f"way(id:{','.join(map(str, CARY))});{mesta});out geom;"
    )
    data = urllib.parse.urlencode({"data": dotaz}).encode()
    pozadavek = urllib.request.Request(OVERPASS, data, {"User-Agent": "vytvor-oblast/1.0"})
    for pokus in range(6):
        try:
            with urllib.request.urlopen(pozadavek, timeout=120) as odpoved:
                return json.load(odpoved)["elements"]
        except urllib.error.URLError as chyba:
            print(f"Overpass: {chyba}, zkouším znovu", file=sys.stderr)
            time.sleep(15)
    sys.exit("Overpass neodpovídá, zkus to později.")


def cara(geometrie):
    return LineString([(b["lon"], b["lat"]) for b in geometrie])


def pohori_a_mesta(prvky):
    """Vrátí sjednocená pohoří a středy měst, obojí v metrech."""
    casti, mesta, nalezeno = [], {}, set()
    for p in prvky:
        if p["type"] == "node":
            mesta[p["tags"]["name"]] = transform(do_metru, Point(p["lon"], p["lat"]))
            continue
        nalezeno.add(p["id"])
        if p["type"] == "way":
            casti.append(cara(p["geometry"]).buffer(0.001))
        else:
            hranice = [cara(c["geometry"]) for c in p["members"] if c["type"] == "way" and c["role"] != "inner"]
            plochy = list(polygonize(unary_union(hranice)))
            if not plochy:
                sys.exit(f"Z relace {p['id']} nejde složit plocha.")
            casti += plochy
    chybi = (set(PLOCHY) | set(CARY)) - nalezeno
    if chybi or set(mesta) != set(VYNECHAT):
        sys.exit(f"V OSM chybí: {chybi}, {set(VYNECHAT) - set(mesta)}")
    return unary_union([transform(do_metru, c).buffer(0) for c in casti]), mesta


def nejvetsi(tvar):
    """Největší souvislá část bez děr."""
    casti = getattr(tvar, "geoms", [tvar])
    return Polygon(max(casti, key=lambda c: c.area).exterior)


def zaobli(tvar, r):
    """Odstraní úzké výběžky i zálivy a zaoblí rohy poloměrem r."""
    return nejvetsi(nejvetsi(tvar.buffer(-r).buffer(r)).buffer(r).buffer(-r))


def rozvln(tvar):
    """Posune okraj po normále o součet několika dlouhých vln."""
    nahoda = random.Random(SUM_SEMINKO)
    vlny = [
        (k, nahoda.uniform(0.5, 1), nahoda.uniform(0, 2 * math.pi))
        for k in range(SUM_VLNY[0], SUM_VLNY[1] + 1)
    ]
    soucet = sum(v for _, v, _ in vlny)
    okraj = tvar.exterior
    n = round(okraj.length / 500)
    body = []
    for i in range(n):
        t = i / n
        a = okraj.interpolate((t - 1 / n) % 1, normalized=True)
        b = okraj.interpolate((t + 1 / n) % 1, normalized=True)
        c = okraj.interpolate(t, normalized=True)
        delka = math.hypot(b.x - a.x, b.y - a.y)
        # součet vln málokdy dosáhne maxima, proto dvojnásobek a oříznutí
        vychylka = 2 * sum(v * math.sin(2 * math.pi * k * t + f) for k, v, f in vlny) / soucet
        vychylka = max(-1, min(1, vychylka)) * SUM_KM * 1000
        body.append((c.x + (b.y - a.y) / delka * vychylka, c.y - (b.x - a.x) / delka * vychylka))
    return nejvetsi(Polygon(body).buffer(0))


def zaliv(mesto, r, stred):
    """Výřez kolem města, který se směrem od pohoří rozšiřuje, aby nepůsobil jako kousnutí."""
    delka = mesto.distance(stred)
    dal = Point(
        mesto.x + (mesto.x - stred.x) / delka * 3 * r,
        mesto.y + (mesto.y - stred.y) / delka * 3 * r,
    )
    return unary_union([mesto.buffer(r), dal.buffer(2.5 * r)]).convex_hull


def chaikin(tvar, opakovani=2):
    body = list(tvar.exterior.coords)[:-1]
    for _ in range(opakovani):
        nove = []
        for (ax, ay), (bx, by) in zip(body, body[1:] + body[:1]):
            nove += [(0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by), (0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by)]
        body = nove
    return Polygon(body)


def zkontroluj(tvar, mesta):
    """Trasy musí být uvnitř s rezervou, města venku."""
    v_poradku = True
    for trasa in json.loads((KOREN / "data/trasy/trasy.json").read_text(encoding="utf-8"))["trasy"]:
        data = json.loads((KOREN / trasa["geojson"]).read_text(encoding="utf-8"))
        useky = [transform(do_metru, LineString(f["geometry"]["coordinates"])) for f in data["features"]]
        uvnitr = all(tvar.contains(u) for u in useky)
        km = min(u.distance(tvar.exterior) for u in useky) / 1000
        print(f"trasa {trasa['id']}: {'uvnitř' if uvnitr else 'VENKU'}, k okraji {km:.1f} km")
        v_poradku &= uvnitr and km >= REZERVA_TRAS_KM
    for nazev, stred in mesta.items():
        venku = not tvar.contains(stred)
        print(f"{nazev}: {'venku' if venku else 'UVNITŘ'}, střed {stred.distance(tvar.exterior) / 1000:.1f} km od okraje")
        v_poradku &= venku
    return v_poradku


def main():
    pohori, mesta = pohori_a_mesta(stahni())
    tvar = pohori.buffer(BUFFER_KM * 1000)
    for nazev, km in VYNECHAT.items():
        tvar = tvar.difference(zaliv(mesta[nazev], km * 1000, pohori.centroid))
    tvar = chaikin(rozvln(zaobli(tvar, ZAOBLENI_KM * 1000)).simplify(150))

    if not zkontroluj(tvar, mesta):
        sys.exit("Tvar nevyhovuje, soubor jsem neuložil. Uprav nastavení na začátku skriptu.")

    prvky = []
    for odsazeni, kryti in VRSTVY:
        vrstva = transform(do_stupnu, nejvetsi(tvar.buffer(-odsazeni * 1000)).simplify(30))
        geometrie = mapping(vrstva)
        geometrie["coordinates"] = [[[round(x, 5), round(y, 5)] for x, y in geometrie["coordinates"][0]]]
        prvky.append({
            "type": "Feature",
            "properties": {"odsazeni_km": odsazeni, "kryti": kryti},
            "geometry": geometrie,
        })
        print(f"odsazení {odsazeni} km: {len(geometrie['coordinates'][0])} bodů, bbox {[round(h, 3) for h in vrstva.bounds]}")
    vysledek = {
        "type": "FeatureCollection",
        "attribution": "© přispěvatelé OpenStreetMap, ODbL",
        "features": prvky,
    }
    VYSTUP.write_text(json.dumps(vysledek, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"plocha {tvar.area / 1e6:.0f} km², uloženo do {VYSTUP.relative_to(KOREN)}")


if __name__ == "__main__":
    main()
