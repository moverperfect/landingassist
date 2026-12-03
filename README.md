# Landing Assist
![Site](https://img.shields.io/website?url=https%3A%2F%2Flandingassist.moverperfect.com)
![GitHub last commit](https://img.shields.io/github/last-commit/moverperfect/landingassist?label=last%20activity)
![GitHub issues](https://img.shields.io/github/issues-raw/moverperfect/landingassist)
[![MegaLinter](https://github.com/moverperfect/landingassist/workflows/MegaLinter/badge.svg?branch=main)](https://github.com/moverperfect/landingassist/actions?query=workflow%3AMegaLinter+branch%3Amain)
![GitHub](https://img.shields.io/github/license/moverperfect/landingassist)

Landing Assist is a site that helps beginner skydivers to land accurately. This project provides a simple and interactive way to plan a landing pattern, considering variables such as wind speed, wind direction, and canopy speed. The site is built using HTML, CSS, and JavaScript, and uses the Leaflet library for the map functionality.

## Features
* Select a drop zone from a dropdown list
* Input wind speed, wind direction (where the wind blows from), and canopy speed
* Warns instead of drawing a pattern when the inputs can't make one, such as wind as fast as the canopy
* Choose between a left-hand or right-hand landing pattern
* Choose Straight Flight (two 90° turns, crabbing into the wind on base) or assume the parachutist faces perpendicular to the wind during the crosswind section
* Optional advanced settings for downwind height, base height, and final height
* Displays landing pattern on a map with Bing Aerial imagery
* Calculates and displays the crab angle

## Development
TypeScript, built with Vite, tested with Vitest. The landing pattern maths lives in `src/pattern.ts`, with its tests in `src/pattern.test.ts`; `src/main.ts` draws the map and reads the form.

```sh
pnpm install
pnpm dev     # http://localhost:5173
pnpm test
pnpm build   # into dist/
```

## Hosting
The built `dist/` is served by a Cloudflare Worker (`wrangler.jsonc`) at `landingassist.moverperfect.com`. Cloudflare Workers Builds deploys `main` on every merge and builds a preview for each pull request; `wrangler deploy` runs `pnpm build` first.

## GitHub Actions
This project uses the following GitHub Actions:

* Dependabot is fully enabled to automatically check for and update dependencies
* MegaLinter lints every push and pull request, and is the required check for merging into main
* CI typechecks, tests and builds every push to main and every pull request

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

## Authors
[moverperfect](https://github.com/moverperfect)
