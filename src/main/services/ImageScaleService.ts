import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

import { loggerService } from '@logger'

const logger = loggerService.withContext('ImageScaleService')
const readFile = promisify(fs.readFile)

/**
 * Scale an image in the main process using Sharp or canvas fallback.
 * Returns a base64 data URL of the scaled image.
 */
export async function scaleImageInMain(filePath: string, percent: number): Promise<string> {
  if (percent <= 0 || percent > 100) {
    throw new Error(`Invalid scale percent: ${percent}`)
  }

  const ext = path.extname(filePath).toLowerCase()
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp'
  }
  const mime = mimeMap[ext] || 'image/png'

  // Try to use sharp if available (faster and more efficient)
  try {
    const sharp = await import('sharp')
    const image = sharp.default(filePath)
    const metadata = await image.metadata()
    const targetWidth = Math.round(((metadata.width || 0) * percent) / 100)
    const buffer = await image.resize(targetWidth).toBuffer()
    return `data:${mime};base64,${buffer.toString('base64')}`
  } catch {
    // Sharp not available, fall back to reading the file and returning it
    // The renderer can then use OffscreenCanvas to scale
    logger.warn('Sharp not available, returning raw file for renderer-side scaling')
    const buffer = await readFile(filePath)
    return `data:${mime};base64,${buffer.toString('base64')}`
  }
}
