# User guide

## Start a project

Open the downloaded `index.html` file in a recent desktop browser. The first preview shows a moment from the opening leg. Playing it for the first time starts at zero. The automatic draft may restore your previous project on the same device.

Use **Project → New project** to start with a blank itinerary. Click the title in the top bar to rename the trip. The title appears on the closing frame and in downloaded filenames. **Project → Load example** restores the sample trip. Save a JSON copy before switching projects if you want to keep a permanent copy.

## Build the itinerary

- Choose **Add stop**, type a city or country and pick a search result. Use the region and flag to distinguish places with the same name. The arrow keys move through matches and Enter selects one.
- A country result uses its capital or a representative city. The country name stays on the marker. For a specific arrival point, search for that city directly.
- For a missing place, choose **Use coordinates**. Supply the label, country, latitude and longitude in decimal degrees. Use negative latitude south of the equator and negative longitude west of Greenwich.
- Choose a month for each visit. Set the year in **Video settings**. The itinerary follows list order, even if a month goes backwards.
- The vehicle between two rows travels from the upper row to the lower one. Change it to **Plane**, **Train**, **Car** or **Boat**. Transport changes the vehicle and visual path. The distance still comes from the two endpoints.
- Click a place name to edit it. The three-dot menu can move or remove a stop. Moving a stop carries its departure mode with it. Recheck nearby legs after reordering.
- Click a stop number to preview its outgoing leg. The final number jumps to the arrival. Repeated visits stay in the list and contribute to total travel distance.

For longer trips, choose **Paste list** and copy one row per visit. Review the countries and cities before importing. Uncheck **Replace current route** to append the new stops. Check the vehicle connecting the previous final stop to the new section. See [accepted formats](project-format.md).

## Customize and preview

The distance counter shows cumulative kilometers. The other switches control flags, country names, month and year, and the closing summary. The closing frame counts distinct locations and countries. A row of national flags appears for trips through up to 16 countries.

| Format | High resolution | Smaller file |
| --- | --- | --- |
| Portrait, 9:16 | 1080 × 1920 | 720 × 1280 |
| Landscape, 16:9 | 1920 × 1080 | 1280 × 720 |
| Square, 1:1 | 1080 × 1080 | 720 × 720 |

For a one-minute story, choose portrait and set the duration to 60 seconds or less. A value of 59.5 seconds leaves a small margin. Longer legs receive more time. If individual stops pass too quickly, lengthen the movie or split the itinerary across projects.

The timeline marks leg boundaries. Drag the handle to scrub, or use the previous and next buttons to jump between legs. The expand button enlarges the preview. The preview uses a smaller canvas than the high-resolution export.

## Music and download

**Horizon** is an instrumental track included with the editor. **Choose audio file** loads a compatible file from your device. Use music you have permission to include. Short tracks loop and the export fades the audio at the end. The speaker button mutes only the preview.

1. Choose **Export video** and a resolution. You need at least two stops.
2. Check the audio selection. Clear the soundtrack checkbox to make this export silent.
3. Choose **Create video**. Keep the tab visible and allow the browser to finish.
4. Choose **Download** before closing the result dialog. To use another resolution, repeat the export.

If a device struggles, choose the smaller resolution or disable audio. The [export guide](export.md) explains encoder support, MP4, WebM and timing.

## Keep an editable copy

**Project → Save project** creates a JSON file. **Project → Open project** imports it. A JSON file contains exact locations, months and settings. It does not include the selected audio file, regional imagery or finished movie. Choose your custom soundtrack again after reopening.

The editor tries to keep the last draft in local browser storage. Private browsing, local file restrictions and clearing browser data can remove it. Undo history lasts for the current page session and holds up to 40 changes. For a reliable backup, save the JSON file.

## Privacy and regional maps

The normal editing and export workflow can run offline. The bundled world map loses detail at close range. On devices with WebGL 2, choose **Regional detail → Load maps** to improve nearby legs. The confirmation shows the number of map areas requested. Up to 24 areas can load per request. Long legs, polar locations and routes with many regions may retain the base texture.

Each request sends a rounded bounding box to `tiles.maps.eox.at`. The provider sees the network address and can infer approximate trip areas. The editor does not send your project file, exact stop list, labels, dates or audio. Skip this feature for sensitive trips. No map request runs when you open a project.

A failed request leaves the base map in place. To refresh coverage after changing the itinerary, remove the detail and load it again. The editor drops these overlays when you reload the page or switch projects. Exported videos using regional detail include a credit. Keep the attribution with any published video and include the [source links](../THIRD_PARTY.md#optional-regional-imagery) in the accompanying text.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Play or pause when focus is outside an input or button |
| Esc | Close a dialog, cancel an export or leave the enlarged preview |
| Command or Ctrl + S | Save the project when focus is outside an input |
| Command or Ctrl + Z | Undo a project change when focus is outside an input |
| Command or Ctrl + Shift + Z | Redo a change |
| Up or Down, then Enter | Pick a search result |
