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
    return d.toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).replace(/\./g, ':')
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

    // Ambil riwayat pembacaan sensor secara bertahap
    const allReadings: any[] = []
    const CHUNK_SIZE = 2500
    let from = 0

    while (true) {
      const { data, error } = await supabase
        .from('sensor_readings')
        .select('id, created_at, pm25, co')
        .eq('device_id', deviceId)
        .order('created_at', { ascending: true })
        .range(from, from + CHUNK_SIZE - 1)

      if (error) {
        return NextResponse.json({ error: `Gagal membaca sensor: ${error.message}` }, { status: 500 })
      }

      if (!data || data.length === 0) break
      allReadings.push(...data)
      if (data.length < CHUNK_SIZE) break
      from += CHUNK_SIZE
    }

    const rows = allReadings.map((reading, index) => {
      const pm25Val = Number(reading.pm25) || 0
      const coVal = Number(reading.co) || 0
      const fuzzy = evaluateAirQuality(pm25Val, coVal)

      const activeRulesStr = (fuzzy.activeRules || [])
        .map((ar: { id: string; alpha: number }) => `${ar.id}(${ar.alpha})`)
        .join('; ') || '-'

      return {
        no: index + 1,
        waktuWib: formatWib(reading.created_at),
        waktuUtc: reading.created_at,
        deviceId: device.id,
        deviceName,
        locationName,
        pm25: Number(pm25Val.toFixed(1)),
        co: Number(coVal.toFixed(1)),
        score: fuzzy.score,
        status: fuzzy.status,
        dominantPollutant: fuzzy.dominantPollutant,
        activeRules: activeRulesStr,
      }
    })

    const sanitizedDeviceName = deviceName.replace(/[^a-zA-Z0-9_-]/g, '_')
    const dateStr = new Date().toISOString().slice(0, 10)

    // Format Excel XML (.xls)
    if (format === 'xls' || format === 'excel') {
      const headers = [
        'No',
        'Waktu (WIB)',
        'Timestamp UTC',
        'ID Perangkat',
        'Nama Perangkat',
        'Lokasi',
        'PM2.5 (µg/m³)',
        'CO (µg/m³)',
        'Skor ISPU-Fuzzy',
        'Status Kualitas Udara',
        'Polutan Dominan',
        'Aturan Fuzzy Terpicu',
      ]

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
   <Column ss:Width="40"/>
   <Column ss:Width="130"/>
   <Column ss:Width="150"/>
   <Column ss:Width="100"/>
   <Column ss:Width="130"/>
   <Column ss:Width="120"/>
   <Column ss:Width="90"/>
   <Column ss:Width="90"/>
   <Column ss:Width="100"/>
   <Column ss:Width="120"/>
   <Column ss:Width="100"/>
   <Column ss:Width="160"/>
   <Row ss:Height="24">
${headers.map(h => `    <Cell ss:StyleID="Header"><Data ss:Type="String">${h}</Data></Cell>`).join('\n')}
   </Row>
`

      for (const r of rows) {
        xml += `   <Row ss:Height="20">
    <Cell ss:StyleID="CellNum"><Data ss:Type="Number">${r.no}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.waktuWib}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.waktuUtc}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.deviceId}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.deviceName}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.locationName}</Data></Cell>
    <Cell ss:StyleID="CellNum"><Data ss:Type="Number">${r.pm25}</Data></Cell>
    <Cell ss:StyleID="CellNum"><Data ss:Type="Number">${r.co}</Data></Cell>
    <Cell ss:StyleID="CellNum"><Data ss:Type="Number">${r.score}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.status}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.dominantPollutant}</Data></Cell>
    <Cell ss:StyleID="Cell"><Data ss:Type="String">${r.activeRules}</Data></Cell>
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
    const headers = [
      'No',
      'Waktu_WIB',
      'Timestamp_UTC',
      'ID_Perangkat',
      'Nama_Perangkat',
      'Lokasi',
      'PM25_ugm3',
      'CO_ugm3',
      'Indeks_ISPU_Fuzzy',
      'Kategori_Kualitas_Udara',
      'Polutan_Dominan',
      'Aturan_Fuzzy_Terpicu',
    ]

    const csvLines = [headers.join(',')]
    for (const r of rows) {
      csvLines.push([
        r.no,
        escapeCsvField(r.waktuWib),
        escapeCsvField(r.waktuUtc),
        escapeCsvField(r.deviceId),
        escapeCsvField(r.deviceName),
        escapeCsvField(r.locationName),
        r.pm25,
        r.co,
        r.score,
        escapeCsvField(r.status),
        escapeCsvField(r.dominantPollutant),
        escapeCsvField(r.activeRules),
      ].join(','))
    }

    // Prepend UTF-8 BOM agar Microsoft Excel langsung mengenali karakter dan format kolom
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
