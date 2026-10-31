"use client"

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ArrowLeft, RefreshCw, Send, Clock, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'

type DeviceOption = {
  id: string
  name: string
  is_active?: boolean
  sensor_pm25_status?: string | null
  sensor_co_status?: string | null
}

type LogEntry = { time: string; message: string; isError?: boolean }

async function parseSafeJson(res: Response) {
  try {
    const text = await res.text()
    return JSON.parse(text)
  } catch {
    return null
  }
}

export default function SimulatorPage() {
  const [devices, setDevices] = useState<DeviceOption[]>([])
  const [isLoadingDevices, setIsLoading] = useState(true)
  const [deviceId, setDeviceId] = useState('')

  const [deviceOn, setDeviceOn] = useState(true)
  const [pm25SensorOn, setPm25SensorOn] = useState(true)
  const [coSensorOn, setCoSensorOn] = useState(true)

  const [pm25, setPm25] = useState(15)
  const [co, setCo] = useState(2500)

  const [isAuto, setIsAuto] = useState(false)
  const [isSeeding, setIsSeeding] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>([])

  const [forceRecalculate, setForceRecalculate] = useState(false)
  const [subscribersCount, setSubscribersCount] = useState<number | null>(null)
  const [isTestingPush, setIsTestingPush] = useState(false)
  const [isRefreshingSubs, setIsRefreshingSubs] = useState(false)

  const timerRef = useRef<NodeJS.Timeout | null>(null)
  const supabase = createClient()

  useEffect(() => {
    const fetchDevices = async () => {
      setIsLoading(true)
      const { data, error } = await supabase
        .from('devices')
        .select('id, name, is_active, sensor_pm25_status, sensor_co_status')
        .order('name')

      if (!error && data && data.length > 0) {
        setDevices(data)
        setDeviceId(data[0].id)
        setDeviceOn(data[0].is_active !== false)
        setPm25SensorOn(data[0].sensor_pm25_status !== 'Bermasalah')
        setCoSensorOn(data[0].sensor_co_status !== 'Bermasalah')
      }
      setIsLoading(false)
    }

    fetchDevices()
  }, [supabase])

  const fetchSubscribersCount = useCallback(async () => {
    setIsRefreshingSubs(true)
    try {
      const res = await fetch('/api/simulator/test-push')
      if (!res.ok) return
      const text = await res.text()
      const data = JSON.parse(text)
      if (typeof data?.subscribersCount === 'number') {
        setSubscribersCount(data.subscribersCount)
      }
    } catch {
    } finally {
      setIsRefreshingSubs(false)
    }
  }, [])

  useEffect(() => {
    fetchSubscribersCount()
    const checkOffline = () => {
      fetch('/api/check-devices').catch(() => {})
    }
    checkOffline()
    const timer = setInterval(checkOffline, 5000)
    return () => clearInterval(timer)
  }, [fetchSubscribersCount])

  const addLog = (message: string, isError = false) => {
    setLogs(prev => [{ time: new Date().toLocaleTimeString('id-ID'), message, isError }, ...prev].slice(0, 50))
  }

  const clearLogs = () => {
    setLogs([])
  }

  const seed24HourHistory = async () => {
    if (!deviceId) {
      addLog('Error: Pilih perangkat terlebih dahulu.', true)
      return
    }

    setIsSeeding(true)
    addLog(`[24 Jam] Menyiapkan dataset 24 jam untuk ${deviceId}...`)

    try {
      const res = await fetch('/api/simulator/seed-24h', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: deviceId,
          pm25: pm25SensorOn ? pm25 : 20,
          co: coSensorOn ? co : 2500,
        })
      })
      const data = await parseSafeJson(res)

      if (res.ok && data?.data?.result) {
        const r = data.data.result
        addLog(`[24 Jam] Selesai (${data.data.pointsInserted} sampel). ISPU: ${r.fuzzy_score.toFixed(1)} (${r.status}) · Polutan: ${r.dominant_pollutant ?? 'PM2.5'}`)
      } else {
        addLog(`[24 Jam] Gagal: ${data?.error || 'Respons tidak valid'}`, true)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      addLog(`Error: ${msg}`, true)
    } finally {
      setIsSeeding(false)
    }
  }

  const triggerPushTest = async (scenario: 'danger' | 'escalation' | 'recovery' | 'current_slider') => {
    if (!deviceId) {
      addLog('Error: Pilih perangkat terlebih dahulu.', true)
      return
    }

    setIsTestingPush(true)
    const labelMap: Record<string, string> = {
      danger: 'Masuk Bahaya (PM2.5: 75 µg/m³ · Tidak Sehat)',
      escalation: 'Eskalasi Bahaya (PM2.5: 160 µg/m³ · Sangat Tidak Sehat)',
      recovery: 'Pemulihan Udara (PM2.5: 12 µg/m³ · Baik)',
      current_slider: `Nilai Slider (PM2.5: ${pm25SensorOn ? pm25.toFixed(1) : 0}, CO: ${coSensorOn ? co.toFixed(1) : 0})`,
    }
    addLog(`[Web Push] Menguji skenario: ${labelMap[scenario]}...`)

    try {
      const res = await fetch('/api/simulator/test-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: deviceId,
          scenario,
          pm25: pm25SensorOn ? pm25 : 0,
          co: coSensorOn ? co : 0,
          force_send: true,
        }),
      })
      const data = await parseSafeJson(res)

      if (res.ok && data?.data) {
        setSubscribersCount(data.subscribersCount)
        const d = data.data
        if (data.subscribersCount > 0) {
          addLog(`[Web Push] Terkirim ke ${data.subscribersCount} browser. Status: ${d.status} (ISPU: ${d.fuzzyScore.toFixed(1)}) · ${d.locationName}`)
        } else {
          addLog(`[Web Push] Evaluasi tersimpan (${d.status}), belum ada browser terdaftar. Buka beranda untuk berlangganan.`, true)
        }
      } else {
        addLog(`[Web Push] Gagal: ${data?.error || 'Respons tidak valid'}`, true)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      addLog(`[Web Push Error] ${msg}`, true)
    } finally {
      setIsTestingPush(false)
      fetchSubscribersCount()
    }
  }

  const sendData = async (overrides?: {
    deviceOn?: boolean
    pm25SensorOn?: boolean
    coSensorOn?: boolean
  }) => {
    if (!deviceId) {
      addLog('Error: Pilih perangkat terlebih dahulu.', true)
      return
    }

    const currentDeviceOn     = overrides?.deviceOn     !== undefined ? overrides.deviceOn     : deviceOn
    const currentPm25SensorOn = overrides?.pm25SensorOn !== undefined ? overrides.pm25SensorOn : pm25SensorOn
    const currentCoSensorOn   = overrides?.coSensorOn   !== undefined ? overrides.coSensorOn   : coSensorOn

    try {
      if (!currentDeviceOn) {
        const res = await fetch('/api/sensor-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_id: deviceId,
            device_status: 'Nonaktif',
            device_active: false,
          })
        })
        const data = await parseSafeJson(res)

        if (res.ok && data) {
          const statusChanged = data.data?.statusChanged
          if (statusChanged) {
            addLog(`[Status] ${deviceId} diset Nonaktif. Notifikasi terkirim ke Admin.`)
          } else {
            addLog(`[Status] ${deviceId} sudah Nonaktif (tidak ada notifikasi ulang).`)
          }
        } else {
          addLog(`Gagal set Nonaktif: ${data?.error || 'Respons tidak valid'}`, true)
        }
        return
      }

      const actualPm25 = currentPm25SensorOn ? pm25 : 0
      const actualCo   = currentCoSensorOn   ? co   : 0

      const res = await fetch('/api/sensor-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          device_id: deviceId,
          pm25: actualPm25,
          co: actualCo,
          force_recalculate: forceRecalculate,
          ignore_24h_constraint: forceRecalculate,
        })
      })
      const data = await parseSafeJson(res)

      if (res.ok && data?.data?.result) {
        const r = data.data.result
        const isProblematic = !currentPm25SensorOn || !currentCoSensorOn

        if (isProblematic) {
          addLog(`[Sensor] ${deviceId}: Sensor bermasalah atau mati (PM2.5: ${actualPm25}, CO: ${actualCo})`)
        } else {
          const isRecalc = data.data?.isHourlyRecalculated
          const avg24 = data.data?.twentyFourHourAverage
          const ispuInfo = data.data?.ispuOfficial ? ` · ISPU: ${data.data.ispuOfficial.masterIspu}` : ''
          const avgInfo = avg24?.is24HourComplete
            ? ` [24h Avg: PM2.5=${avg24.avgPm25}]`
            : ' [24h: Mengumpulkan]'

          if (isRecalc) {
            const tag = forceRecalculate ? 'Bypass' : 'Jam Genap'
            addLog(`[${tag}] ${deviceId}: Evaluasi ISPU · Skor ${r.fuzzy_score.toFixed(1)} (${r.status})${ispuInfo}${avgInfo} · PM2.5: ${actualPm25.toFixed(1)}, CO: ${actualCo.toFixed(1)}`)
          } else {
            addLog(`[Transmisi] ${deviceId}: PM2.5: ${actualPm25.toFixed(1)} µg/m³, CO: ${actualCo.toFixed(1)} µg/m³ · Status: ${r.status}`)
          }
        }
      } else {
        addLog(`Gagal: ${data?.error || 'Respons tidak valid'}`, true)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      addLog(`Error: ${msg}`, true)
    }
  }

  useEffect(() => {
    const simulateData = async () => {
      if (!deviceOn) return

      setPm25(prev => Math.max(0.1, Number((prev + (Math.random() * 4 - 2)).toFixed(1))))
      setCo(prev => Math.max(0.1, Number((prev + (Math.random() * 200 - 100)).toFixed(1))))

      const actualPm25 = pm25SensorOn ? pm25 : 0
      const actualCo   = coSensorOn   ? co   : 0

      try {
        const res = await fetch('/api/sensor-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            device_id: deviceId,
            pm25: actualPm25,
            co: actualCo,
            force_recalculate: forceRecalculate,
            ignore_24h_constraint: forceRecalculate,
          })
        })
        const data = await parseSafeJson(res)
        if (res.ok && data?.data?.result) {
          const r = data.data.result
          const isRecalc = data.data?.isHourlyRecalculated

          if (isRecalc) {
            addLog(`[Auto ISPU] Evaluasi: ${r.fuzzy_score.toFixed(1)} (${r.status}) · PM2.5: ${actualPm25.toFixed(1)} µg/m³`)
          } else {
            addLog(`[Auto 5s] PM2.5: ${actualPm25.toFixed(1)}, CO: ${actualCo.toFixed(1)} · Status: ${r.status}`)
          }
        }
      } catch {
      }
    }

    if (isAuto && deviceOn) {
      timerRef.current = setInterval(simulateData, 5000)
    } else {
      if (timerRef.current) clearInterval(timerRef.current)
    }

    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [isAuto, deviceOn, deviceId, pm25, co, pm25SensorOn, coSensorOn, forceRecalculate])

  return (
    <div className="min-h-screen bg-[#F7F5F2] text-[#2A2A2A] font-sans">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10">
        
        {/* Navigasi kembali & Header */}
        <div className="mb-8 border-b border-[#E5E2DC] pb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[13px] text-[#595959] hover:text-[#2A2A2A] transition-colors mb-4"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Kembali ke Beranda</span>
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="font-mono text-[11px] font-medium tracking-[0.2em] text-[#8C8C8C] uppercase mb-1">
                Panel Pengujian
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#2A2A2A]">
                Simulator Sensor
              </h1>
            </div>
            <p className="text-[13px] sm:text-[14px] text-[#595959] max-w-md">
              Simulasi transmisi data sensor, evaluasi ISPU, serta verifikasi notifikasi Web Push publik.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Kolom Kiri: Kontrol & Skenario Notifikasi (7 cols) */}
          <div className="lg:col-span-7 space-y-6">

            {/* Panel Kontrol Perangkat & Sensor */}
            <Card className="bg-white border-[#E5E2DC] shadow-sm rounded-md overflow-hidden">
              <CardHeader className="bg-[#FAF8F5] border-b border-[#E5E2DC] px-5 py-4">
                <CardTitle className="text-sm font-semibold text-[#2A2A2A]">
                  Kontrol Perangkat & Sensor
                </CardTitle>
                <CardDescription className="text-xs text-[#595959]">
                  Atur nilai pembacaan sensor dan status operasional perangkat.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 space-y-5">
                
                {/* Pilihan Perangkat */}
                <div className="space-y-1.5">
                  <Label className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                    Perangkat
                  </Label>
                  {isLoadingDevices ? (
                    <div className="h-9 px-3 flex items-center text-xs text-[#8C8C8C] border border-[#E5E2DC] rounded-sm bg-[#FAF8F5]">
                      Memuat daftar perangkat...
                    </div>
                  ) : devices.length === 0 ? (
                    <div className="h-9 px-3 flex items-center text-xs text-red-600 border border-red-200 rounded-sm bg-red-50">
                      Belum ada perangkat terdaftar di database.
                    </div>
                  ) : (
                    <select
                      value={deviceId}
                      onChange={(e) => {
                        const newId = e.target.value
                        setDeviceId(newId)
                        const found = devices.find(d => d.id === newId)
                        if (found) {
                          setDeviceOn(found.is_active !== false)
                          setPm25SensorOn(found.sensor_pm25_status !== 'Bermasalah')
                          setCoSensorOn(found.sensor_co_status !== 'Bermasalah')
                        }
                      }}
                      className="w-full h-9 px-3 border border-[#E5E2DC] rounded-sm bg-white text-xs text-[#2A2A2A] font-mono focus:outline-none focus:border-[#2A2A2A] transition-colors"
                    >
                      {devices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.id})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Kondisi Operasional */}
                {deviceId && (
                  <div className="p-3.5 bg-[#FAF8F5] rounded-sm border border-[#E5E2DC] space-y-3">
                    <p className="font-mono text-[10px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                      Status Operasional
                    </p>

                    {/* Perangkat On / Off */}
                    <div className="flex items-center justify-between text-xs pb-2 border-b border-[#E5E2DC]">
                      <span className="font-medium text-[#2A2A2A]">Daya Perangkat</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="device_status_radio"
                            checked={deviceOn}
                            onChange={() => {
                              setDeviceOn(true)
                              sendData({ deviceOn: true })
                            }}
                            className="accent-[#2A2A2A] h-3.5 w-3.5"
                          />
                          <span className={deviceOn ? "text-emerald-700 font-medium" : "text-[#8C8C8C]"}>
                            Aktif
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="device_status_radio"
                            checked={!deviceOn}
                            onChange={() => {
                              setDeviceOn(false)
                              setIsAuto(false)
                              sendData({ deviceOn: false })
                            }}
                            className="accent-[#2A2A2A] h-3.5 w-3.5"
                          />
                          <span className={!deviceOn ? "text-red-600 font-medium" : "text-[#8C8C8C]"}>
                            Nonaktif
                          </span>
                        </label>
                      </div>
                    </div>

                    {/* Sensor PM2.5 On / Off */}
                    <div className={`flex items-center justify-between text-xs pb-2 border-b border-[#E5E2DC] transition-opacity ${!deviceOn ? 'opacity-40 pointer-events-none' : ''}`}>
                      <span className="font-medium text-[#2A2A2A]">Sensor PM2.5</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="pm25_sensor_radio"
                            checked={pm25SensorOn}
                            disabled={!deviceOn}
                            onChange={() => {
                              setPm25SensorOn(true)
                              sendData({ pm25SensorOn: true })
                            }}
                            className="accent-[#2A2A2A] h-3.5 w-3.5"
                          />
                          <span className={pm25SensorOn && deviceOn ? "text-emerald-700 font-medium" : "text-[#8C8C8C]"}>
                            Normal
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="pm25_sensor_radio"
                            checked={!pm25SensorOn}
                            disabled={!deviceOn}
                            onChange={() => {
                              setPm25SensorOn(false)
                              sendData({ pm25SensorOn: false })
                            }}
                            className="accent-[#2A2A2A] h-3.5 w-3.5"
                          />
                          <span className={!pm25SensorOn && deviceOn ? "text-amber-600 font-medium" : "text-[#8C8C8C]"}>
                            Mati
                          </span>
                        </label>
                      </div>
                    </div>

                    {/* Sensor CO On / Off */}
                    <div className={`flex items-center justify-between text-xs transition-opacity ${!deviceOn ? 'opacity-40 pointer-events-none' : ''}`}>
                      <span className="font-medium text-[#2A2A2A]">Sensor CO</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="co_sensor_radio"
                            checked={coSensorOn}
                            disabled={!deviceOn}
                            onChange={() => {
                              setCoSensorOn(true)
                              sendData({ coSensorOn: true })
                            }}
                            className="accent-[#2A2A2A] h-3.5 w-3.5"
                          />
                          <span className={coSensorOn && deviceOn ? "text-emerald-700 font-medium" : "text-[#8C8C8C]"}>
                            Normal
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="co_sensor_radio"
                            checked={!coSensorOn}
                            disabled={!deviceOn}
                            onChange={() => {
                              setCoSensorOn(false)
                              sendData({ coSensorOn: false })
                            }}
                            className="accent-[#2A2A2A] h-3.5 w-3.5"
                          />
                          <span className={!coSensorOn && deviceOn ? "text-amber-600 font-medium" : "text-[#8C8C8C]"}>
                            Mati
                          </span>
                        </label>
                      </div>
                    </div>

                  </div>
                )}

                {/* Bypass Siklus 1 Jam */}
                <div className={`flex items-center justify-between gap-3 p-3 bg-[#FAF8F5] rounded-sm border border-[#E5E2DC] transition-opacity ${!deviceOn ? 'opacity-40 pointer-events-none' : ''}`}>
                  <div>
                    <Label htmlFor="bypass-switch" className="text-xs font-medium text-[#2A2A2A] cursor-pointer">
                      Bypass Siklus 1 Jam
                    </Label>
                    <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                      Evaluasi ISPU langsung dijalankan saat data dikirim.
                    </p>
                  </div>
                  <Switch
                    id="bypass-switch"
                    checked={forceRecalculate}
                    onCheckedChange={setForceRecalculate}
                    disabled={!deviceOn}
                  />
                </div>

                {/* Slider PM2.5 */}
                <div className={`space-y-2.5 transition-opacity ${!deviceOn || !pm25SensorOn ? 'opacity-40' : ''}`}>
                  <div className="flex justify-between items-center text-xs">
                    <Label className="text-xs font-medium text-[#2A2A2A]">PM2.5 (µg/m³)</Label>
                    <span className={`font-mono text-[11px] px-2 py-0.5 rounded-sm ${
                      !pm25SensorOn ? 'bg-amber-100 text-amber-800' : 'bg-[#2A2A2A] text-white'
                    }`}>
                      {pm25SensorOn ? pm25.toFixed(1) : '0.0 (Mati)'}
                    </span>
                  </div>
                  <Slider
                    value={[pm25SensorOn ? pm25 : 0]}
                    min={0}
                    max={300}
                    step={0.1}
                    disabled={!deviceOn || !pm25SensorOn}
                    onValueChange={(val: number | readonly number[]) => setPm25(Array.isArray(val) ? val[0] : val)}
                  />
                </div>

                {/* Slider CO */}
                <div className={`space-y-2.5 transition-opacity ${!deviceOn || !coSensorOn ? 'opacity-40' : ''}`}>
                  <div className="flex justify-between items-center text-xs">
                    <Label className="text-xs font-medium text-[#2A2A2A]">CO (µg/m³)</Label>
                    <span className={`font-mono text-[11px] px-2 py-0.5 rounded-sm ${
                      !coSensorOn ? 'bg-amber-100 text-amber-800' : 'bg-[#2A2A2A] text-white'
                    }`}>
                      {coSensorOn ? `${co.toFixed(1)}` : '0.0 (Mati)'}
                    </span>
                  </div>
                  <Slider
                    value={[coSensorOn ? co : 0]}
                    min={0}
                    max={45000}
                    step={10}
                    disabled={!deviceOn || !coSensorOn}
                    onValueChange={(val: number | readonly number[]) => setCo(Array.isArray(val) ? val[0] : val)}
                  />
                </div>

                {/* Aksi Kirim & Auto */}
                <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-[#E5E2DC]">
                  <div className={`flex items-center space-x-2.5 bg-[#FAF8F5] px-3 py-1.5 rounded-sm border border-[#E5E2DC] ${!deviceOn ? 'opacity-40 pointer-events-none' : ''}`}>
                    <Switch
                      checked={isAuto}
                      onCheckedChange={setIsAuto}
                      id="auto-mode"
                      disabled={!deviceOn}
                    />
                    <Label htmlFor="auto-mode" className="cursor-pointer font-mono text-[11px] text-[#2A2A2A] uppercase">
                      Auto 5s
                    </Label>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      onClick={() => seed24HourHistory()}
                      disabled={isSeeding || isAuto || !deviceId || !deviceOn}
                      variant="outline"
                      className="text-xs border-[#E5E2DC] text-[#2A2A2A] hover:bg-[#F0EDE8] rounded-sm h-9"
                    >
                      <Clock className="h-3.5 w-3.5 mr-1.5 text-[#8C8C8C]" />
                      {isSeeding ? 'Menyiapkan...' : 'Riwayat 24 Jam'}
                    </Button>
                    <Button
                      onClick={() => sendData()}
                      disabled={isAuto || !deviceId}
                      className="text-xs bg-[#2A2A2A] text-white hover:bg-[#404040] rounded-sm h-9"
                    >
                      <Send className="h-3.5 w-3.5 mr-1.5" />
                      Kirim Data
                    </Button>
                  </div>
                </div>

              </CardContent>
            </Card>

            {/* Panel Uji Coba Web Push Publik */}
            <Card className="bg-white border-[#E5E2DC] shadow-sm rounded-md overflow-hidden">
              <CardHeader className="bg-[#FAF8F5] border-b border-[#E5E2DC] px-5 py-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-sm font-semibold text-[#2A2A2A]">
                      Uji Notifikasi Web Push
                    </CardTitle>
                    <CardDescription className="text-xs text-[#595959]">
                      Simulasikan pengiriman notifikasi Chrome ke browser publik.
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={fetchSubscribersCount}
                      disabled={isRefreshingSubs}
                      title="Segarkan status"
                      className="p-1 rounded text-[#8C8C8C] hover:text-[#2A2A2A] transition-colors"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingSubs ? 'animate-spin' : ''}`} />
                    </button>

                    {subscribersCount === null ? (
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#E5E2DC] text-[#666]">
                        Memeriksa
                      </span>
                    ) : subscribersCount > 0 ? (
                      <span className="font-mono text-[10px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {subscribersCount} Browser Aktif
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] font-medium px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                        0 Subscriber
                      </span>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                
                {/* Skenario Uji Notifikasi */}
                <div className="space-y-2">
                  <p className="font-mono text-[11px] font-medium tracking-[0.15em] text-[#8C8C8C] uppercase">
                    Skenario Transisi Status
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <Button
                      onClick={() => triggerPushTest('danger')}
                      disabled={isTestingPush || !deviceId}
                      variant="outline"
                      className="flex flex-col items-start p-3 h-auto border-red-200 hover:bg-red-50/50 text-left rounded-sm"
                    >
                      <span className="text-xs font-semibold text-red-700">Masuk Bahaya</span>
                      <span className="font-mono text-[10px] text-[#8C8C8C] mt-0.5">PM2.5: 75 µg/m³</span>
                      <span className="text-[10px] text-red-600 font-medium">Tidak Sehat</span>
                    </Button>

                    <Button
                      onClick={() => triggerPushTest('escalation')}
                      disabled={isTestingPush || !deviceId}
                      variant="outline"
                      className="flex flex-col items-start p-3 h-auto border-purple-200 hover:bg-purple-50/50 text-left rounded-sm"
                    >
                      <span className="text-xs font-semibold text-purple-700">Eskalasi Bahaya</span>
                      <span className="font-mono text-[10px] text-[#8C8C8C] mt-0.5">PM2.5: 160 µg/m³</span>
                      <span className="text-[10px] text-purple-600 font-medium">Sangat Tidak Sehat</span>
                    </Button>

                    <Button
                      onClick={() => triggerPushTest('recovery')}
                      disabled={isTestingPush || !deviceId}
                      variant="outline"
                      className="flex flex-col items-start p-3 h-auto border-emerald-200 hover:bg-emerald-50/50 text-left rounded-sm"
                    >
                      <span className="text-xs font-semibold text-emerald-700">Pemulihan Udara</span>
                      <span className="font-mono text-[10px] text-[#8C8C8C] mt-0.5">PM2.5: 12 µg/m³</span>
                      <span className="text-[10px] text-emerald-600 font-medium">Baik</span>
                    </Button>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E5E2DC]">
                  <Button
                    onClick={() => triggerPushTest('current_slider')}
                    disabled={isTestingPush || !deviceId}
                    className="w-full text-xs bg-[#2A2A2A] hover:bg-[#404040] text-white rounded-sm h-9"
                  >
                    {isTestingPush ? 'Memproses Web Push...' : 'Kirim Sesuai Nilai Slider Saat Ini'}
                  </Button>
                </div>

              </CardContent>
            </Card>

          </div>

          {/* Kolom Kanan: Log Transmisi & API (5 cols) */}
          <div className="lg:col-span-5 lg:sticky lg:top-8">
            <Card className="bg-white border-[#E5E2DC] shadow-sm rounded-md overflow-hidden flex flex-col">
              <CardHeader className="bg-[#FAF8F5] border-b border-[#E5E2DC] px-5 py-4 flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold text-[#2A2A2A]">
                    Log Aktivitas
                  </CardTitle>
                  <CardDescription className="text-xs text-[#595959]">
                    Riwayat transmisi sensor & respons server.
                  </CardDescription>
                </div>
                {logs.length > 0 && (
                  <button
                    onClick={clearLogs}
                    className="text-xs text-[#8C8C8C] hover:text-[#2A2A2A] flex items-center gap-1 transition-colors"
                    title="Bersihkan riwayat"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Hapus</span>
                  </button>
                )}
              </CardHeader>
              <CardContent className="p-0">
                <div className="bg-[#18181B] text-[#E4E4E7] h-[540px] p-4 overflow-y-auto font-mono text-[11px] leading-relaxed flex flex-col gap-1.5">
                  {logs.length === 0 ? (
                    <div className="text-neutral-500 italic py-4">
                      Belum ada transmisi data sensor.
                    </div>
                  ) : (
                    logs.map((log, i) => (
                      <div
                        key={i}
                        className={`flex gap-2 pb-1 border-b border-neutral-800/60 last:border-0 ${
                          log.isError
                            ? 'text-red-400'
                            : (log.message.includes('[Nonaktif]') || log.message.includes('[Status]'))
                            ? 'text-amber-400'
                            : log.message.includes('[Sensor]')
                            ? 'text-yellow-400'
                            : log.message.includes('[Web Push]')
                            ? 'text-sky-400'
                            : log.message.includes('[24 Jam]')
                            ? 'text-purple-400'
                            : 'text-emerald-400'
                        }`}
                      >
                        <span className="text-neutral-500 shrink-0">[{log.time}]</span>
                        <span className="break-all">{log.message}</span>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

        </div>

      </div>
    </div>
  )
}
