import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function POST(request: Request) {
  const body = await request.json()

  if (!body.email || !body.message) {
    return NextResponse.json({ error: 'email and message are required' }, { status: 400 })
  }

  await prisma.contactMessage.create({
    data: { email: String(body.email), message: String(body.message) },
  })

  return NextResponse.json({ ok: true }, { status: 201 })
}
