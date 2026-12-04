import Fastify from 'fastify'

const app = Fastify({ logger: true })

app.get('/health', async () => ({ status: 'ok' }))

app.get('/api/projects', async () => [
  { id: 1, name: 'Website relaunch' },
  { id: 2, name: 'Mobile onboarding' },
])

const port = Number(process.env.PORT ?? 4000)

try {
  await app.listen({ port, host: '0.0.0.0' })
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
