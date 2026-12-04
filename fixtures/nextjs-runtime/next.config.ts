import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.example-cdn.com',
        pathname: '/members/**',
      },
    ],
  },
  async rewrites() {
    return [
      {
        source: '/help/:path*',
        destination: 'https://help.example.com/:path*',
      },
    ]
  },
}

export default nextConfig
