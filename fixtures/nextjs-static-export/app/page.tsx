import Image from 'next/image'
import Link from 'next/link'
import { posts } from '@/lib/posts'

export default function HomePage() {
  return (
    <>
      <Image src="/logo.svg" alt="Field Guide" width={160} height={48} priority />
      <h1>Latest notes</h1>
      <ul>
        {posts.map((post) => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}/`}>{post.title}</Link>
          </li>
        ))}
      </ul>
    </>
  )
}
