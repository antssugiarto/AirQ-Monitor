import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  // if "next" is in param, use it as the redirect URL
  const next = searchParams.get('next') ?? '/admin/profil'

  if (code) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    
    if (!error && data?.user) {
      // Sinkronisasikan email baru ke tabel public.users
      await supabase
        .from('users')
        .update({ email: data.user.email })
        .eq('id', data.user.id)

      // Cek jika rute redirect adalah /admin/profil, tambahkan parameter sukses
      const finalRedirect = next.includes('/admin/profil') 
        ? `${origin}${next}?success=email_updated`
        : `${origin}${next}`

      return NextResponse.redirect(finalRedirect)
    } else if (error) {
      console.error("Error exchanging code for session:", error.message)
    }
  }

  // Jika gagal atau tidak ada code, alihkan ke homepage atau halaman login
  return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`)
}
