// Paths and datasource are supplied by config/api.ts for this app instance.
module.exports = {
  schema: process.env.GUIL_PRISMA_SCHEMA_PATH,
  migrations: { path: process.env.GUIL_PRISMA_MIGRATIONS_PATH },
  datasource: { url: process.env.GUIL_PRISMA_DATABASE_URL }
}
