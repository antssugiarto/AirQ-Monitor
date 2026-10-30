import AuthSlider from '@/components/auth/AuthSlider'

export const metadata = {
  title: 'AirQ Monitor',
  description: 'Kelola sistem pemantauan kualitas udara.'
}

export default function LoginPage() {
  return <AuthSlider initialMode="login" initialStep="otp" />
}
