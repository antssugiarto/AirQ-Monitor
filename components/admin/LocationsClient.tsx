'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Location } from '@/types'
import {
  Plus, Trash2, Pencil, Save, Search,
  ChevronLeft, ChevronRight, Navigation, LocateFixed,
  ArrowUpDown, ArrowUp, ArrowDown
} from 'lucide-react'
import type { Map as LeafletMap, Marker as LeafletMarker, LeafletMouseEvent } from 'leaflet'
import ModalShell from './ModalShell'

import 'leaflet/dist/leaflet.css'

const INPUT_CLS = 'w-full h-9 px-3 border text-[13px] text-[#2A2A2A] bg-white placeholder:text-[#8C8C8C] focus:outline-none transition-colors duration-200'
const INPUT_DEFAULT = 'border-[#E5E2DC] focus:border-[#2A2A2A]'
const INPUT_ERROR   = 'border-red-500 focus:border-red-500'
const BTN_PRIMARY   = 'h-9 px-4 bg-[#2A2A2A] text-white text-[13px] font-medium hover:bg-[#595959] transition-colors duration-200 disabled:opacity-40 flex items-center justify-center gap-1.5'
const BTN_SECONDARY = 'h-9 px-4 border border-[#E5E2DC] text-[13px] font-medium text-[#595959] hover:bg-[#EAE8E4] transition-colors duration-200 flex items-center justify-center gap-1.5'
const BTN_DANGER    = 'h-9 px-4 bg-red-600 text-white text-[13px] font-medium hover:bg-red-700 transition-colors duration-200 disabled:opacity-40 flex items-center justify-center gap-1.5'

function ModalLabel({ children }: { children: React.ReactNode }) {
  return <label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">{children}</label>
}

function LocationPicker({
  lat, lng, onSelect, required, error
}: {
  lat: number | null
  lng: number | null
  onSelect: (lat: number, lng: number) => void
  required?: boolean
  error?: string
}) {
  const mapRef = useRef<LeafletMap | null>(null)
  const markerRef = useRef<LeafletMarker | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [locating, setLocating] = useState(false)
  const [locError, setLocError] = useState('')

  useEffect(() => {
    let mounted = true
    if (typeof window === 'undefined') return
    if (mapRef.current) return

    import('leaflet').then(L => {
      if (!mounted) return
      if (mapRef.current) return

      if (containerRef.current && (containerRef.current as HTMLElement & { _leaflet_id?: number | null })._leaflet_id) {
        (containerRef.current as HTMLElement & { _leaflet_id?: number | null })._leaflet_id = null
      }

      delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      })

      const initLat = lat ?? -7.0
      const initLng = lng ?? 110.4
      const map = L.map(containerRef.current!, { zoomControl: true }).setView([initLat, initLng], lat ? 14 : 8)

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        className: 'grayscale opacity-80 brightness-105 contrast-90',
        maxZoom: 19
      }).addTo(map)

      if (lat && lng) {
        markerRef.current = L.marker([lat, lng], { draggable: true }).addTo(map)
        markerRef.current.on('dragend', () => {
          const pos = markerRef.current?.getLatLng()
          if (pos) onSelect(pos.lat, pos.lng)
        })
      }

      map.on('click', (e: LeafletMouseEvent) => {
        const { lat: clickLat, lng: clickLng } = e.latlng
        if (markerRef.current) {
          markerRef.current.setLatLng([clickLat, clickLng])
        } else {
          markerRef.current = L.marker([clickLat, clickLng], { draggable: true }).addTo(map)
          markerRef.current.on('dragend', () => {
            const pos = markerRef.current?.getLatLng()
            if (pos) onSelect(pos.lat, pos.lng)
          })
        }
        onSelect(clickLat, clickLng)
      })

      mapRef.current = map
      setTimeout(() => { if (mounted && mapRef.current) mapRef.current.invalidateSize() }, 250)
    })

    return () => {
      mounted = false
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; markerRef.current = null }
    }
  }, [])

  // Sinkronisasi marker ketika koordinat berubah dari luar (misal GPS)
  useEffect(() => {
    if (!mapRef.current || !lat || !lng) return
    import('leaflet').then(L => {
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng])
      } else if (mapRef.current) {
        delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl
        L.Icon.Default.mergeOptions({
          iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
          iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
          shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
        })
        markerRef.current = L.marker([lat, lng], { draggable: true }).addTo(mapRef.current)
        markerRef.current.on('dragend', () => {
          const pos = markerRef.current?.getLatLng()
          if (pos) onSelect(pos.lat, pos.lng)
        })
      }
      mapRef.current?.flyTo([lat, lng], 15, { duration: 1 })
    })
  }, [lat, lng])

  const handleGPS = () => {
    setLocating(true)
    setLocError('')
    if (!navigator.geolocation) { setLocError('Browser tidak mendukung GPS.'); setLocating(false); return }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { onSelect(coords.latitude, coords.longitude); setLocating(false) },
      () => { setLocError('Akses lokasi ditolak atau gagal.'); setLocating(false) }
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <ModalLabel>Koordinat {required && <span className="text-red-500">*</span>}</ModalLabel>
        <button
          type="button"
          onClick={handleGPS}
          disabled={locating}
          className="flex items-center gap-1.5 font-mono text-[11px] tracking-[0.1em] text-[#595959] hover:text-[#2A2A2A] disabled:opacity-50 transition-colors uppercase"
        >
          {locating ? <Navigation className="h-3.5 w-3.5 animate-pulse" /> : <LocateFixed className="h-3.5 w-3.5" />}
          {locating ? 'Mencari...' : 'Gunakan Lokasi Saya'}
        </button>
      </div>
      <div className={`w-full border ${error ? 'border-red-500' : 'border-[#E5E2DC]'}`}>
        <div ref={containerRef} className="w-full h-56 z-0" style={{ cursor: 'crosshair' }} />
      </div>
      <p className="text-[11px] text-[#8C8C8C]">
        Klik di peta untuk memilih titik, atau seret marker untuk menyesuaikan posisi.
      </p>
      {(locError || error) && <p className="text-[12px] text-red-500">{locError || error}</p>}
    </div>
  )
}

