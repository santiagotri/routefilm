#!/usr/bin/env python3
"""Build an offline place catalogue from the GeoNames dump (CC BY 4.0).

Download cities500.zip, countryInfo.txt, admin1CodesASCII.txt and
alternateNamesV2.zip from https://download.geonames.org/export/dump/.
Run python3 generate.py --data ./downloads --output geo.js. The same folder
may contain unpacked .txt files in place of the two .zip archives.
"""
import argparse
import io
import json
import re
import unicodedata
import zipfile
from collections import defaultdict
from pathlib import Path

# 81^4 > 360 * 100000. Preserve the native coordinate precision in four digits.
DIGITS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!#%()*+,-./:;=?@[]^"
assert len(DIGITS) == 81

def pack(n, size):
    chars = ""
    for _ in range(size):
        n, digit = divmod(n, len(DIGITS))
        chars += DIGITS[digit]
    assert n == 0
    return chars

def folded(s):
    text = unicodedata.normalize("NFKD", s.casefold())
    return "".join(k for k in text if k.isalnum())

def json_string(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace(" ", "\\u2028").replace(" ", "\\u2029")

def table(folder, name):
    path = folder / (name + ".txt")
    if path.exists():
        with path.open(encoding="utf8") as f:
            yield from f
    else:
        with zipfile.ZipFile(path.with_suffix(".zip")) as archive:
            with archive.open(path.name) as stream:
                yield from io.TextIOWrapper(stream, encoding="utf8")

def columns(folder, name):
    for line in table(folder, name):
        if not line.startswith("#"):
            yield line.rstrip("\r\n").split("\t")

def variants(folder):
    alts = defaultdict(dict)
    for line in table(folder, "alternateNamesV2"):
        if "\tes\t" not in line and "\ten\t" not in line:
            continue
        fields = line.rstrip("\r\n").split("\t")
        key, lang, name, preferred, short, informal, historical = fields[1:8]
        if lang not in ("es", "en") or historical or informal or not name:
            continue
        if name.isupper() and len(name) < 5:
            continue
        score = (bool(preferred), bool(short), -len(name))
        if lang not in alts[key] or alts[key][lang][0] < score:
            alts[key][lang] = (score, name)
    return alts

# Countries and territories with no PPLC record use a representative settlement.
REPRESENTATIVES = {"EH": "2462881", "IL": "281184", "PS": "7303419",
                   "IO": "7503195", "TK": "7522183"}
ES_SHORT = {"NL": "Países Bajos", "CZ": "Chequia", "BQ": "Caribe neerlandés",
            "MM": "Myanmar", "TR": "Turquía", "SX": "Sint Maarten", "PS": "Palestina",
            "CI": "Costa de Marfil", "IO": "Territorio Británico del Océano Índico",
            "SH": "Santa Elena", "ZW": "Zimbabue", "LS": "Lesoto", "AX": "Islas Åland",
            "KR": "Corea del Sur", "MK": "Macedonia del Norte", "RO": "Rumanía"}
EN_SHORT = {"CZ": "Czechia", "GB": "United Kingdom", "US": "United States", "PS": "Palestine",
            "TR": "Turkey", "KR": "South Korea", "MK": "North Macedonia", "BQ": "Caribbean Netherlands"}
COUNTRY_ALIASES = {
    "US": "EEUU EE.UU. USA".split() + ["Estados Unidos de América", "United States of America"],
    "GB": ["UK", "Great Britain", "Gran Bretaña", "Inglaterra", "England", "Scotland",
           "Escocia", "Wales", "Gales", "Northern Ireland", "Irlanda del Norte"],
    "CZ": ["República Checa", "Czech Republic"], "TR": ["Türkiye", "Turkiye"],
    "NL": ["Holanda", "Holland"], "AE": ["UAE", "EAU", "Emiratos Árabes"],
    "MM": ["Myanmar", "Birmania", "Burma"], "KR": ["Korea", "Corea"],
    "BA": ["Bosnia", "Bosnia-Herzegovina"], "SA": ["Arabia Saudita", "Arabia Saudí"],
    "DO": ["Rep Dominicana"], "CI": ["Ivory Coast", "Côte d’Ivoire"], "MX": ["Méjico"],
}
# Avoid administrative long forms, shortened labels and ambiguous spellings.
CITY_LABELS = {
    "3687238": ("Cartagena", "Cartagena", "Cartagena de Indias"),
    "3530597": ("Ciudad de México", "Mexico City", "CDMX", "México DF", "Mexico DF", "México D.F."),
    "5128581": ("Nueva York", "New York", "NYC", "New York City"),
    "4140963": ("Washington D. C.", "Washington, D.C.", "Washington", "DC"),
    "2658813": ("St. Moritz", "St. Moritz", "Sankt Moritz"),
    "3687925": ("Cali", "Cali", "Santiago de Cali"),
    "1796236": ("Shanghái", "Shanghai", "Shangai"),
    "1275339": ("Bombay", "Mumbai", "Bombái"),
    "2925533": ("Fráncfort", "Frankfurt", "Fráncfort del Meno", "Frankfurt am Main"),
    "5368361": ("Los Ángeles", "Los Angeles", "LA"), "2643743": ("Londres", "London"),
    "1816670": ("Pekín", "Beijing", "Peking"), "2861650": ("Núremberg", "Nuremberg", "Nürnberg"),
    "2867714": ("Múnich", "Munich", "München"), "3176959": ("Florencia", "Florence", "Firenze"),
    "3173435": ("Milán", "Milan", "Milano"), "3067696": ("Praga", "Prague", "Praha"),
    "2988507": ("París", "Paris"), "3169070": ("Roma", "Rome"), "3164603": ("Venecia", "Venice", "Venezia"),
    "1850147": ("Tokio", "Tokyo", "東京"), "265502": ("Egina", "Aegina"),
    "3435910": ("Buenos Aires", "Buenos Aires", "CABA"), "3871336": ("Santiago", "Santiago", "Santiago de Chile"),
}

# Island and region searches suggest their gateway town, clearly named as a city.
GATEWAYS = {
    "1645528": ["Bali"], "252920": ["Santorini", "Thira"], "2512989": ["Mallorca", "Majorca"],
    "5856195": ["Hawaii", "Hawái", "Oahu"], "2511174": ["Tenerife"], "2515270": ["Gran Canaria"],
    "313947": ["Cappadocia", "Capadocia"], "6941014": ["Azores"], "2267827": ["Madeira"],
    "4033936": ["Tahiti"], "638936": ["Lapland", "Laponia"],
}

def clean(name):
    return re.sub(r"[\x00-\x1f~|<>]", "", name).strip()

def build(folder, output):
    raw = {f[0]: f for f in columns(folder, "countryInfo") if f[0] not in {"CS", "AN"}}
    regions = {f[0]: f for f in columns(folder, "admin1CodesASCII")}
    alts = variants(folder)

    def local(key, lang, fallback):
        label = alts.get(key, {}).get(lang, (None, fallback))[1]
        if len(label) > max(32, len(fallback) + 7):
            label = fallback
        return clean(label) or fallback

    admin = {}
    divisions = []
    representatives = {}
    towns = []
    for row in columns(folder, "cities500"):
        key, original, ascii_name, _, lat, lon, _, code, iso = row[:9]
        population = int(row[14] or 0)
        if iso not in raw or code in {"PPLH", "PPLQ", "PPLW"}:
            continue
        if code == "PPLA4" and population < 500:
            continue
        if code == "PPLX" and population < 50000 and key != REPRESENTATIVES.get(iso):
            continue
        admin_key = iso + "." + row[10]
        if admin_key not in admin:
            _, region, _, admid = regions.get(admin_key, ("", "", "", ""))
            region_es = local(admid, "es", region)
            region_en = local(admid, "en", region)
            admin[admin_key] = pack(len(divisions), 2)
            divisions.append([iso, region_es] + ([region_en] if region_en != region_es else []))
        es, en = local(key, "es", original), local(key, "en", original)
        if key in CITY_LABELS:
            es, en, *extra = CITY_LABELS[key]
        else:
            extra = []
        labels = [es, en if en != es else ""]
        seen = {folded(es), folded(en)}
        for alias in [original, ascii_name, *extra, *GATEWAYS.get(key, [])]:
            if folded(alias) not in seen:
                labels.append(clean(alias))
                seen.add(folded(alias))
        if code == "PPLC" or key == REPRESENTATIVES.get(iso):
            representatives[iso] = [float(lat), float(lon), es, en]
        # The row order gives popular destinations priority for ambiguous names.
        rank = population + (1200000 if code == "PPLC" else 0)
        if key in {"2509954", "3198457", "257237"}:
            rank += 1000000
        packed = admin[admin_key] + pack(round(float(lat) * 1e5) + 9000000, 4)
        packed += pack(round(float(lon) * 1e5) + 18000000, 4)
        towns.append((rank, packed + "|".join(labels).rstrip("|")))
    towns.sort(key=lambda x: -x[0])
    countries = []
    for code, (lat, lon, capes, capen) in sorted(representatives.items()):
        row = raw[code]
        base = row[4].strip()
        es = ES_SHORT.get(code, local(row[16], "es", base))
        en = EN_SHORT.get(code, base)
        aliases = [row[1]] + COUNTRY_ALIASES.get(code, [])
        if base not in [en, es]:
            aliases.append(base)
        countries.append([code, es, en, lat, lon, capes, capen, *aliases])
    template = Path(__file__).with_name("places.js").read_text(encoding="utf8")
    data = {"DIGITS": DIGITS, "REGIONS": divisions, "COUNTRIES": countries,
            "CITIES": "~".join(town for _, town in towns)}
    for key, value in data.items():
        template = template.replace("__" + key + "__", json_string(value))
    output.write_text(template, encoding="utf8")
    print(f"Built {len(towns):,} places and {len(countries)} countries/territories ({output.stat().st_size:,} bytes).")

if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--data", type=Path, default=Path("."), help="Folder with the GeoNames files")
    cli.add_argument("--output", type=Path, default=Path("geo.js"))
    args = cli.parse_args()
    build(args.data, args.output)
