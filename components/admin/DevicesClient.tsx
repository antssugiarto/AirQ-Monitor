'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Device, Location, DeviceStatus } from '@/types'
import { DEVICE_OFFLINE_THRESHOLD_MS } from '@/lib/utils/deviceStatus'
import {
  Plus, Trash2, Eye, Pencil, Save,
  Search, ChevronLeft, ChevronRight,
  ArrowUpDown, ArrowUp, ArrowDown,
  Copy, Check, FileSpreadsheet
} from 'lucide-react'
import ModalShell from './ModalShell'

type DeviceWithLocation = Device & {
  locations: { id: string; name: string; latitude: number | null; longitude: number | null } | null
}

const INPUT_CLS = 'w-full h-9 px-3 border text-[13px] text-[#2A2A2A] bg-white placeholder:text-[#8C8C8C] focus:outline-none transition-colors duration-200'
const INPUT_DEFAULT = 'border-[#E5E2DC] focus:border-[#2A2A2A]'
const INPUT_ERROR   = 'border-red-500 focus:border-red-500'
const INPUT_OK      = 'border-emerald-500 bg-emerald-50/30'
const BTN_PRIMARY   = 'h-9 px-4 bg-[#2A2A2A] text-white text-[13px] font-medium hover:bg-[#595959] transition-colors duration-200 disabled:opacity-40 flex items-center justify-center gap-1.5'
const BTN_SECONDARY = 'h-9 px-4 border border-[#E5E2DC] text-[13px] font-medium text-[#595959] hover:bg-[#EAE8E4] transition-colors duration-200 flex items-center justify-center gap-1.5'
const BTN_DANGER    = 'h-9 px-4 bg-red-600 text-white text-[13px] font-medium hover:bg-red-700 transition-colors duration-200 disabled:opacity-40 flex items-center justify-center gap-1.5'

function StatusText({ status }: { status: string }) {
  const colors: Record<string, string> = {
    Aktif:       'text-emerald-600',
    Nonaktif:    'text-red-500',
    'Non Aktif': 'text-red-500',
    Bermasalah:  'text-amber-500',
    Online:      'text-emerald-600',
    Offline:     'text-red-500',
  }
  const displayStatus = status === 'Non Aktif' ? 'Nonaktif' : status
  return <span className={`text-[13px] font-medium ${colors[status] || 'text-[#8C8C8C]'}`}>{displayStatus}</span>
}

function ModalLabel({ children }: { children: React.ReactNode }) {
  return <label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">{children}</label>
}

function generateDeviceId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let id = ''
  for (let i = 0; i < 10; i++) {
    id += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  return id
}

