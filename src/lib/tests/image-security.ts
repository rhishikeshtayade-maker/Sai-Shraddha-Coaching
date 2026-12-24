export const ALLOWED_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "webp"] as const;
export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_QUESTION_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface ImageValidationResult {
  valid: boolean;
  detectedMime?: "image/jpeg" | "image/png" | "image/webp";
  extension?: "jpg" | "png" | "webp";
  error?: string;
}

/**
 * Inspects file magic bytes to verify the actual binary format matches JPG, PNG, or WebP.
 * Never trusts file extensions or client-supplied MIME types alone.
 */
export function detectImageMagicBytes(
  bytes: Uint8Array
): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function validateQuestionImageBytes(params: {
  filename: string;
  declaredMime?: string;
  bytes: Uint8Array;
}): ImageValidationResult {
  const { filename, declaredMime, bytes } = params;

  if (bytes.byteLength === 0) {
    return { valid: false, error: `${filename}: Image file is empty.` };
  }

  if (bytes.byteLength > MAX_QUESTION_IMAGE_BYTES) {
    return {
      valid: false,
      error: `${filename}: Image exceeds maximum size of 5 MB.`,
    };
  }

  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if (
    !ALLOWED_IMAGE_EXTENSIONS.includes(
      ext as (typeof ALLOWED_IMAGE_EXTENSIONS)[number]
    )
  ) {
    return {
      valid: false,
      error: `${filename}: Unsupported extension. Allowed: JPG, JPEG, PNG, WebP.`,
    };
  }

  if (
    declaredMime &&
    !ALLOWED_IMAGE_MIME_TYPES.includes(
      declaredMime.toLowerCase() as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      error: `${filename}: Unsupported MIME type (${declaredMime}).`,
    };
  }

  const detected = detectImageMagicBytes(bytes);
  if (!detected) {
    return {
      valid: false,
      error: `${filename}: File content does not match a valid JPG, PNG, or WebP image.`,
    };
  }

  const extNormalized: "jpg" | "png" | "webp" =
    detected === "image/jpeg"
      ? "jpg"
      : detected === "image/png"
      ? "png"
      : "webp";

  return {
    valid: true,
    detectedMime: detected,
    extension: extNormalized,
  };
}

export function sanitizeImageFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "image";
  return base.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
}
