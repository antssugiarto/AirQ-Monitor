import { NextRequest, NextResponse } from 'next/server'
import { savePushSubscription, deletePushSubscription } from '@/repositories/push-subscriptions'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { endpoint, keys } = body

    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return NextResponse.json({ error: 'Data subscription tidak lengkap.' }, { status: 400 })
    }

    await savePushSubscription({
      endpoint,
      p256dh: keys.p256dh,
      auth:   keys.auth,
    })

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Gagal menyimpan subscription.' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json()
    const { endpoint } = body

    if (endpoint) {
      await deletePushSubscription(endpoint)
    }

    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: 'Gagal menghapus subscription.' }, { status: 500 })
  }
}