function AddLocationModal({ onClose, onAdded }: { onClose: () => void; onAdded: (l: Location) => void }) {
  const [name, setName] = useState('')
  const [lat, setLat] = useState<number | null>(null)
  const [lng, setLng] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [valErrors, setValErrors] = useState<{ name?: boolean; coords?: boolean }>({})
  const supabase = createClient()

  const handleSubmit = async (e: React.FormEvent, closeModal: () => void) => {
    e.preventDefault()
    const errors: { name?: boolean; coords?: boolean } = {}
    if (!name.trim()) errors.name = true
    if (lat === null || lng === null) errors.coords = true
    if (Object.keys(errors).length > 0) { setValErrors(errors); return }
    setValErrors({})
    setLoading(true)
    setError('')
    const { data, error: err } = await supabase
      .from('locations')
      .insert([{ name: name.trim(), latitude: lat, longitude: lng }])
      .select()
      .single()
    if (err) { setError(err.message); setLoading(false); return }
    if (data) onAdded(data as Location)
    setLoading(false)
    closeModal()
  }

  return (
    <ModalShell title="Tambah Lokasi" onClose={onClose} wide>
      {closeModal => (
        <form onSubmit={e => handleSubmit(e, closeModal)} className="p-6 space-y-5" noValidate>
          <div className="space-y-1.5">
            <ModalLabel>Nama <span className="text-red-500">*</span></ModalLabel>
            <input
              value={name}
              onChange={e => { setName(e.target.value); if (valErrors.name) setValErrors(prev => ({ ...prev, name: false })) }}
              placeholder="Nama"
              className={`${INPUT_CLS} ${valErrors.name ? INPUT_ERROR : INPUT_DEFAULT}`}
            />
            {valErrors.name && <p className="text-[12px] text-red-500">Harap lengkapi Nama</p>}
          </div>

          <LocationPicker
            lat={lat}
            lng={lng}
            onSelect={(la, lo) => { setLat(la); setLng(lo); if (valErrors.coords) setValErrors(prev => ({ ...prev, coords: false })) }}
            required
            error={valErrors.coords ? 'Harap tentukan Koordinat' : ''}
          />

          {(lat !== null && lng !== null) && (
            <div className="flex items-center gap-2 text-[12px] text-[#595959] bg-[#EAE8E4] px-3 py-2">
              <span className="font-mono">{lat.toFixed(6)}, {lng.toFixed(6)}</span>
            </div>
          )}

          {error && <p className="text-[12px] text-red-500 border-l-2 border-red-500 pl-3">{error}</p>}

          <div className="pt-2 flex gap-2.5 border-t border-[#E5E2DC]">
            <button type="button" onClick={closeModal} className={`flex-1 ${BTN_SECONDARY}`}>Batal</button>
            <button type="submit" disabled={loading} className={`flex-1 ${BTN_PRIMARY}`}>
              {loading ? 'Menambahkan...' : <><Plus className="h-3.5 w-3.5" /> Tambah</>}
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  )
}

function EditLocationModal({ location, onClose, onUpdated }: { location: Location; onClose: () => void; onUpdated: (l: Location) => void }) {
  const [name, setName] = useState(location.name)
  const [lat, setLat] = useState<number | null>(location.latitude)
  const [lng, setLng] = useState<number | null>(location.longitude)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [valErrors, setValErrors] = useState<{ name?: boolean; coords?: boolean }>({})
  const supabase = createClient()

  const handleSubmit = async (e: React.FormEvent, closeModal: () => void) => {
    e.preventDefault()
    const errors: { name?: boolean; coords?: boolean } = {}
    if (!name.trim()) errors.name = true
    if (lat === null || lng === null) errors.coords = true
    if (Object.keys(errors).length > 0) { setValErrors(errors); return }
    setValErrors({})
    setLoading(true)
    setError('')
    const { data, error: err } = await supabase
      .from('locations')
      .update({ name: name.trim(), latitude: lat, longitude: lng })
      .eq('id', location.id)
      .select()
      .single()
    if (err) { setError(err.message); setLoading(false); return }
    if (data) onUpdated(data as Location)
    setLoading(false)
    closeModal()
  }

  return (
    <ModalShell title="Ubah Lokasi" onClose={onClose} wide>
      {closeModal => (
        <form onSubmit={e => handleSubmit(e, closeModal)} className="p-6 space-y-5" noValidate>
          <div className="space-y-1.5">
            <ModalLabel>Nama <span className="text-red-500">*</span></ModalLabel>
            <input
              value={name}
              onChange={e => { setName(e.target.value); if (valErrors.name) setValErrors(prev => ({ ...prev, name: false })) }}
              placeholder="Nama"
              className={`${INPUT_CLS} ${valErrors.name ? INPUT_ERROR : INPUT_DEFAULT}`}
            />
            {valErrors.name && <p className="text-[12px] text-red-500">Harap lengkapi Nama</p>}
          </div>

          <LocationPicker
            lat={lat}
            lng={lng}
            onSelect={(la, lo) => { setLat(la); setLng(lo); if (valErrors.coords) setValErrors(prev => ({ ...prev, coords: false })) }}
            required
            error={valErrors.coords ? 'Harap tentukan Koordinat' : ''}
          />

          {(lat !== null && lng !== null) && (
            <div className="flex items-center gap-2 text-[12px] text-[#595959] bg-[#EAE8E4] px-3 py-2">
              <span className="font-mono">{lat.toFixed(6)}, {lng.toFixed(6)}</span>
            </div>
          )}

          {error && <p className="text-[12px] text-red-500 border-l-2 border-red-500 pl-3">{error}</p>}

          <div className="pt-2 flex gap-2.5 border-t border-[#E5E2DC]">
            <button type="button" onClick={closeModal} className={`flex-1 ${BTN_SECONDARY}`}>Batal</button>
            <button type="submit" disabled={loading} className={`flex-1 ${BTN_PRIMARY}`}>
              {loading ? 'Menyimpan...' : <><Save className="h-3.5 w-3.5" /> Simpan</>}
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  )
}

function DeleteLocationModal({ location, onClose, onDeleted }: { location: Location; onClose: () => void; onDeleted: (id: string) => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  const handleDelete = async (closeModal: () => void) => {
    setLoading(true)
    setError('')
    const { error: err } = await supabase.from('locations').delete().eq('id', location.id)
    if (err) { setError(err.message); setLoading(false) }
    else { onDeleted(location.id); setLoading(false); closeModal() }
  }

  return (
    <ModalShell title="Hapus Lokasi" onClose={onClose}>
      {closeModal => (
        <div className="p-6 space-y-5">
          <div>
            <p className="text-[14px] font-medium text-[#2A2A2A] mb-1">Hapus &ldquo;{location.name}&rdquo;?</p>
            <p className="text-[13px] text-[#595959]">
              Perangkat yang terhubung ke lokasi ini akan kehilangan keterangan lokasinya. Tindakan ini tidak bisa dibatalkan.
            </p>
          </div>
          {error && <p className="text-[12px] text-red-500">{error}</p>}
          <div className="flex gap-2.5 pt-2 border-t border-[#E5E2DC]">
            <button type="button" onClick={closeModal} disabled={loading} className={`flex-1 ${BTN_SECONDARY}`}>Batal</button>
            <button type="button" onClick={() => handleDelete(closeModal)} disabled={loading} className={`flex-1 ${BTN_DANGER}`}>
              {loading ? 'Menghapus...' : <><Trash2 className="h-3.5 w-3.5" /> Hapus</>}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  )
}

export default function LocationsClient({ initialLocations }: { initialLocations: Location[] }) {
  const router = useRouter()
  const [locations, setLocations] = useState<Location[]>(initialLocations)
  const [showAdd, setShowAdd] = useState(false)
  const [editLoc, setEditLoc] = useState<Location | null>(null)
  const [deleteLoc, setDeleteLoc] = useState<Location | null>(null)
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortColumn, setSortColumn] = useState<string | null>(null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')

  const handleSort = (col: string) => {
    if (sortColumn === col) setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    else { setSortColumn(col); setSortDirection('asc') }
  }

  const getSortIcon = (col: string) => {
    if (sortColumn !== col) return <ArrowUpDown className="h-3 w-3 text-[#8C8C8C]" />
    return sortDirection === 'asc' ? <ArrowUp className="h-3 w-3 text-[#2A2A2A]" /> : <ArrowDown className="h-3 w-3 text-[#2A2A2A]" />
  }

  const filtered = locations.filter(l => l.name.toLowerCase().includes(search.toLowerCase()))

  const sorted = [...filtered].sort((a, b) => {
    if (!sortColumn) return 0
    let aVal: string | number = ''
    let bVal: string | number = ''
    if (sortColumn === 'name') { aVal = a.name; bVal = b.name }
    else if (sortColumn === 'no') { aVal = locations.findIndex(l => l.id === a.id); bVal = locations.findIndex(l => l.id === b.id) }
    if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1
    if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1
    return 0
  })

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const paginated = sorted.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <>
      <div className="pb-6 md:pb-8 border-b border-[#E5E2DC] mb-8">
        <p className="font-mono text-[11px] md:text-[12px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-2">
          Pengelolaan
        </p>
        <h1 className="text-[26px] md:text-[32px] font-bold text-[#2A2A2A] leading-tight tracking-tight">
          Lokasi
        </h1>
        <p className="text-[14px] md:text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
          Kelola titik lokasi pemantauan kualitas udara.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="relative w-full max-w-xs min-w-[160px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8C8C8C] pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => { setSearch(e.target.value); setCurrentPage(1) }}
            placeholder="Cari lokasi..."
            className="w-full h-9 pl-9 pr-4 border border-[#E5E2DC] bg-white text-[13px] text-[#2A2A2A] placeholder:text-[#8C8C8C] focus:outline-none focus:border-[#2A2A2A] transition-colors duration-200"
          />
        </div>
        <button onClick={() => setShowAdd(true)} className={`${BTN_PRIMARY} shrink-0`}>
          <Plus className="h-3.5 w-3.5" /> Tambah
        </button>
      </div>

      <div className="border border-[#E5E2DC]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px]">
            <thead>
              <tr className="border-b border-[#E5E2DC]">
                {[
                  { key: 'no',     label: 'No',        w: 'w-12', noSort: true },
                  { key: 'name',   label: 'Nama',      w: '',     noSort: false },
                  { key: 'coords', label: 'Koordinat', w: '',     noSort: true },
                ].map(col => (
                  <th
                    key={col.key}
                    onClick={col.noSort ? undefined : () => handleSort(col.key)}
                    className={`px-5 py-3.5 text-left ${col.w} ${col.noSort ? '' : 'cursor-pointer hover:bg-[#EAE8E4] transition-colors duration-150'}`}
                  >
                    <div className="flex items-center gap-1.5 select-none whitespace-nowrap">
                      <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                        {col.label}
                      </span>
                      {!col.noSort && getSortIcon(col.key)}
                    </div>
                  </th>
                ))}
                <th className="px-5 py-3.5 text-center">
                  <span className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">Aksi</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E2DC]">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 h-[56px] text-center">
                    {search ? (
                      <p className="text-[13px] text-[#8C8C8C]">Tidak ada lokasi yang cocok dengan &ldquo;<span className="font-medium text-[#2A2A2A]">{search}</span>&rdquo;.</p>
                    ) : (
                      <p className="text-[13px] text-[#8C8C8C]">Belum ada lokasi yang didaftarkan.</p>
                    )}
                  </td>
                </tr>
              ) : (
                paginated.map((loc, i) => (
                  <tr key={loc.id} className="hover:bg-[#EAE8E4] transition-colors duration-150">
                    <td className="px-5 py-3.5 font-mono text-[12px] text-[#8C8C8C] tabular-nums">
                      {(safePage - 1) * pageSize + i + 1}
                    </td>
                    <td className="px-5 py-3.5 text-[13px] font-medium text-[#2A2A2A]">{loc.name}</td>
                    <td className="px-5 py-3.5">
                      {loc.latitude && loc.longitude ? (
                        <span className="font-mono text-[12px] text-[#595959]">
                          {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                        </span>
                      ) : (
                        <span className="text-[13px] text-[#8C8C8C]">Belum diatur</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-center gap-0.5">
                        <button onClick={() => setEditLoc(loc)} title="Ubah"
                          className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-amber-600 hover:bg-amber-50 transition-colors duration-150">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => setDeleteLoc(loc)} title="Hapus"
                          className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-red-600 hover:bg-red-50 transition-colors duration-150">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 py-3.5 border-t border-[#E5E2DC] flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-[13px] text-[#595959]">
            <span>Menampilkan</span>
            <select
              value={pageSize}
              onChange={e => { setPageSize(Number(e.target.value)); setCurrentPage(1) }}
              className="h-7 px-2 border border-[#E5E2DC] bg-white text-[#2A2A2A] text-[12px] focus:outline-none focus:border-[#2A2A2A] transition-colors"
            >
              {[5, 10, 25, 50].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span>dari {sorted.length} lokasi</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={safePage === 1}
              className="h-7 w-7 border border-[#E5E2DC] flex items-center justify-center text-[#8C8C8C] hover:bg-[#EAE8E4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-150">
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
              <button key={page} onClick={() => setCurrentPage(page)}
                className={`h-7 w-7 font-mono text-[12px] font-medium transition-colors duration-150 ${page === safePage ? 'bg-[#2A2A2A] text-white' : 'border border-[#E5E2DC] text-[#595959] hover:bg-[#EAE8E4]'}`}>
                {page}
              </button>
            ))}
            <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={safePage === totalPages}
              className="h-7 w-7 border border-[#E5E2DC] flex items-center justify-center text-[#8C8C8C] hover:bg-[#EAE8E4] disabled:opacity-30 disabled:cursor-not-allowed transition-colors duration-150">
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {showAdd   && <AddLocationModal onClose={() => setShowAdd(false)} onAdded={l => { setLocations([l, ...locations]); router.refresh() }} />}
      {editLoc   && <EditLocationModal location={editLoc} onClose={() => setEditLoc(null)} onUpdated={l => { setLocations(locations.map(x => x.id === l.id ? l : x)); router.refresh() }} />}
      {deleteLoc && <DeleteLocationModal location={deleteLoc} onClose={() => setDeleteLoc(null)} onDeleted={id => { setLocations(locations.filter(x => x.id !== id)); router.refresh() }} />}
    </>
  )
}
