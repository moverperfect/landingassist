/* global GeographicLib, L, selectedCoords */

function calculateDestination (lat, lng, distance, bearing) {
  const geodesic = GeographicLib.Geodesic.WGS84
  const result = geodesic.Direct(lat, lng, bearing, distance * 0.3048)
  return {
    lat: result.lat2,
    lng: result.lon2
  }
}

class BingLayer extends L.TileLayer {
  toQuadKey (x, y, z) {
    let index = ''
    for (let i = z; i > 0; i--) {
      let b = 0
      const mask = 1 << (i - 1)
      if ((x & mask) !== 0) b++
      if ((y & mask) !== 0) b += 2
      index += b.toString()
    }
    return index
  }

  getTileUrl (coords) {
    const quadkey = this.toQuadKey(coords.x, coords.y, coords.z) // eslint-disable-line no-undef
    const subdomain = this._getSubdomain(coords)
    const hasStyle = typeof this.options.style === 'string'
    const url = L.Util.template(this._url, {
      q: quadkey,
      s: subdomain
    })
    return hasStyle ? `${url}&st=${this.options.style}` : url
  }
}

const layer = new BingLayer(
  'https://t{s}.tiles.virtualearth.net/tiles/a{q}.jpeg?g=1398',
  {
    subdomains: ['0', '1', '2', '3', '4'],
    attribution: '&copy; <a href="https://bing.com/maps">Bing Maps</a>'
  }
)

const map = L.map(document.querySelector('#map'), {
  layers: [layer],
  center: selectedCoords,
  zoom: 16
})

const landingPattern = L.polyline(
  [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0]
  ],
  {
    color: 'yellow'
  }
).addTo(map)

const crabLine = L.polyline(
  [
    [0, 0],
    [0, 0]
  ],
  {
    color: 'yellow',
    dashArray: '5,10'
  }
).addTo(map)

const marker = L.marker(selectedCoords).addTo(map)

// Shown on the map, in place of the pattern, when the inputs can't make one
// (below the zoom buttons, so it never covers them).
const patternWarning = L.DomUtil.create('p', 'alert alert-danger fw-bold')
patternWarning.id = 'pattern-warning'
patternWarning.setAttribute('role', 'alert')
patternWarning.hidden = true
L.DomEvent.disableClickPropagation(patternWarning)
L.DomEvent.disableScrollPropagation(patternWarning)
const WarningControl = L.Control.extend({ onAdd: () => patternWarning })
new WarningControl({ position: 'topleft' }).addTo(map)

function onMapClick (e) {
  marker.setLatLng(e.latlng)
  updateLandingPattern()
}

