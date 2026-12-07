import { PrismaClient } from '@prisma/client'
import { createApp } from './app.ts'
import { readConfig } from './config.ts'

const config = readConfig(process.env)
const db = new PrismaClient({ datasourceUrl: config.DATABASE_URL })
const server = createApp(db, config).listen(config.PORT, config.HOST, () => {
  console.info(JSON.stringify({ event: 'api_listening', port: config.PORT }))
})
server.requestTimeout = 35_000
server.headersTimeout = 15_000

function stop() {
  server.close(() => { void db.$disconnect() })
  setTimeout(() => server.closeAllConnections(), 10000).unref()
}

process.once('SIGTERM', stop)
process.once('SIGINT', stop)
