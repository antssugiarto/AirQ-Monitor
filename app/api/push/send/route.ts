import { NextRequest, NextResponse } from 'next/server'
import { sendPublicPushNotification, PublicPushPayload } from '@/services/push'

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get('authorization')
    if (authHeader !== `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as PublicPushPayload
    if (!body.locationName || !body.airQualityStatus || !body.airQualityResultId) {
      return NextResponse.json({ error: 'Data payload tidak lengkap.' }, { status: 400 })
    }

    await sendPublicPushNotification(body)
    return NextResponse.json({ ok: true })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal Server Error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
