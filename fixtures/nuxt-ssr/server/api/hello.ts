export default defineEventHandler((event) => {
  const query = getQuery(event)

  return {
    message: `Hello ${query.name ?? 'world'}`,
    time: new Date().toISOString(),
  }
})
