# Data, artwork and software credits

## Bundled data and artwork

- **World map.** NASA Earth Observatory, [Blue Marble Next Generation with Topography and Bathymetry](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/). The July image was resized and compressed as an equirectangular texture. The renderer supplies the lighting, atmosphere and perspective.
- **Place names and coordinates.** © [GeoNames](https://www.geonames.org/), [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The project filters the source records, groups localizations, adds aliases and packs names and coordinates into an offline index. See [the generator](geo/generate.py).
- **Flags.** [flag-icons](https://github.com/lipis/flag-icons) 7.10.0 by Panayiotis Lipiridis and contributors. The SVGs were rasterized as small PNG images for the editor and video. [MIT license](licenses/FlagIcons.txt).
- **Editor icons.** [Lucide](https://lucide.dev/license) 1.98.0. Selected SVG paths are bundled in `assets/icons.json`. [ISC and MIT notices](licenses/Lucide.txt).
- **Editor typeface.** [IBM Plex Sans](https://github.com/IBM/plex) via Fontsource. [SIL Open Font License 1.1](licenses/ibm-plex-sans.txt).
- **Video typeface.** [Inter](https://rsms.me/inter/) by Rasmus Andersson and contributors via Fontsource. [SIL Open Font License 1.1](licenses/inter.txt).

## Optional regional imagery

When the user requests regional detail, Routefilm fetches the `s2cloudless` layer, blends it into the base texture and projects it onto the animated globe. These regional images are absent from the distribution. The feature uses the 2016 layer. Other layers have different terms. See the [EOX attribution instructions](https://cloudless.eox.at/license-non-commercial).

Include the following credit with published videos that use this feature.

> EOxCloudless [https://cloudless.eox.at](https://cloudless.eox.at) by EOX IT Services GmbH [https://eox.at](https://eox.at) (Contains modified Copernicus Sentinel data 2016 & 2017). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Imagery cropped, blended and animated in Routefilm.

## Bundled libraries

| Component | Use | Notice |
| --- | --- | --- |
| [GeographicLib JavaScript](https://github.com/geographiclib/geographiclib-js), `geographiclib-geodesic` 2.3.0 | WGS84 geodesic distances | [MIT](licenses/GeographicLib.txt) |
| [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) 5.2.2 | Combine encoded video and audio tracks in an MP4 container | [MIT](licenses/MP4-MUXER-LICENSE.txt) |

The standalone document embeds the dependency license texts under **Help → Third-party notices**. Preserve them when redistributing the build.

## Project media

The four vehicle models were constructed specifically for this project. The bundled instrumental, **Horizon**, was generated with OpenAI Sound for the travel animation. Personal audio selected through the editor stays on the user's device. The credits above do not grant rights to any audio a user supplies.
