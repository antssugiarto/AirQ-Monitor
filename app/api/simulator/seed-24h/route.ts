import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { processSensorData } from '@/services/sensor'

// Endpoint khusus pengujian simulator (Demo Sidang / Evaluasi Dosen Penguji)
// Menyiapkan dataset pembacaan sensor selama 24 jam ke belakang agar aturan Permen LHK No. 14/2020 terpenuhi.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { device_id, pm25 = 20, co = 2500 } = body

    if (!device_id) {
      return NextResponse.json(
        { error: 'Parameter wajib: device_id' },
        { status: 400 }
      )
    }

    const supabase = createAdminClient()

    // Validasi keberadaan perangkat
    const { data: device, error: devError } = await supabase
      .from('devices')
      .select('id, name')
      .eq('id', device_id)
      .single()

    if (devError || !device) {
      return NextResponse.json(
        { error: 'Perangkat tidak ditemukan' },
        { status: 404 }
      )
    }

    const basePm25 = typeof pm25 === 'number' && pm25 > 0 ? pm25 : 20
    const baseCo = typeof co === 'number' && co > 0 ? co : 2500

    const now = new Date()
    const readingsBatch = []
    const totalPoints = 96 // Tiap 15 menit selama 24 jam
    const intervalMs = 15 * 60 * 1000

    for (let i = 0; i < totalPoints; i++) {
      // Waktu dari (23.8 jam lalu) hingga sekarang
      const readingTime = new Date(now.getTime() - (totalPoints - 1 - i) * intervalMs)

      // Fluktuasi realistis
      const simPm25 = Math.max(1, Number((basePm25 + Math.sin(i / 5) * 4 + (Math.random() * 2 - 1)).toFixed(1)))
      const simCo = Math.max(10, Number((baseCo + Math.cos(i / 5) * 200 + (Math.random() * 100 - 50)).toFixed(1)))

      readingsBatch.push({
        device_id,
        pm25: simPm25,
        co: simCo,
        created_at: readingTime.toISOString(),
      })
    }

    // Sisipkan batch pembacaan sensor ke database
    const { error: insertError } = await supabase
      .from('sensor_readings')
      .insert(readingsBatch)

    if (insertError) {
      console.error('[seed-24h] Gagal menyisipkan pembacaan sensor:', insertError)
      return NextResponse.json(
        { error: `Gagal menyisipkan data: ${insertError.message}` },
        { status: 500 }
      )
    }

    // Bersihkan hasil evaluasi jam berjalan jika sebelumnya berstatus 'Mengumpulkan data'
    // agar evaluasi jam berjalan segera memproses data 24 jam yang baru disiapkan
    const currentHourStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0, 0, 0).toISOString()
    await supabase
      .from('air_quality_results')
      .delete()
      .eq('device_id', device_id)
      .gte('created_at', currentHourStart)

    // Picu pemrosesan sensor untuk menghasilkan nilai ISPU dan fuzzy perdana
    const processResult = await processSensorData({
      device_id,
      pm25: basePm25,
      co: baseCo,
    })

    return NextResponse.json({
      success: true,
      message: 'Riwayat data 24 jam berhasil disiapkan. Evaluasi kualitas udara kini resmi terhitung sesuai ketentuan regulasi.',
      data: {
        pointsInserted: totalPoints,
        result: processResult.result,
        fuzzyDetails: processResult.fuzzyDetails,
        ispuOfficial: processResult.ispuOfficial,
        twentyFourHourAverage: processResult.twentyFourHourAverage,
      }
    })
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error'
    console.error('API /api/simulator/seed-24h error:', error)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
