/**
 * Photos on their way to POST /scan.
 *
 * `toScanJpeg` redraws whatever the camera produced (HEIC included, where the
 * browser can show it) as a JPEG no longer than MAX_EDGE. That keeps the
 * fine print legible and the upload small, and because only pixels survive the
 * redraw, the photo's location data never leaves the phone.
 *
 * The pending photo carries one picked on another screen over to #/scan: a
 * camera can only be opened from a tap, so the list takes the photo itself.
 */
const MAX_EDGE = 2000
const JPEG_QUALITY = 0.85

/** Scale to fit within `max` on the long edge; never enlarges. */
export function fitWithin(
  width: number,
  height: number,
  max: number,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** The photo as a base64 JPEG, upright. Throws if the browser can't open it. */
export async function toScanJpeg(file: Blob): Promise<string> {
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    // decode() rejects on a format this browser doesn't know.
    await img.decode().catch(() => {
      throw new Error('this browser can’t open that photo')
    })
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, MAX_EDGE)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY).split(',')[1]
  } finally {
    URL.revokeObjectURL(src)
  }
}

let pending: Blob | null = null
export const setPendingPhoto = (file: Blob | null) => {
  pending = file
}
export const peekPendingPhoto = () => pending
