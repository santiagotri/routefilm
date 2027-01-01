# Video export

Routefilm renders and encodes the trip in the browser. The exporter accepts a canvas and a function that draws the trip at a given time. It returns a video file in memory. The caller handles the download.

Load [`vendor/mp4-muxer.min.js`](../vendor/mp4-muxer.min.js) before [`js/export.js`](../js/export.js) as ordinary scripts. The first script packages encoded tracks into MP4. The second exposes `window.TravelExporter`. Both run locally and require no API key or encoding service.

## Calling the exporter

With a prepared animation plan and globe renderer, the editor can use the same drawing function for preview and export.

```js
const canvas = document.createElement('canvas')
canvas.width = 1080
canvas.height = 1920
const ctx = canvas.getContext('2d')
const controller = new AbortController()

const { blob, extension } = await TravelExporter.run({
  canvas,
  render: seconds => RFVideo.draw(ctx, globe, plan, seconds),
  duration: plan.project.duration,
  fps: 30,
  signal: controller.signal,
  onMode: mode => console.log(mode),
  onProgress: fraction => console.log(Math.round(fraction * 100), '%')
})
```

Use a plan with the same duration as the export. Prepare images, fonts and other assets before calling `run`. Give the exporter a dedicated canvas so preview updates cannot overwrite frames.

| Option | Contract |
| --- | --- |
| `canvas` | An HTML canvas with nonzero pixel dimensions. CSS dimensions do not affect the file. Use even pixel dimensions for H.264. |
| `render(seconds)` | Draw the whole frame synchronously. The exporter does not await a promise. It may restart at zero. |
| `duration` | A positive, finite number of seconds. |
| `fps` | Optional integer from 1 to 60. Defaults to 30. |
| `audio` | Optional decoded `AudioBuffer`. Omit it for silent video. |
| `signal` | Optional `AbortSignal`. Connect a cancel button to `controller.abort()` before awaiting the result. Cancellation rejects with `AbortError`. |
| `onMode(mode)` | Optional callback receiving `frames` or `realtime`. The mode can change if encoding fails. |
| `onProgress(fraction)` | Optional callback receiving a value from 0 to 1. Progress resets when switching to real-time recording. |

Use the returned `extension` for the filename and `blob.type` for the MIME type. The two possible pairs are `mp4` with `video/mp4` and `webm` with `video/webm`. If the download link uses `URL.createObjectURL(blob)`, revoke that URL once the link is no longer needed.

## How timing works

**Frame mode** uses WebCodecs to encode H.264 and, when requested, AAC-LC audio. The exporter sets the frame count to `max(1, round(duration * fps))`. Frame `i` starts at `i * duration / frameCount`. Its duration is the difference between consecutive timestamps rounded to microseconds. The last frame covers the interval ending at the requested duration. A 60-second trip at 30 fps therefore contains 1,800 frames, even if rendering takes longer than a minute.

The exporter limits queued work and closes each raw frame after handing it to the encoder. It checks for dropped or reordered frames and incomplete tracks before finalizing the MP4. The compressed file stays in memory, so long or high-resolution exports can still exhaust a device's memory.

**Real-time mode** uses `canvas.captureStream()` and `MediaRecorder`. It runs when the browser lacks a required encoder or when the frame encoder fails. The recorder tries MP4 first, then WebM. Elapsed wall time controls the drawing position. Keep the tab visible and the device awake until the export finishes. Slow rendering and browser scheduling can affect frame cadence and final duration.

Both modes loop a short soundtrack, trim a long one and fade out over the final second or the last 20% of the video, whichever is shorter. Frame mode uses up to two channels and encodes at 44.1 or 48 kHz. Real-time mode sends Web Audio to a private recording stream.

## Browser limits and troubleshooting

Codec support depends on the browser, operating system and device. The exporter probes the requested configuration at runtime. For hosted builds, use HTTPS or localhost so the browser can expose WebCodecs.

| Symptom | What to check |
| --- | --- |
| Export restarts or takes about as long as the trip | Check `onMode` for `realtime`. The console may show an encoder failure. Retry without audio to isolate AAC support. |
| The downloaded file is WebM | The recorder could not select MP4. Use a browser or device with H.264 and MP4 support. Renaming the file does not convert it. |
| Audio playback is blocked | Start the export from a user gesture and allow audio playback for the tab. |
| A `SecurityError` interrupts capture | Check that every image drawn on the canvas is bundled, same-origin or served with appropriate CORS headers. |
| The tab runs out of memory | Close other exports, shorten the trip or reduce the canvas dimensions. Try 720 × 1280 for portrait video. |
| Recording is unavailable | Check whether the browser exposes `VideoEncoder`, `MediaRecorder` and `canvas.captureStream`. Try a current browser on another device if neither path works. |

## Quick validation

1. Create a short trip with two stops, a visible distance counter and a 10-second duration. Export at 30 fps without audio. Check that the first stop, arrival and final distance match the preview.
2. Add a short audio clip you own. Export again and listen for a loop and a fade at the end.
3. Start another export, cancel it and confirm that a fresh export succeeds.

For a frame-mode MP4, optionally inspect the downloaded file with FFprobe. Replace `trip.mp4` with the filename you saved.

```sh
ffprobe -v error -show_entries stream=codec_name,width,height,nb_frames,duration -of compact trip.mp4
```

Expect an H.264 video track with 300 frames and a duration of about 10 seconds. The second export should also have an AAC track. For real-time recordings, verify playback and approximate duration instead of requiring an exact frame count.
