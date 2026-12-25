import { MAX_WORKSPACE_BACKGROUND_DIMENSION } from '../../../../shared/preferences'
import { tr } from '../../../../shared/i18n'

export async function prepareBackgroundImage(
  source: Blob
): Promise<{ dataUrl: string; sizeBytes: number }> {
  const bitmap = await createImageBitmap(source)
  try {
    let prepared: Blob = source
    const longestSide = Math.max(bitmap.width, bitmap.height)
    if (longestSide > MAX_WORKSPACE_BACKGROUND_DIMENSION) {
      const scale = MAX_WORKSPACE_BACKGROUND_DIMENSION / longestSide
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error(tr('prepareBackgroundImage.naoFoiPossivelPrepararA'))
      context.drawImage(bitmap, 0, 0, width, height)
      prepared = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 })
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () =>
        typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error())
      reader.onerror = () => reject(new Error(tr('prepareBackgroundImage.naoFoiPossivelPrepararA')))
      reader.readAsDataURL(prepared)
    })
    return { dataUrl, sizeBytes: prepared.size }
  } finally {
    bitmap.close()
  }
}
