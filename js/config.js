// API klíč k Mapy.cz (https://developer.mapy.com/ → Můj účet → API klíče).
// Klíč je v prohlížeči veřejně viditelný, proto je v administraci Mapy.cz
// omezený na referrery (doména na GitHub Pages a localhost).
const MAPY_CZ_API_KEY = 'iM8lzAFAhedMQpxH0sKYZp4Cen6Atv8UxsfSLMh7ffo';

// Pomalé otáčení mapy po načtení stránky: jak dlouho běží, než začne zpomalovat (v sekundách).
const DRIFT_MAX_S = 12;
const DRIFT_MAX_MOBIL_S = 6; // displej užší než 700 px
