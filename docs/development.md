# Development and release guide

## Build

Run these commands at the root of the checkout with Node.js 20 or newer.

```sh
node build.mjs
node geo/test.cjs
node tests/project.cjs
```

The first command writes `index.html`. It reads the template, embeds fonts in the stylesheet, assembles the images, music, icons, flags and license texts, then inlines classic scripts in dependency order. The output is a standalone release that can run from a local file or a static web server. The build uses only Node's standard library and the checked-in assets.

The tests exercise localized search, geographic bounds, project validation, repeated visits, departure modes, month inheritance, duration and distance calculations, international date line crossings, aspect ratios and parsing of the embedded scripts. Browser interaction and actual codecs need separate checks.

## Source layout

| Location | Purpose |
| --- | --- |
| [template.html](../template.html), [style.css](../style.css) | Document structure and responsive editor layout |
| [build.mjs](../build.mjs) | HTML release builder |
| [js/app.js](../js/app.js) | Editing, history, autosave, audio preview, file handling and export dialogs |
| [js/text.js](../js/text.js) | Pairs of English and Spanish interface strings |
| [js/project.js](../js/project.js) | Defaults, list parsing, validation and video dimensions |
| [geo](../geo) | GeoNames catalogue, offline lookup code, generator and tests |
| [js/animation.js](../js/animation.js) | Timeline, camera math, distance counter and typography |
| [js/planet.js](../js/planet.js), [js/models.js](../js/models.js) | WebGL 2 renderer, software fallback and packed original vehicle meshes |
| [js/detail.js](../js/detail.js) | Optional, user-triggered map requests |
| [js/export.js](../js/export.js) | WebCodecs and MediaRecorder export |
| [assets](../assets), [vendor](../vendor), [licenses](../licenses) | Bundled media, dependencies and notices |
| [examples](../examples), [tests](../tests) | Public sample project and validation tests |

The global `RF` object holds bundled assets. The browser entry point creates an editable project, then passes a derived animation plan to the renderer. The preview and exporter use the same plan with different canvas dimensions. See [rendering](rendering.md) and [export](export.md) for details.

## Updating the catalogue

This step is optional. Use Python 3.10 or newer. Create a `downloads` directory and place the following four files in it from the [official GeoNames dump](https://download.geonames.org/export/dump/).

- `cities500.zip`
- `countryInfo.txt`
- `admin1CodesASCII.txt`
- `alternateNamesV2.zip`

```sh
python3 geo/generate.py --data downloads --output geo/geo.js
node geo/test.cjs
node build.mjs
node tests/project.cjs
```

Edit `geo/places.js` to change the search algorithm. The generator inserts the compressed catalogue into that template. Source dumps change over time, so catalogue counts and coordinates can change after a refresh. Check the printed counts and update the README when necessary. Retain the [GeoNames attribution](../THIRD_PARTY.md#bundled-data-and-artwork).

## Browser checks

1. Open the generated HTML in a fresh browser session. Disconnect from the network and check the globe, labels, flags, search, editing and export.
2. Paste the [sample itinerary](../examples/itinerary.txt). Check every vehicle. Add a second visit to the first city and confirm that total distance increases.
3. Change a month, reorder two stops, remove a stop and undo. Save JSON, start a new project and reopen the saved file.
4. Try English and Spanish. Check the desktop layout and mobile tabs at widths of 1440, 768 and 390 CSS pixels.
5. Test all three shapes. Export a short silent movie, one with the bundled music and one with local audio. Verify the files in a media player. Cancel a render and start another one. See the [validation recipe](export.md#quick-validation).
6. On a separate test project, opt into regional detail for a short route. Confirm the map credit and verify that declining or failing a request preserves offline editing.
7. Check a low-memory device or disable WebGL in a test environment to exercise the software fallback. Long exports can use substantial memory.

## Release checklist

- Run the build and both test commands. Include the generated `index.html` alongside source changes.
- Use fictional data in examples, screenshots and bug reports. Review tracked files for private locations, recordings, keys and local paths.
- Retain the license texts, asset credits and privacy disclosure. Choose a license for original work before offering reuse rights.
- Follow the [GitHub Pages instructions](../README.md#publish-with-github-pages) or serve the single HTML file over HTTPS. Ensure your host permits inline scripts, inline styles, embedded data URLs and local Blob downloads.
- Visit the deployed URL in a clean browser session and verify a short download.
