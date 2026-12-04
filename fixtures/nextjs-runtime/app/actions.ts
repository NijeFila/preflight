'use server'

import { revalidatePath } from 'next/cache'
import { prisma } from '@/lib/db'

export async function subscribe(formData: FormData) {
  const email = String(formData.get('email') ?? '').trim()

  if (!email) {
    return
  }

  await prisma.subscriber.upsert({
    where: { email },
    update: {},
    create: { email },
  })

  revalidatePath('/')
}
