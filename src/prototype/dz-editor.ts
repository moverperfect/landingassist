// PROTOTYPE (throwaway, never merge): drag each drop zone's landing target to the exact spot.
// Edits save to dz-edits.json in this worktree through the Vite dev server (vite.config.ts).
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { BingAerialLayer } from '../map'

type Status = 'confirmed' | 'sourced' | 'guess' | 'airfield'
interface Point { lat: number, lng: number }
interface DropZone {
  name: string
  value: string
  type?: string
  operator?: string
  website?: string
  airfield?: Point & { source?: string }
  target: Point
  original: Point & { source?: string }
  status: Status
  notes?: string
  excluded?: boolean
}

const STATUS_TEXT: Record<Status, string> = {
  confirmed: 'confirmed by you',
  sourced: 'from a published source',
  guess: 'best guess from imagery',
  airfield: 'airfield reference point only'
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T
let zones: DropZone[] = []
let current = 0
let saveTimer: number | undefined

const map = L.map($('map'), { center: [52.89, -0.9], zoom: 16 })
new BingAerialLayer('', { attribution: '&copy; Bing Maps', maxZoom: 19, maxNativeZoom: 19 }).addTo(map)
const target = L.marker([0, 0], { draggable: true, autoPan: true }).addTo(map)
const airfield = L.circleMarker([0, 0], { radius: 6, color: '#fff', weight: 2, fillColor: '#dc3545', fillOpacity: 1 }).addTo(map)
const original = L.circleMarker([0, 0], { radius: 5, color: '#000', weight: 1, fillColor: '#fd7e14', fillOpacity: 0.9 }).addTo(map)
airfield.bindTooltip('Airfield reference point')
original.bindTooltip('Original guess / source')

function save (): void {
  $('saved').textContent = 'saving…'
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    fetch('/__dz', { method: 'POST', body: JSON.stringify(zones) })
      .then(r => { $('saved').textContent = r.ok ? `saved ${new Date().toLocaleTimeString()}` : 'SAVE FAILED' })
      .catch(() => { $('saved').textContent = 'SAVE FAILED' })
  }, 300)
}

function renderList (): void {
  const filter = $<HTMLInputElement>('search').value.toLowerCase()
  const list = $('list')
  for (const el of [...list.querySelectorAll('.dz')]) el.remove()
  zones.forEach((dz, i) => {
    if (filter !== '' && !dz.name.toLowerCase().includes(filter)) return
    const row = document.createElement('div')
    row.className = `dz${i === current ? ' current' : ''}${dz.excluded === true ? ' out' : ''}`
    const badge = document.createElement('span')
    badge.className = `badge ${dz.excluded === true ? 'excluded' : dz.status}`
    badge.textContent = dz.excluded === true ? 'left out' : dz.status
    row.append(dz.name, badge)
    const small = document.createElement('small')
    small.textContent = [dz.type, dz.original.source].filter(Boolean).join(' · ')
    row.append(small)
    row.onclick = () => show(i)
    list.append(row)
  })
}

function show (i: number): void {
  current = (i + zones.length) % zones.length
  const dz = zones[current]
  if (dz === undefined) return
  $('title').textContent = `${current + 1}/${zones.length} ${dz.name}`
  target.setLatLng(dz.target)
  original.setLatLng(dz.original)
  if (dz.airfield !== undefined) airfield.setLatLng(dz.airfield).addTo(map)
  else airfield.remove()
  map.setView(dz.target, 17)
  const info = $('info')
  info.replaceChildren()
  const status = document.createElement('b')
  status.textContent = `Target: ${STATUS_TEXT[dz.status]}. `
  info.append(status, `${dz.target.lat.toFixed(6)}, ${dz.target.lng.toFixed(6)}. `)
  if (dz.original.source !== undefined) info.append(`Original: ${dz.original.source}. `)
  if (dz.notes !== undefined) info.append(`Notes: ${dz.notes} `)
  if (dz.website !== undefined) {
    const a = document.createElement('a')
    a.href = dz.website
    a.target = '_blank'
    a.textContent = dz.website
    info.append(a)
  }
  info.append(' · Drag the marker, or click the map, to move the target.')
  $('exclude').textContent = dz.excluded === true ? 'Put back in the app' : 'Leave out of the app'
  renderList()
}

function moveTarget (to: L.LatLng): void {
  const dz = zones[current]
  if (dz === undefined) return
  dz.target = { lat: Number(to.lat.toFixed(6)), lng: Number(to.lng.toFixed(6)) }
  dz.status = 'confirmed'
  target.setLatLng(to)
  save()
  show(current)
}

target.on('dragend', () => moveTarget(target.getLatLng()))
map.on('click', (e: L.LeafletMouseEvent) => moveTarget(e.latlng))
$('prev').onclick = () => show(current - 1)
$('next').onclick = () => show(current + 1)
$('confirm').onclick = () => moveTarget(target.getLatLng())
$('reset').onclick = () => {
  const dz = zones[current]
  if (dz === undefined) return
  dz.target = { lat: dz.original.lat, lng: dz.original.lng }
  dz.status = dz.original.source?.startsWith('guess') === true ? 'guess' : 'sourced'
  save()
  show(current)
}
$('exclude').onclick = () => {
  const dz = zones[current]
  if (dz === undefined) return
  dz.excluded = dz.excluded !== true
  save()
  show(current)
}
$('search').addEventListener('input', renderList)
addEventListener('keydown', e => {
  if ((e.target as HTMLElement).matches('input')) return
  if (e.key === 'ArrowRight') show(current + 1)
  if (e.key === 'ArrowLeft') show(current - 1)
})

fetch('/__dz').then(async r => await r.json()).then((data: DropZone[]) => {
  zones = data
  if (zones.length === 0) $('title').textContent = 'No drop zones loaded yet'
  else show(0)
}).catch(error => { $('title').textContent = `Couldn't load: ${String(error)}` })
