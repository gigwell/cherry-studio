import { loggerService } from '@logger'
import * as OcrService from '@renderer/services/ocr/OcrService'
import type { FileMetadata, ImageFileMetadata, OcrProvider, OcrResult } from '@renderer/types'
import { isImageFileMetadata } from '@renderer/types'

const logger = loggerService.withContext('ImageProcessingService')

export interface ImageProcessingConfig {
  ocrEnabled: boolean
  scalePercent: number
  includeOriginalImage: boolean
  ocrProvider: OcrProvider | null
}

export interface ProcessedImageContent {
  type: 'text' | 'image'
  content: string // text content or base64 data URL
  originalFile?: FileMetadata
  processingType: 'ocr' | 'scale' | 'none'
}

/**
 * Process image attachments before sending to the LLM.
 * Applies OCR or scaling based on the configuration.
 */
export async function processImageAttachments(
  files: FileMetadata[],
  config: ImageProcessingConfig
): Promise<ProcessedImageContent[]> {
  const results: ProcessedImageContent[] = []

  for (const file of files) {
    if (!isImageFileMetadata(file)) {
      // Non-image files pass through unchanged
      results.push({
        type: 'image',
        content: '',
        originalFile: file,
        processingType: 'none'
      })
      continue
    }

    if (config.ocrEnabled && config.ocrProvider) {
      try {
        const ocrResult = await performOcr(file, config.ocrProvider)
        const result: ProcessedImageContent = {
          type: 'text',
          content: ocrResult.text,
          originalFile: config.includeOriginalImage ? file : undefined,
          processingType: 'ocr'
        }
        results.push(result)
      } catch (error) {
        logger.warn('OCR failed, proceeding with raw image', error as Error)
        results.push({
          type: 'image',
          content: '',
          originalFile: file,
          processingType: 'none'
        })
      }
    } else if (config.scalePercent > 0 && config.scalePercent < 100) {
      try {
        const scaledDataUrl = await scaleImage(file, config.scalePercent)
        results.push({
          type: 'image',
          content: scaledDataUrl,
          originalFile: file,
          processingType: 'scale'
        })
      } catch (error) {
        logger.warn('Image scaling failed, proceeding with original', error as Error)
        results.push({
          type: 'image',
          content: '',
          originalFile: file,
          processingType: 'none'
        })
      }
    } else {
      results.push({
        type: 'image',
        content: '',
        originalFile: file,
        processingType: 'none'
      })
    }
  }

  return results
}

async function performOcr(file: ImageFileMetadata, provider: OcrProvider): Promise<OcrResult> {
  return OcrService.ocr(file, provider)
}

async function scaleImage(file: ImageFileMetadata, percent: number): Promise<string> {
  // Use canvas-based resize in renderer process
  // First, get the image data URL via the existing file API
  // NOTE: Use file.id + file.ext (on-disk filename). The base64Image API
  // resolves the path as storageDir + arg, and files on disk are named
  // uuid.ext. Do NOT use file.name — findDuplicateFile has a bug that
  // double-appends the extension (name = "uuid.png.png").
  const fileId = file.id + file.ext
  const imageData = await window.api.file.base64Image(fileId)
  const dataUrl = imageData.data

  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const newWidth = Math.round(img.width * (percent / 100))
      const newHeight = Math.round(img.height * (percent / 100))

      const canvas = new OffscreenCanvas(newWidth, newHeight)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Failed to get canvas context'))
        return
      }

      ctx.drawImage(img, 0, 0, newWidth, newHeight)

      canvas
        .convertToBlob({ type: 'image/png' })
        .then((blob) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.onerror = reject
          reader.readAsDataURL(blob)
        })
        .catch(reject)
    }
    img.onerror = () => reject(new Error('Failed to load image for scaling'))
    img.src = dataUrl
  })
}
