# Landing Assist
![Site](https://img.shields.io/website?url=https%3A%2F%2Flandingassist.moverperfect.com)
![GitHub last commit](https://img.shields.io/github/last-commit/moverperfect/landingassist?label=last%20activity)
![GitHub issues](https://img.shields.io/github/issues-raw/moverperfect/landingassist)
[![MegaLinter](https://github.com/moverperfect/landingassist/workflows/MegaLinter/badge.svg?branch=main)](https://github.com/moverperfect/landingassist/actions?query=workflow%3AMegaLinter+branch%3Amain)
![GitHub](https://img.shields.io/github/license/moverperfect/landingassist)

Landing Assist is a site that helps beginner skydivers to land accurately. This project provides a simple and interactive way to plan a landing pattern, considering variables such as wind speed, wind direction, and canopy speed. The site is built using HTML, CSS, and JavaScript, and uses the Leaflet library for the map functionality.

## Features
* 19 UK drop zones (civilian, tandem and military), searchable; "use my location" picks the nearest within 5 km, or plans where you are
* Tap the map to set the landing point; it's remembered for each drop zone on your device
* Live forecast winds for the drop zone from [Open-Meteo](https://open-meteo.com/), averaged over each leg's heights: downwind, base and final
* An hour slider over the next 48 hours, drawn on the wind at the ground and at the top of the pattern, with your canopy's speed marked
* Tap a leg to see or override its wind; each leg shows its crab angle
* Refuses to plan a leg the canopy can't fly (no headway, or in straight flight a crosswind it can't crab against), and cautions when a higher leg's wind is as fast as the canopy
* Left-hand or right-hand pattern, straight flight (crabbing) or facing along each leg
* Settings for canopy speed, glide ratio, and downwind, base and final heights
* Speeds in knots, mph or km/h; switching converts what's already entered
* Phone first: a full-screen aerial map with the controls floating over it

## Development
TypeScript, built with Vite, tested with Vitest:
* `src/pattern.ts`: the landing pattern maths, flying each leg in its own wind
* `src/forecast.ts`: reads Open-Meteo's winds by height and averages them over a leg
* `src/dropZones.ts`: the drop zones and their landing areas; approximate ones are best guesses from several years of aerial photos, checked against British Skydiving, OpenStreetMap and the UK AIP
* `src/location.ts`: nearest drop zone, and rounding a position before it's sent for a forecast
* `src/hourChart.ts`: the wind drawn behind the hour slider
* `src/speedUnits.ts`: speeds in the chosen unit; the rest of the code holds them in mph
* `src/map.ts`: the Leaflet map; `src/picker.ts`: the drop-zone sheet; `src/main.ts`: the controls and dialogs

Each has its tests next to it (`*.test.ts`). Browser tests in `e2e/` drive the built page in a phone-sized Chromium with Playwright, answering Open-Meteo with made-up figures.

```sh
pnpm install
pnpm dev     # http://localhost:5173
pnpm test
pnpm build   # into dist/
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

## Aerial photos
Esri World Imagery, from [ArcGIS Location Platform](https://location.arcgis.com): 2 million tiles a month free, then it stops until the next month. It needs an API key with the basemaps privilege, given to the build as `VITE_ESRI_KEY`:
* on Cloudflare, a build variable (Worker > Settings > Build); the build fails without it
* locally, a line in `.env`, which git ignores; without it the map has a plain background

Keys last at most a year. If the photos stop, the pattern is still drawn on a plain background, with a message. A fork needs its own key.

## Analytics
[Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/) counts page views. It sets no cookies and doesn't track visitors across sites.

## Hosting
The built `dist/` is served by a Cloudflare Worker (`wrangler.jsonc`) at `landingassist.moverperfect.com`. Cloudflare Workers Builds deploys `main` on every merge and builds a preview for each pull request; `wrangler deploy` runs `pnpm build` first.

## GitHub Actions
This project uses the following GitHub Actions:

* Dependabot is fully enabled to automatically check for and update dependencies
* MegaLinter lints every push and pull request, and is the required check for merging into main
* CI typechecks, runs the unit and browser tests and builds, on every push to main and every pull request

## License
This project is licensed under the GNU General Public License v3.0.

## Usage
To use the site, visit <https://landingassist.moverperfect.com>

Landing Assist is a planning aid only. Always fly your drop zone's landing pattern and follow your instructor's briefing.

## Contributing
Contributions to this project are welcome. To contribute, please fork the repository and submit a pull request with your changes.

## Acknowledgements
This project uses the following libraries:

* Bootstrap for styling
* GeographicLib for geodesic calculations
* Leaflet for the map functionality
* [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) for the aerial photos
* [Open-Meteo](https://open-meteo.com/) for forecast winds (CC BY 4.0)

## Authors
[moverperfect](https://github.com/moverperfect)
