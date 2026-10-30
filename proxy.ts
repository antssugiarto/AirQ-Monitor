import { type NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

const IDLE_TIMEOUT_MS = 15 * 60 * 1000 // 15 menit batas tidak aktif

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()
  const pathname = request.nextUrl.pathname

  const lastActivity = request.cookies.get('airq_last_activity')?.value
  const now = Date.now()
  const isIdle = !!lastActivity && (now - parseInt(lastActivity, 10)) > IDLE_TIMEOUT_MS

  // Tolak akses ke /admin jika belum login atau sesi sudah habis (idle > 15 menit)
  if ((!user || isIdle) && pathname.startsWith('/admin')) {
    const loginUrl = new URL('/login', request.url)
    const redirectResponse = NextResponse.redirect(loginUrl)
    redirectResponse.cookies.delete('airq_last_activity')
    return redirectResponse
  }

  // Jika sudah login dan sesi masih aktif, jangan izinkan buka /login lagi
  if (user && !isIdle && pathname === '/login') {
    return NextResponse.redirect(new URL('/admin', request.url))
  }

  // Jika sedang aktif di rute admin, segarkan cookie aktivitas
  if (user && pathname.startsWith('/admin')) {
    response.cookies.set('airq_last_activity', now.toString(), {
      path: '/',
      sameSite: 'lax',
    })
  }

  return response
}

export { proxy as middleware }

export const config = {
  matcher: ['/admin/:path*', '/login'],
}

