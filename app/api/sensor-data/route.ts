import { NextRequest, NextResponse } from 'next/server'
import { processSensorData, setDeviceOffline } from '@/services/sensor'

// POST: Menerima data sensor dari ESP8266 atau Simulator
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { device_id, pm25, co, device_status, device_active, force_recalculate, ignore_24h_constraint } = body

    if (!device_id) {
      return NextResponse.json(
        { error: 'Parameter wajib: device_id' },
        { status: 400 }
      )
    }

    // Penanganan simulasi perangkat Nonaktif (Off)
    if (device_status === 'Nonaktif' || device_status === 'Non Aktif' || device_active === false) {
      const offlineResult = await setDeviceOffline(device_id)
      return NextResponse.json(
        {
          success: true,
          message: offlineResult.statusChanged
            ? 'Perangkat berhasil diset ke Nonaktif. Notifikasi terkirim ke Admin.'
            : 'Perangkat sudah dalam kondisi Nonaktif (tidak ada perubahan status).',
          data: offlineResult,
        },
        { status: 200 }
      )
    }

    if (pm25 === undefined || co === undefined) {
      return NextResponse.json(
        { error: 'Parameter wajib: device_id, pm25, co' },
        { status: 400 }
      )
    }

    // Tangani jika perangkat mengirim "N/A", null, string numerik, atau sensor mati
    const parseSensorVal = (val: unknown): number => {
      if (val === null || val === undefined || val === 'N/A' || val === 'null' || val === 'NaN') return 0
      if (typeof val === 'number') return isNaN(val) ? 0 : val
      if (typeof val === 'string') {
        const num = Number(val)
        return isNaN(num) ? 0 : num
      }
      return 0
    }

    const numPm25 = parseSensorVal(pm25)
    const numCo   = parseSensorVal(co)

    // Panggil service untuk proses data (simpan raw data, fuzzy logic, notifikasi, log)
    const result = await processSensorData({
      device_id,
      pm25: numPm25,
      co: numCo,
      force_recalculate: Boolean(force_recalculate),
      ignore_24h_constraint: Boolean(ignore_24h_constraint),
    })
    return NextResponse.json({ success: true, data: result }, { status: 201 })

  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error'
    console.error('API /sensor-data error:', error)

    if (msg === 'Device not found' || msg === 'Device is inactive') {
      return NextResponse.json({ error: msg }, { status: 404 })
    }

    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

// GET: Informasi bahwa endpoint ini hanya menerima POST
export async function GET() {
  return NextResponse.json(
    { message: 'Endpoint ini hanya menerima metode POST dari ESP8266.' },
    { status: 405 }
  )
}
