import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { evaluateAirQuality } from '@/lib/fuzzy'

export const dynamic = 'force-dynamic'

interface RouteParams {
  params: Promise<{ id: string }>
}

function escapeCsvField(val: any): string {
  if (val === null || val === undefined) return ''
  const str = String(val)
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function formatWib(isoString: string): string {
  try {
    const d = new Date(isoString)
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d)
  } catch {
    return isoString
  }
}

export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const { id: deviceId } = await params
    const { searchParams } = new URL(req.url)
    const format = searchParams.get('format') || 'csv'

    if (!deviceId) {
      return NextResponse.json({ error: 'Device ID wajib disertakan.' }, { status: 400 })
    }

    const supabase = createAdminClient()

    const { data: device, error: devErr } = await supabase
      .from('devices')
      .select('id, name, locations(name)')
      .eq('id', deviceId)
      .maybeSingle()

    if (devErr || !device) {
      return NextResponse.json({ error: 'Perangkat tidak ditemukan.' }, { status: 404 })
    }

    const deviceName = device.name || device.id
    const locationName = (device.locations as any)?.name || 'Belum Dipasang'

    // Hitung total record sensor khusus untuk perangkat ini
    const { count, error: countErr } = await supabase
      .from('sensor_readings')
      .select('id', { count: 'exact', head: true })
      .eq('device_id', deviceId)

    if (countErr) {
      return NextResponse.json({ error: `Gagal membaca sensor: ${countErr.message}` }, { status: 500 })
    }

    const totalRows = count || 0
    let allReadings: any[] = []

    if (totalRows > 0) {
      const CHUNK_SIZE = 1000
      const totalChunks = Math.ceil(totalRows / CHUNK_SIZE)

      // Ambil seluruh data sensor secara paralel
      const promises = Array.from({ length: totalChunks }, (_, i) =>
        supabase
          .from('sensor_readings')
          .select('created_at, pm25, co')
          .eq('device_id', deviceId)
          .order('created_at', { ascending: true })
          .range(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE - 1)
      )

      const results = await Promise.all(promises)
      allReadings = results.flatMap(r => r.data || [])
    }

    const rows = allReadings.map(reading => {
      const pm25Val = Number(reading.pm25) || 0
      const coVal = Number(reading.co) || 0
      const fuzzy = evaluateAirQuality(pm25Val, coVal)

      return {
        waktu: formatWib(reading.created_at),
        deviceId: device.id,
        lokasi: locationName,
        pm25: Number(pm25Val.toFixed(1)),
        co: Number(coVal.toFixed(1)),
        score: fuzzy.score,
        status: fuzzy.status,
      }
    })

    const sanitizedDeviceName = deviceName.replace(/[^a-zA-Z0-9_-]/g, '_')
    const dateStr = new Date().toISOString().slice(0, 10)

    const headers = [
      'Waktu',
      'ID_Perangkat',
      'Lokasi',
      'PM25_ugm3',
      'CO_ugm3',
      'Indeks_ISPU_Realtime',
      'Kategori_ISPU_Realtime',
    ]

    // Format Excel XML (.xls)
    if (format === 'xls' || format === 'excel') {
      let xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header">
   <Font ss:Bold="1" ss:Color="#FFFFFF" ss:FontName="Calibri" ss:Size="11"/>
   <Interior ss:Color="#1A1816" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="Cell">
   <Font ss:FontName="Calibri" ss:Size="11"/>
   <Alignment ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="CellNum">
   <Font ss:FontName="Calibri" ss:Size="11"/>
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
  </Style>
 </Styles>
 <Worksheet ss:Name="Dataset_${sanitizedDeviceName.slice(0, 20)}">
  <Table>
   <Column ss:Width="140"/>
   <Column ss:Width="120"/>
   <Column ss:Width="180"/>
   <Column ss:Width="100"/>
   <Column ss:Width="100"/>
   <Column ss:Width="140"/>
   <Column ss:Width="140"/>
   <Row ss:Height="24">
${headers.map(h => `    <Cell ss:StyleID="Header"><Data ss:Type="String">${h}</Data></Cell>`).join('\n')}
   </Row>
`

      for (const r of rows) {
        xml += `   <Row ss:Height="20">
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.waktu}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.deviceId}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.lokasi}</Data></Cell>
    <Cell ss:StyleID="CellNum"><Data ss:Type="Number">${r.pm25}</Data></Cell>
    <Cell ss:StyleID="CellNum"><Data ss:Type="Number">${r.co}</Data></Cell>
    <Cell ss:StyleID="CellNum"><Data ss:Type="Number">${r.score}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.status}</Data></Cell>
   </Row>\n`
      }

      xml += `  </Table>
 </Worksheet>
</Workbook>`

      return new NextResponse(xml, {
        headers: {
          'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
          'Content-Disposition': `attachment; filename="Dataset_${sanitizedDeviceName}_${dateStr}.xls"`,
        },
      })
    }

    // Format CSV dengan UTF-8 BOM
    const csvLines = [headers.join(',')]
    for (const r of rows) {
      csvLines.push([
        r.waktu,
        escapeCsvField(r.deviceId),
        escapeCsvField(r.lokasi),
        r.pm25,
        r.co,
        r.score,
        escapeCsvField(r.status),
      ].join(','))
    }

    const csvContent = '\uFEFF' + csvLines.join('\r\n')

    return new NextResponse(csvContent, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="Dataset_${sanitizedDeviceName}_${dateStr}.csv"`,
      },
    })
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Terjadi kesalahan saat mengekspor data.' }, { status: 500 })
  }
}
