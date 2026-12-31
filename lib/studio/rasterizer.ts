import QRCode from "qrcode"
import sharp from "sharp"

const VIEWBOX_RE =
  /viewBox\s*=\s*["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i
const WIDTH_ATTR_RE = /\bwidth\s*=\s*["']([\d.]+)(?:px)?["']/i
const HEIGHT_ATTR_RE = /\bheight\s*=\s*["']([\d.]+)(?:px)?["']/i

function parseSvgBaseDimensions(svgMarkup: string): {
  width: number
  height: number
} {
  const vbMatch = VIEWBOX_RE.exec(svgMarkup)
  if (vbMatch) {
    const width = Number(vbMatch[1])
    const height = Number(vbMatch[2])
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width: Math.round(width), height: Math.round(height) }
    }
  }
  const wMatch = WIDTH_ATTR_RE.exec(svgMarkup)
  const hMatch = HEIGHT_ATTR_RE.exec(svgMarkup)
  const width = wMatch ? Number(wMatch[1]) : 1080
  const height = hMatch ? Number(hMatch[1]) : 1520
  return {
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : 1080,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : 1520,
  }
}

/**
 * Generates an inline vector QR code SVG string (`POST REF` / `/quote/[token]`).
 * Uses Al Ramlah deep petrol teal (`#0C2633`) on crisp white (`#FFFFFF`).
 */
export async function generateQrSvgString(
  url: string,
  size = 96
): Promise<string> {
  const safeTarget = url.trim() || "https://alramlahtravels.com"
  const clampedSize = Math.max(48, Math.min(512, Math.round(size)))
  return QRCode.toString(safeTarget, {
    type: "svg",
    margin: 1,
    width: clampedSize,
    errorCorrectionLevel: "M",
    color: {
      dark: "#0C2633",
      light: "#FFFFFF",
    },
  })
}

/**
 * Zero-Chrome SVG-to-PNG rasterizer powered by `sharp` (`D-12`).
 * - `scale = 1` -> `1080×1520` (default), `1080×1350` (4:5), `1080×1920` (9:16)
 * - `scale = 2` -> `2160×3040` Retina PNG
 * - `scale = 3` -> `3240×4560` Ultra-HD 4K PNG
 */
export async function rasterizePosterSvgToPng(
  svgMarkup: string,
  options?: { readonly scale?: 1 | 2 | 3 }
): Promise<Buffer> {
  const scale: 1 | 2 | 3 = options?.scale ?? 1
  const { width, height } = parseSvgBaseDimensions(svgMarkup)
  const targetWidth = width * scale
  const targetHeight = height * scale

  return sharp(Buffer.from(svgMarkup, "utf8"), {
    density: 72 * scale,
  })
    .resize(targetWidth, targetHeight, { fit: "fill" })
    .png({ compressionLevel: 9 })
    .toBuffer()
}
