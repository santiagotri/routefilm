# Itineraries and project files

## Pasting a list

Use one stop per nonempty line. The simplest input is a list of countries or cities.

```text
Japan
South Korea
Singapore
Japan
```

To set the outgoing transport and the month, use `place, vehicle, month`. You may separate fields with commas, tabs, vertical bars or semicolons. The parser accepts the vehicle and month in either order. It reads them from the right, leaving a possible region or country qualifier after the place name.

```text
Paris, France, train, September
Lyon, X, 9
Geneva, boat, October
Lausanne, train
Paris, France, November
```

Here the train leaves Paris, the car leaves Lyon and the boat leaves Geneva. Lausanne inherits October. Paris appears twice.

| Field | Accepted values | When omitted |
| --- | --- | --- |
| Place | City, country or territory, optionally qualified by a region or country | Required |
| Vehicle | `plane`, `train`, `car`, `boat` or a supported alias | Plane |
| Month | 1–12, zero-padded numbers, or English and Spanish month names and common abbreviations | Previous month, initially January |

The vehicle parser ignores capitalization and accents. Examples include `flight`, `rail`, `ferry`, `avión`, `tren`, `carro` and `barco`. A standalone `X` in the vehicle field means car. A blank vehicle field defaults to plane. When appending to an existing route, the starting month defaults to the previous final stop's month.

The parser picks the first search match. Check the review screen, especially for short prefixes, duplicate place names and countries with the same name as a city. To select a different match, edit the imported stop or qualify it in the original list. Quoted CSV, a header row and raw latitude/longitude pairs are outside this input format. Use the coordinate form or JSON for custom locations.

## JSON version 1

[Download the complete example](../examples/northbound.json) or save a project from the editor. The following minimal two-stop file also opens directly.

```json
{
  "version": 1,
  "lang": "en",
  "title": "The northern coast",
  "year": 2026,
  "duration": 15,
  "ratio": "9:16",
  "music": "off",
  "counter": true,
  "flags": true,
  "showCountry": true,
  "months": true,
  "ending": true,
  "stops": [
    {
      "name": "Copenhagen",
      "country": "Denmark",
      "iso": "DK",
      "lat": 55.67594,
      "lon": 12.56553,
      "month": 5,
      "mode": "Boat"
    },
    {
      "name": "Oslo",
      "country": "Norway",
      "iso": "NO",
      "lat": 59.91273,
      "lon": 10.74609,
      "month": 6,
      "mode": "Plane"
    }
  ]
}
```

| Project field | Type and constraint |
| --- | --- |
| `version` | Integer 1. The current reader also accepts a missing version |
| `lang` | `en` or `es` |
| `title` | Nonempty text up to 60 characters |
| `year` | Integer from 1 through 9999 |
| `duration` | Total seconds from 3 through 180. The editor uses tenths of a second |
| `ratio` | `9:16`, `16:9` or `1:1` |
| `music` | `horizon`, `off` or `custom`. Reopen a local audio file to use `custom` again |
| `counter`, `flags`, `showCountry`, `months`, `ending` | Boolean switches |
| `stops` | Ordered array of up to 500 visits. Export requires two or more |

Each stop has a nonempty `name` of up to 100 characters and a supported uppercase two-letter `iso` code. The reader derives the localized `country` label from that code. The stored stop name is preserved. Latitude `lat` ranges from −90 to 90 and longitude `lon` from −180 to 180. Both are finite numbers in decimal degrees. The `month` is an integer from 1 through 12. The case-sensitive `mode` is `Plane`, `Car`, `Train` or `Boat`. The final mode stays unused until another stop is added.

Files larger than 2,000,000 bytes are rejected. The reader validates the project before replacing the current route. It discards unknown fields. Save project files outside a public repository.