function updateLandingPattern () {
  const windSpeedInput = document.getElementById('wind-speed')
  const windBearingInput = document.getElementById('wind-bearing')
  const rightHandPatternCheckbox =
    document.getElementById('right-hand-pattern')
  const straightFlightCheckbox = document.getElementById('straight-flight')
  const downWindHeightInput = document.getElementById('downwind-height')
  const baseHeightInput = document.getElementById('base-height')
  const finalHeightInput = document.getElementById('final-height')
  const canopySpeedInput = document.getElementById('canopy-speed')
  const glideRatioInput = document.getElementById('glide-ratio')

  const windSpeed = parseFloat(windSpeedInput.value)
  const windBearing = parseFloat(windBearingInput.value)
  const rightHandPattern = rightHandPatternCheckbox.checked
  const straightFlight = straightFlightCheckbox.checked
  const downWindHeight = parseFloat(downWindHeightInput.value)
  const baseHeight = parseFloat(baseHeightInput.value)
  const finalHeight = parseFloat(finalHeightInput.value)
  const canopySpeed = parseFloat(canopySpeedInput.value)
  const glideRatio = parseFloat(glideRatioInput.value)

  const warning = getInputWarning({
    windSpeed,
    windBearing,
    canopySpeed,
    glideRatio,
    downWindHeight,
    baseHeight,
    finalHeight
  })
  patternWarning.textContent = warning
  patternWarning.hidden = !warning
  document.getElementById('crab-angle-p').hidden = Boolean(warning)
  if (warning) {
    landingPattern.setLatLngs([])
    crabLine.setLatLngs([])
    return
  }

  const landingCoords = marker.getLatLng()
  const finalCoords = calculateFinal(
    landingCoords,
    glideRatio,
    windSpeed,
    canopySpeed,
    windBearing,
    finalHeight
  )

  let baseCoords
  if (straightFlight) {
    const baseDistance =
      (baseHeight - finalHeight) *
      glideRatio *
      (Math.sqrt(canopySpeed ** 2 - windSpeed ** 2) / canopySpeed)
    const baseBearing = windBearing + 90 * (rightHandPattern ? -1 : 1) + 180

    baseCoords = calculateDestination(
      finalCoords.lat,
      finalCoords.lng,
      baseDistance,
      baseBearing
    )

    const crabAngle = (
      (Math.asin(windSpeed / canopySpeed) * 180) /
      Math.PI
    ).toFixed(2)
    document.getElementById('crab-angle').textContent = crabAngle

    const crabBearingCoord = calculateDestination(
      baseCoords.lat,
      baseCoords.lng,
      0.5 * baseDistance,
      baseBearing + 180 - (rightHandPattern ? -1 : 1) * crabAngle
    )
    const crabLineLatLngs = [baseCoords, crabBearingCoord]
    crabLine.setLatLngs(crabLineLatLngs)
  } else {
    const baseDistance =
      (baseHeight - finalHeight) *
      glideRatio *
      (Math.sqrt(canopySpeed ** 2 + windSpeed ** 2) / canopySpeed)
    const baseBearing =
      windBearing +
      (rightHandPattern ? 1 : -1) *
        ((Math.atan(canopySpeed / windSpeed) * 180) / Math.PI)

    baseCoords = calculateDestination(
      finalCoords.lat,
      finalCoords.lng,
      baseDistance,
      baseBearing
    )

    const crabAngle = (
      90 -
      (Math.atan(canopySpeed / windSpeed) * 180) / Math.PI
    ).toFixed(2)

    document.getElementById('crab-angle').textContent = crabAngle

    const crabBearingCoord = calculateDestination(
      baseCoords.lat,
      baseCoords.lng,
      0.5 * baseDistance,
      baseBearing + 180 - (rightHandPattern ? -1 : 1) * crabAngle
    )
    const crabLineLatLngs = [baseCoords, crabBearingCoord]
    crabLine.setLatLngs(crabLineLatLngs)
  }

  const downWindDistance =
    (downWindHeight - baseHeight) *
    glideRatio *
    ((windSpeed + canopySpeed) / canopySpeed)
  const downWindBearing = windBearing

  const downWindCoords = calculateDestination(
    baseCoords.lat,
    baseCoords.lng,
    downWindDistance,
    downWindBearing
  )
  landingPattern.setLatLngs([
    landingCoords,
    finalCoords,
    baseCoords,
    downWindCoords
  ])
}

// Returns why no pattern can be drawn for these inputs, or null when it can.
function getInputWarning ({
  windSpeed,
  windBearing,
  canopySpeed,
  glideRatio,
  downWindHeight,
  baseHeight,
  finalHeight
}) {
  // Negated comparisons so that blank (NaN) inputs fail too
  if (!(windSpeed >= 0)) return 'Enter a wind speed of 0 or more.'
  if (!Number.isFinite(windBearing)) return 'Enter a wind direction in degrees.'
  if (!(canopySpeed > 0)) return 'Enter a canopy speed above 0.'
  if (!(glideRatio > 0)) return 'Enter a glide ratio above 0.'
  if (windSpeed >= canopySpeed) {
    return 'The wind is as fast as or faster than your canopy, so you would ' +
      'make no headway or go backwards on final. No pattern can be planned: ' +
      'talk to your instructor before jumping.'
  }
  if (!(downWindHeight > baseHeight && baseHeight > finalHeight && finalHeight > 0)) {
    return 'Heights must go downwind > base > final > 0 ft.'
  }
  return null
}

function calculateFinal (
  startPoint,
  glideRatio,
  windSpeed,
  canopySpeed,
  windBearing,
  finalHeight
) {
  const finalDistance =
    finalHeight * glideRatio * (1 - windSpeed / canopySpeed)
  const finalBearing = windBearing + 180
  const finalCoords = calculateDestination(
    startPoint.lat,
    startPoint.lng,
    finalDistance,
    finalBearing
  )
  return finalCoords
}

map.on('click', onMapClick)
onMapClick({
  latlng: [52.8906, -0.905659]
})
