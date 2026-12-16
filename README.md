# Na túru

Celoobrazovková 3D mapa Beskyd. Statická stránka (HTML, CSS, vanilla JS) bez buildu.

- **Mapa:** [MapLibre GL JS](https://maplibre.org/) z CDN
- **Podklad:** turistické dlaždice [Mapy.cz](https://developer.mapy.com/)
- **Terén a stínování:** [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) na AWS (formát Terrarium)

## Lokální spuštění

```bash
python3 -m http.server 8000
```

Pak otevři <http://localhost:8000>. Otevření `index.html` přímo ze souboru nefunguje.

## API klíč

Klíč k Mapy.cz je v `js/config.js` a commituje se. V prohlížeči je vždy veřejně viditelný, proto je v [administraci Mapy.cz](https://developer.mapy.com/) omezený na referrery. Pro jinou doménu ji přidej mezi povolené.

## Nasazení na GitHub Pages

1. Pushni větev `main` na GitHub.
2. V repozitáři otevři **Settings → Pages**.
3. V **Build and deployment** zvol **Deploy from a branch**, větev `main`, složku `/ (root)` a ulož.
4. Za chvíli stránka poběží na `https://<uživatel>.github.io/<repozitář>/`.
