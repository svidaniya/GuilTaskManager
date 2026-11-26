import { defineConfig } from 'prisma/config'
import { readApiConfig } from './src/config/api'

export default defineConfig({
  schema: 'src/prisma/schema.prisma',
  migrations: { path: 'src/prisma/migrations' },
  datasource: { url: readApiConfig().databaseUrl }
})
