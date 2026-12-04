import { cookies } from 'next/headers'

export default async function DashboardPage() {
  const cookieStore = await cookies()
  const session = cookieStore.get('session')

  if (!session) {
    return <p>Please sign in to see your dashboard.</p>
  }

  return (
    <main>
      <h1>Dashboard</h1>
      <p>Signed in. Session cookie present.</p>
    </main>
  )
}