function AddDeviceModal({ onClose, onAdded, locations }: { onClose: () => void; onAdded: (d: DeviceWithLocation) => void; locations: Location[] }) {
  const [name, setName] = useState('')
  const [locationId, setLocationId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [valErrors, setValErrors] = useState<{ name?: boolean }>({})
  const supabase = createClient()

  const handleSubmit = async (e: React.FormEvent, closeModal: () => void) => {
    e.preventDefault()
    if (!name.trim()) { setValErrors({ name: true }); return }
    setValErrors({})
    setLoading(true)
    setError('')
    const newId = generateDeviceId()
    const { data, error: err } = await supabase
      .from('devices')
      .insert([{ id: newId, name: name.trim(), location_id: locationId || null, is_active: true }])
      .select('*, locations(*)')
      .single()
    if (err) { setError(err.message); setLoading(false); return }
    if (data) onAdded(data as DeviceWithLocation)
    setLoading(false)
    closeModal()
  }

  return (
    <ModalShell title="Tambah Perangkat" onClose={onClose}>
      {closeModal => (
        <form onSubmit={e => handleSubmit(e, closeModal)} className="p-6 space-y-5" noValidate>
          <div className="space-y-1.5">
            <ModalLabel>Nama <span className="text-red-500">*</span></ModalLabel>
            <input
              value={name}
              onChange={e => { setName(e.target.value); if (valErrors.name) setValErrors({}) }}
              placeholder="Nama"
              className={`${INPUT_CLS} ${valErrors.name ? INPUT_ERROR : INPUT_DEFAULT}`}
            />
            {valErrors.name && <p className="text-[12px] text-red-500">Harap lengkapi Nama</p>}
          </div>

          <div className="space-y-1.5">
            <ModalLabel>Lokasi</ModalLabel>
            <select
              value={locationId}
              onChange={e => setLocationId(e.target.value)}
              className={`${INPUT_CLS} ${INPUT_DEFAULT}`}
            >
              <option value="">Pilih lokasi</option>
              {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>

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

function DetailModal({ device, onClose }: { device: DeviceWithLocation; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const online = device.is_active !== false && (device.last_seen_at
    ? new Date().getTime() - new Date(device.last_seen_at).getTime() < DEVICE_OFFLINE_THRESHOLD_MS
    : false)

  const handleCopy = () => {
    navigator.clipboard.writeText(device.id)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <ModalShell title="Detail Perangkat" onClose={onClose}>
      <div className="p-6">
        <div className="divide-y divide-[#E5E2DC] border border-[#E5E2DC]">
          {[
            {
              label: 'ID Perangkat',
              value: (
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[12px]">{device.id}</span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    title="Salin ID Perangkat"
                    className="p-1 text-[#8C8C8C] hover:text-[#2A2A2A] hover:bg-[#EAE8E4] transition-colors"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              )
            },
            { label: 'Nama',           value: device.name },
            { label: 'Lokasi',         value: device.locations?.name ?? <span className="text-[#8C8C8C]">Belum dipasang</span> },
            { label: 'Status',         value: <StatusText status={!online ? 'Nonaktif' : (device.sensor_pm25_status === 'Bermasalah' || device.sensor_co_status === 'Bermasalah') ? 'Bermasalah' : 'Aktif'} /> },
            { label: 'Terakhir Aktif', value: online ? 'Sekarang' : device.last_seen_at ? new Date(device.last_seen_at).toLocaleString('id-ID') : 'Belum pernah' },
          ].map(row => (
            <div key={row.label} className="flex items-center justify-between px-4 py-3">
              <span className="text-[13px] text-[#595959]">{row.label}</span>
              <span className="text-[13px] font-medium text-[#2A2A2A]">{row.value}</span>
            </div>
          ))}
        </div>

        <div className="pt-5 mt-5 border-t border-[#E5E2DC]">
          <a
            href={`/api/admin/devices/${device.id}/export`}
            download
            className={`w-full ${BTN_SECONDARY} hover:border-[#2A2A2A] hover:text-[#2A2A2A]`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export Dataset Excel (.csv)
          </a>
        </div>
      </div>
    </ModalShell>
  )
}

function EditDeviceModal({ device, onClose, onUpdated, locations }: { device: DeviceWithLocation; onClose: () => void; onUpdated: (d: DeviceWithLocation) => void; locations: Location[] }) {
  const [copied, setCopied] = useState(false)
  const [name, setName] = useState(device.name)
  const [locationId, setLocationId] = useState(device.location_id ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [valErrors, setValErrors] = useState<{ name?: boolean }>({})
  const supabase = createClient()

  const handleCopy = () => {
    navigator.clipboard.writeText(device.id)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleSubmit = async (e: React.FormEvent, closeModal: () => void) => {
    e.preventDefault()
    if (!name.trim()) { setValErrors({ name: true }); return }
    setValErrors({})
    setLoading(true)
    setError('')
    const { data, error: err } = await supabase
      .from('devices')
      .update({ name: name.trim(), location_id: locationId || null })
      .eq('id', device.id)
      .select('*, locations(*)')
      .single()
    if (err) { setError(err.message); setLoading(false); return }
    if (data) onUpdated(data as DeviceWithLocation)
    setLoading(false)
    closeModal()
  }

  return (
    <ModalShell title="Ubah Perangkat" onClose={onClose}>
      {closeModal => (
        <form onSubmit={e => handleSubmit(e, closeModal)} className="p-6 space-y-5" noValidate>
          <div className="space-y-1.5">
            <ModalLabel>ID Perangkat</ModalLabel>
            <div className={`flex items-center justify-between ${INPUT_CLS} border-[#E5E2DC] bg-[#FAF8F5]`}>
              <span className="font-mono text-[12px] text-[#2A2A2A]">{device.id}</span>
              <button
                type="button"
                onClick={handleCopy}
                title="Salin ID Perangkat"
                className="text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <ModalLabel>Nama <span className="text-red-500">*</span></ModalLabel>
            <input
              value={name}
              onChange={e => { setName(e.target.value); if (valErrors.name) setValErrors({}) }}
              placeholder="Nama"
              className={`${INPUT_CLS} ${valErrors.name ? INPUT_ERROR : INPUT_DEFAULT}`}
            />
            {valErrors.name && <p className="text-[12px] text-red-500">Harap lengkapi Nama</p>}
          </div>

          <div className="space-y-1.5">
            <ModalLabel>Lokasi</ModalLabel>
            <select
              value={locationId}
              onChange={e => setLocationId(e.target.value)}
              className={`${INPUT_CLS} ${INPUT_DEFAULT}`}
            >
              <option value="">Pilih lokasi</option>
              {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </div>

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

function DeleteConfirmModal({ device, onClose, onDeleted }: { device: DeviceWithLocation; onClose: () => void; onDeleted: (id: string) => void }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const supabase = createClient()

  const handleDelete = async (closeModal: () => void) => {
    setLoading(true)
    setError('')
    const { error: err } = await supabase.from('devices').delete().eq('id', device.id)
    if (err) { setError(err.message); setLoading(false) }
    else { onDeleted(device.id); setLoading(false); closeModal() }
  }

  return (
    <ModalShell title="Hapus Perangkat" onClose={onClose}>
      {closeModal => (
        <div className="p-6 space-y-5">
          <div>
            <p className="text-[14px] font-medium text-[#2A2A2A] mb-1">Hapus &ldquo;{device.name}&rdquo;?</p>
            <p className="text-[13px] text-[#595959]">
              Data riwayat sensor juga akan ikut terhapus dan tidak bisa dikembalikan.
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

export default function DevicesClient({ initialDevices, initialLocations }: { initialDevices: DeviceWithLocation[]; initialLocations: Location[] }) {
  const router = useRouter()
  const [devices, setDevices] = useState<DeviceWithLocation[]>(initialDevices)
  const [locations] = useState<Location[]>(initialLocations)
  const [showAdd, setShowAdd] = useState(false)
  const [detailDevice, setDetailDevice] = useState<DeviceWithLocation | null>(null)
  const [editDevice, setEditDevice] = useState<DeviceWithLocation | null>(null)
  const [deleteDevice, setDeleteDevice] = useState<DeviceWithLocation | null>(null)
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortColumn, setSortColumn] = useState<string | null>(null)
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc')
  const [, setTick] = useState(0)
  const supabase = createClient()

  // Realtime subscription untuk tabel devices
  useEffect(() => {
    const channel = supabase
      .channel('admin-devices-page-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'devices' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newDev = payload.new as DeviceWithLocation
            setDevices(prev => {
              if (prev.some(d => d.id === newDev.id)) return prev
              return [newDev, ...prev]
            })
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Partial<DeviceWithLocation>
            setDevices(prev =>
              prev.map(d => (d.id === updated.id ? { ...d, ...updated, locations: d.locations } : d))
            )
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id: string }).id
            setDevices(prev => prev.filter(d => d.id !== oldId))
          }
        }
      )
      .subscribe()

    const broadcastChannel = supabase
      .channel('dashboard:realtime')
      .on('broadcast', { event: 'sensor_update' }, ({ payload }) => {
        if (!payload?.deviceId) return
        const nowIso = new Date().toISOString()
        setDevices(prev =>
          prev.map(d => {
            if (d.id === payload.deviceId) {
              return {
                ...d,
                is_active: payload.status === 'Nonaktif' ? false : true,
                sensor_pm25_status: payload.status === 'Bermasalah' ? 'Bermasalah' : (payload.status === 'Aktif' ? 'Aktif' : d.sensor_pm25_status),
                sensor_co_status: payload.status === 'Bermasalah' ? 'Bermasalah' : (payload.status === 'Aktif' ? 'Aktif' : d.sensor_co_status),
                last_seen_at: nowIso,
              }
            }
            return d
          })
        )
      })
      .subscribe()

    const timer = setInterval(() => {
      setTick(t => t + 1)
    }, 3000)

    return () => {
      supabase.removeChannel(channel)
      supabase.removeChannel(broadcastChannel)
      clearInterval(timer)
    }
  }, [supabase])

  const isOnline = (dev: DeviceWithLocation) => {
    if (dev.is_active === false) return false
    if (!dev.last_seen_at) return false
    return new Date().getTime() - new Date(dev.last_seen_at).getTime() < DEVICE_OFFLINE_THRESHOLD_MS
  }

  const getDeviceStatus = (dev: DeviceWithLocation): DeviceStatus => {
    if (!isOnline(dev)) return 'Nonaktif'
    const hasBroken = dev.sensor_pm25_status === 'Bermasalah' || dev.sensor_co_status === 'Bermasalah'
    return hasBroken ? 'Bermasalah' : 'Aktif'
  }

  const filtered = devices.filter(d => {
    const s = search.toLowerCase()
    const locName = (d.locations?.name ?? '').toLowerCase()
    return d.id.toLowerCase().includes(s) || d.name.toLowerCase().includes(s) || locName.includes(s)
  })

  const handleSort = (col: string) => {
    if (sortColumn === col) setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    else { setSortColumn(col); setSortDirection('asc') }
  }

  const getSortIcon = (col: string) => {
    if (sortColumn !== col) return <ArrowUpDown className="h-3 w-3 text-[#8C8C8C]" />
    return sortDirection === 'asc' ? <ArrowUp className="h-3 w-3 text-[#2A2A2A]" /> : <ArrowDown className="h-3 w-3 text-[#2A2A2A]" />
  }

  const sorted = [...filtered].sort((a, b) => {
    if (!sortColumn) return 0
    let aVal: string | number = ''
    let bVal: string | number = ''
    if (sortColumn === 'id')     { aVal = a.id; bVal = b.id }
    else if (sortColumn === 'name')   { aVal = a.name; bVal = b.name }
    else if (sortColumn === 'status') { aVal = getDeviceStatus(a); bVal = getDeviceStatus(b) }
    else if (sortColumn === 'no')     { aVal = devices.findIndex(d => d.id === a.id); bVal = devices.findIndex(d => d.id === b.id) }
    else if (sortColumn === 'lokasi') { aVal = a.locations?.name || ''; bVal = b.locations?.name || '' }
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
          Perangkat
        </h1>
        <p className="text-[14px] md:text-[15px] font-normal text-[#595959] leading-relaxed mt-2">
          Kelola perangkat pemantauan kualitas udara.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="relative w-full max-w-xs min-w-[160px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#8C8C8C] pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => { setSearch(e.target.value); setCurrentPage(1) }}
            placeholder="Cari perangkat..."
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
                  { key: 'no',     label: 'No',           w: 'w-12', noSort: true },
                  { key: 'id',     label: 'ID Perangkat', w: '' },
                  { key: 'name',   label: 'Nama',         w: '' },
                  { key: 'lokasi', label: 'Lokasi',       w: '' },
                  { key: 'status', label: 'Status',       w: '' },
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
                  <td colSpan={6} className="px-5 h-[56px] text-center">
                    {search ? (
                      <p className="text-[13px] text-[#8C8C8C]">Tidak ada perangkat yang cocok dengan &ldquo;<span className="font-medium text-[#2A2A2A]">{search}</span>&rdquo;.</p>
                    ) : (
                      <p className="text-[13px] text-[#8C8C8C]">Belum ada perangkat yang didaftarkan.</p>
                    )}
                  </td>
                </tr>
              ) : (
                paginated.map((dev, i) => {
                  const devStatus = getDeviceStatus(dev)
                  const rowNum = (safePage - 1) * pageSize + i + 1
                  return (
                    <tr key={dev.id} className="hover:bg-[#EAE8E4] transition-colors duration-150">
                      <td className="px-5 py-3.5 font-mono text-[12px] text-[#8C8C8C] tabular-nums">{rowNum}</td>
                      <td className="px-5 py-3.5">
                        <span className="font-mono text-[12px] text-[#595959]">{dev.id}</span>
                      </td>
                      <td className="px-5 py-3.5 text-[13px] font-medium text-[#2A2A2A]">{dev.name}</td>
                      <td className="px-5 py-3.5">
                        {dev.locations?.name ? (
                          <span className="text-[13px] text-[#595959]">{dev.locations.name}</span>
                        ) : (
                          <span className="text-[13px] text-[#8C8C8C]">Belum dipasang</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5"><StatusText status={devStatus} /></td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-center gap-0.5">
                          <button onClick={() => setDetailDevice(dev)} title="Lihat Detail"
                            className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-[#2A2A2A] hover:bg-[#DCD9D4] transition-colors duration-150">
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <a href={`/api/admin/devices/${dev.id}/export`} download title="Export Dataset Excel (.csv)"
                            className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-emerald-600 hover:bg-emerald-50 transition-colors duration-150">
                            <FileSpreadsheet className="h-3.5 w-3.5" />
                          </a>
                          <button onClick={() => setEditDevice(dev)} title="Ubah"
                            className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-amber-600 hover:bg-amber-50 transition-colors duration-150">
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => setDeleteDevice(dev)} title="Hapus"
                            className="h-7 w-7 flex items-center justify-center text-[#8C8C8C] hover:text-red-600 hover:bg-red-50 transition-colors duration-150">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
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
              {[5, 10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span>dari {sorted.length} perangkat</span>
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

      {showAdd      && <AddDeviceModal onClose={() => setShowAdd(false)} onAdded={d => { setDevices([d, ...devices]); router.refresh() }} locations={locations} />}
      {detailDevice && <DetailModal device={detailDevice} onClose={() => setDetailDevice(null)} />}
      {editDevice   && <EditDeviceModal device={editDevice} onClose={() => setEditDevice(null)} onUpdated={d => { setDevices(devices.map(x => x.id === d.id ? d : x)); router.refresh() }} locations={locations} />}
      {deleteDevice && <DeleteConfirmModal device={deleteDevice} onClose={() => setDeleteDevice(null)} onDeleted={id => { setDevices(devices.filter(x => x.id !== id)); router.refresh() }} />}
    </>
  )
}
