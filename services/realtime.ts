import { createAdminClient } from '@/lib/supabase/admin'
import { RealtimeSensorPayload } from '@/types'

export type { RealtimeSensorPayload }

let _supabaseClient: ReturnType<typeof createAdminClient> | null = null
let _channel: ReturnType<ReturnType<typeof createAdminClient>['channel']> | null = null
let _channelSubscribed = false
let _subscribePromise: Promise<boolean> | null = null

function ensureChannel(): Promise<boolean> {
  if (_channelSubscribed && _channel) {
    return Promise.resolve(true)
  }

  if (_subscribePromise) {
    return _subscribePromise
  }

  if (!_supabaseClient) {
    _supabaseClient = createAdminClient()
  }

  _channel = _supabaseClient.channel('dashboard:realtime')

  const p = new Promise<boolean>((resolve) => {
    const timeout = setTimeout(() => {
      resolve(false)
    }, 1200)

    _channel!.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        clearTimeout(timeout)
        _channelSubscribed = true
        resolve(true)
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        _channelSubscribed = false
        clearTimeout(timeout)
        resolve(false)
      }
    })
  })

  _subscribePromise = p.finally(() => {
    _subscribePromise = null
  })

  return p
}

// Kirim event broadcast realtime ke channel WebSocket 'dashboard:realtime' secara instan (< 15ms jika warm)
export async function broadcastSensorUpdate(payload: RealtimeSensorPayload): Promise<void> {
  try {
    const isReady = await ensureChannel()
    if (isReady && _channel) {
      await _channel.send({
        type: 'broadcast',
        event: 'sensor_update',
        payload,
      })
      return
    }

    // Fallback jika channel persisten gagal: gunakan channel one-shot
    const fallbackClient = createAdminClient()
    const fallbackChannel = fallbackClient.channel('dashboard:realtime')

    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        fallbackClient.removeChannel(fallbackChannel)
        resolve()
      }, 1000)

      fallbackChannel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          try {
            await fallbackChannel.send({
              type: 'broadcast',
              event: 'sensor_update',
              payload,
            })
          } finally {
            clearTimeout(timer)
            fallbackClient.removeChannel(fallbackChannel)
            resolve()
          }
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer)
          fallbackClient.removeChannel(fallbackChannel)
          resolve()
        }
      })
    })
  } catch (err) {
    console.error('[realtime] broadcastSensorUpdate failed:', err)
  }
}
