import type { ReactNode } from 'react'

export const metadata = {
  title: 'Member Portal',
  description: 'Sign in to manage your membership.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
