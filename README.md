# Routefilm

Turn a list of places into an animated travel video. Choose a vehicle for each leg, preview the journey on a 3D globe and download the finished movie. The editor runs in the browser and works offline from one HTML file.

![Routefilm showing a flight from New York to Paris, with the itinerary, preview timeline and video settings visible](docs/editor.png)

## Make your first video

1. Download the repository archive, extract it and open **[index.html](index.html)** in Safari or Chrome. The editor starts with a six-stop example on a fresh browser.
2. Choose **Itinerary → Paste list**. Paste the four lines below, leave **Replace current route** checked and review the matches.
3. Choose **Import stops**. Press Play to start at the beginning, or drag the timeline to check a particular leg.
4. Pick **9:16** and a duration of **30 seconds** for a short vertical video. Change the title in the top bar and choose a soundtrack.
5. Choose **Export video → Create video**. Keep the tab visible. When the movie is ready, choose **Download MP4** or the available WebM download.

```text
Lisbon, plane, June
Paris, train, July
Amsterdam, plane, July
Lisbon, August
```

**The vehicle belongs to the departure stop.** The plane on the first line flies from Lisbon to Paris. A train goes from Paris to Amsterdam. The trip back to Lisbon is a separate flight. All four visits stay in order. The closing summary counts three distinct destinations.

The interface and video captions support English and Spanish. Select the language in the top bar. On smaller screens, use the **Itinerary**, **Preview** and **Settings** tabs.

## What you can change

| Feature | Options |
| --- | --- |
| Places | Search 207,576 populated places and 246 countries or territories, or enter coordinates |
| Travel | Plane, train, car and boat for each leg |
| Time | One year per project, one month per stop, 3 to 180 seconds for the entire movie |
| Video | Portrait 9:16, landscape 16:9 or square 1:1, with a 720 or 1080 pixel short edge |
| Captions | Distance counter, flags, country name, month and year, closing summary |
| Audio | Built-in instrumental, local audio file or silence |
| Projects | Undo, redo, local draft, JSON import and export |

The counter adds direct distances between stop coordinates on the WGS84 ellipsoid. It is an estimate. The map uses illustrative curves and does not calculate road, rail or shipping routes. Selecting a country uses its capital or a representative city.

**Save project** downloads an editable JSON file. **Export video** creates a movie. The preferred output is H.264 MP4 at 30 fps with optional AAC audio. The browser may use a real-time recorder or WebM depending on available encoders. For a long trip, test a short export first.

## Privacy and connectivity

Search, playback, project files and video encoding run on the device. The downloadable HTML includes the world image, place index, flags, fonts, music, vehicle models and JavaScript libraries. The editor has no account system, analytics or server-side processing.

The optional **Regional detail** feature requests approximate map areas from EOX after confirmation. The offline globe works without it. The [user guide](docs/user-guide.md#privacy-and-regional-maps) explains what is sent and how to credit the imagery.

Save private itineraries outside the repository. A project contains the exact coordinates and sequence of stops. The bundled example uses a fictional trip.

## Develop locally

The checked-in HTML is ready to use. Rebuilding requires Node.js 20 or newer and uses only its built-in modules. No package installation or API key is needed.

```sh
node build.mjs
node geo/test.cjs
node tests/project.cjs
```

Edit [template.html](template.html), [style.css](style.css) and the files in [js](js), then rebuild. Changes made directly to `index.html` will be overwritten. The [development guide](docs/development.md) describes the source layout, test procedure and place-data refresh.

## Publish with GitHub Pages

1. Put the repository contents on a branch such as `main`. Keep `index.html` and `.nojekyll` at the repository root.
2. Open **Settings → Pages**. Under **Build and deployment**, select **Deploy from a branch**.
3. Choose the branch and **/(root)**, then save. Open the site URL displayed by GitHub once deployment finishes.
4. After source changes, rebuild and commit the updated `index.html` with the source files.

See [GitHub's publishing source instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). For a simple static host, uploading just `index.html` is sufficient.

## Documentation

- [User guide and keyboard shortcuts](docs/user-guide.md)
- [Itinerary and project file formats](docs/project-format.md)
- [How the globe, camera and vehicles work](docs/rendering.md)
- [Video export, audio and troubleshooting](docs/export.md)
- [Development, testing and release checklist](docs/development.md)
- [Data sources, credits and third-party licenses](THIRD_PARTY.md)
- [Example project](examples/northbound.json) and [pasteable itinerary](examples/itinerary.txt)

## Licensing

Third-party license texts are included in [licenses](licenses). The repository owner has yet to select a license for the original code and assets.

---

[Routefilm](https://santiagotri.github.io/routefilm/) by [@santiagotri](https://github.com/santiagotri)
