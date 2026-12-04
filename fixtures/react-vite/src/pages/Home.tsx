import { useEffect, useState } from 'react'

interface Trail {
  id: number
  name: string
}

export default function Home() {
  const [trails, setTrails] = useState<Trail[]>([])

  useEffect(() => {
    const base = import.meta.env.VITE_API_URL ?? ''
    fetch(`${base}/api/trails`)
      .then((res) => res.json())
      .then(setTrails)
      .catch(() => setTrails([]))
  }, [])

  return (
    <section>
      <h1>Recent trails</h1>
      <ul>
        {trails.map((trail) => (
          <li key={trail.id}>{trail.name}</li>
        ))}
      </ul>
    </section>
  )
}
