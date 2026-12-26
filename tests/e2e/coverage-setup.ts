import fs from 'node:fs/promises'
import path from 'node:path'

const RAW_DIR = path.resolve(import.meta.dirname, '../../coverage/e2e/.raw')

export default async function globalSetup(): Promise<void> {
  if (process.env.COLLECT_COVERAGE !== '1') return
  await fs.rm(RAW_DIR, { recursive: true, force: true })
  await fs.mkdir(RAW_DIR, { recursive: true })
}
