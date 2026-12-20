import { createAdminClient } from '@/lib/supabase/admin'

export interface PushSubscriptionRow {
  endpoint: string
  p256dh: string
  auth: string
}

export async function savePushSubscription(sub: PushSubscriptionRow): Promise<void> {
  const supabase = createAdminClient()
  await supabase
    .from('push_subscriptions')
    .upsert([sub], { onConflict: 'endpoint' })
}

export async function getAllPushSubscriptions(): Promise<PushSubscriptionRow[]> {
  const supabase = createAdminClient()
  const { data } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
  return (data as PushSubscriptionRow[]) ?? []
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  const supabase = createAdminClient()
  await supabase
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', endpoint)
}
