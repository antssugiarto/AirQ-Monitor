import { ImageResponse } from 'next/og'
import fs from 'fs'
import path from 'path'

export const size = { width: 32, height: 32 }
export const contentType = 'image/png'

export default function Icon() {
  const logoData = fs.readFileSync(path.join(process.cwd(), 'public', 'wlogo.png'))
  const logoSrc = 'data:image/png;base64,' + logoData.toString('base64')

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'transparent',
        }}
      >
        <img 
          src={logoSrc} 
          style={{ width: '70%', height: '70%', objectFit: 'contain' }} 
        />
      </div>
    ),
    { ...size }
  )
}
