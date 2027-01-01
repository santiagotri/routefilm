# How Routefilm renders a trip

Routefilm draws each frame at a requested time in seconds. Preview, scrubbing and video export share the same drawing code. A slow encoder can take longer to render a frame without changing where the vehicle appears on the timeline.

| File | Responsibility |
| --- | --- |
| [`js/animation.js`](../js/animation.js) | Plans the journey, samples time, positions the camera and draws the overlays |
| [`js/planet.js`](../js/planet.js) | Renders the globe and vehicles, with a software fallback |
| [`js/models.js`](../js/models.js) | Stores the packed geometry and paint colors of the four vehicles |
| [`assets/earth.jpg`](../assets/earth.jpg) | Supplies the global satellite texture |

## From stops to frames

`RFVideo.makePlan(project)` converts each pair of consecutive stops into a leg. The departure stop selects the mode of transport. The plan reserves time for the opening and closing shots, then divides the remaining time among the legs. Longer journeys get more screen time. Returning to a previous stop adds another leg.

`plan.sample(t)` locates the current leg by binary search. It returns both the fraction of elapsed time and the eased progress used to move the vehicle. The distance display adds that same fraction of the current leg's distance to the sum of all completed legs.

The counter uses [GeographicLib](../licenses/GeographicLib.txt) to calculate the shortest surface distance between consecutive coordinates on the WGS84 ellipsoid. Routefilm rounds the cumulative result for display. The illustrated curves can deviate from the direct path for clarity. The number is an estimate and can differ from an actual road, rail, ferry or flight distance.

## Globe and camera

The camera targets a point on a unit sphere. Longitude and latitude enter the planner in degrees. The renderer receives a rotated local basis, a camera distance in Earth radii, a tilt in radians, and a focal length and principal point in canvas pixels.

For each pixel, a WebGL 2 fragment shader intersects the viewing ray with the sphere. It transforms the intersection into geographic coordinates and samples the north-up equirectangular map. Longitude wraps at the antimeridian. The shader adjusts the texture derivatives there so a crossing does not produce a blurred vertical seam. It also shades the horizon, atmosphere and sky.

The base image is adapted from NASA Earth Observatory's [Blue Marble Next Generation with Topography and Bathymetry](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography-bathymetry/). The renderer can work from the bundled image alone.

### Optional geographic detail

`globe.setTiles(tiles)` accepts decoded images supplied by the caller. Each tile has an `image`, a stable `key` and a `bbox` in degrees ordered as `[west, south, east, north]`. Supply equirectangular images in increasing order of detail. Reproject Web Mercator imagery before passing it to the renderer.

The shader blends the edges of visible tiles into the underlying map. The renderer limits the number of simultaneous overlays and evicts old GPU textures. Passing an empty array clears the overlays. The renderer itself makes no network requests.

## Vehicles and compositing

The airplane, car, train and ferry are original procedural meshes created for this project. Their geometry and paint schemes were built from geometric primitives and cross sections. **The meshes have no third-party model license or attribution requirement.** Credits for the map, flags, fonts and other dependencies are separate.

Each Base64-encoded triangle occupies 21 bytes after decoding. Nine little-endian signed 16-bit integers store three vertices. Divide each coordinate by 64,000 to recover model units. The last three bytes store the face's sRGB color. Each vehicle is one unit long and points along positive Y. The renderer calculates face normals on first use and reuses the vertex buffers.

The vehicle's heading comes from nearby projected points on the route. A separate WebGL canvas draws the shaded mesh with depth testing. The 2D output canvas combines the globe, route lines, vehicle, city labels, country and date, and distance counter. The animation scales its layout relative to the shorter side of the frame so labels remain legible across output sizes.

## Runtime behavior

Reuse one `TravelGlobe` instance for successive frames and call `dispose()` when retiring it. If a WebGL 2 context is unavailable or lost, the affected renderer can switch to software. The software globe samples the base texture at reduced resolution and skips detail tiles. The software vehicle renderer rasterizes the same triangles with a depth buffer. Check the browser console for errors and `globe.hardware` for the active globe rendering mode.
