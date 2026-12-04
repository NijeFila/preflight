export interface Post {
  slug: string
  title: string
  body: string
}

export const posts: Post[] = [
  {
    slug: 'identifying-lichens',
    title: 'Identifying lichens on the trail',
    body: 'Start with the growth form: crust, leaf or shrub. The colour comes second.',
  },
  {
    slug: 'winter-tracks',
    title: 'Reading animal tracks in snow',
    body: 'Fresh tracks have sharp edges. Older ones soften and fill with drift.',
  },
]

export function getPost(slug: string): Post | undefined {
  return posts.find((post) => post.slug === slug)
}
