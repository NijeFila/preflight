import Image from 'next/image'
import { subscribe } from './actions'

export default function HomePage() {
  return (
    <main>
      <Image
        src="https://images.example-cdn.com/members/welcome.jpg"
        alt="Members at the front desk"
        width={960}
        height={480}
        priority
      />
      <h1>Member Portal</h1>
      <form action={subscribe}>
        <input type="email" name="email" placeholder="you@example.com" required />
        <button type="submit">Subscribe</button>
      </form>
    </main>
  )
}
