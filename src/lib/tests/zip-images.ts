import JSZip from "jszip";
import {
  sanitizeImageFilename,
  validateQuestionImageBytes,
} from "./image-security";

export const MAX_ZIP_ARCHIVE_BYTES = 25 * 1024 * 1024; // 25 MB compressed
export const MAX_ZIP_EXTRACTED_BYTES = 50 * 1024 * 1024; // 50 MB total extracted

export interface ExtractedZipImage {
  filename: string;
  normalizedKey: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  bytes: Uint8Array;
  sizeBytes: number;
}

export interface ZipImageExtractionResult {
  imagesByName: Map<string, ExtractedZipImage>;
  errors: string[];
  warnings: string[];
}

export function isUnsafeZipPath(entryName: string): boolean {
  if (!entryName || entryName.includes("\0")) return true;
  if (entryName.startsWith("/") || entryName.startsWith("\\")) return true;
  if (/^[a-zA-Z]:/.test(entryName)) return true;
  const segments = entryName.split(/[\\/]/);
  return segments.some((seg) => seg === ".." || seg === ".");
}

export async function extractValidatedImagesFromZip(
  zipBuffer: ArrayBuffer | Uint8Array
): Promise<ZipImageExtractionResult> {
  const byteLen =
    zipBuffer instanceof Uint8Array ? zipBuffer.byteLength : zipBuffer.byteLength;

  if (byteLen > MAX_ZIP_ARCHIVE_BYTES) {
    return {
      imagesByName: new Map(),
      errors: ["ZIP archive exceeds maximum size of 25 MB."],
      warnings: [],
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch {
    return {
      imagesByName: new Map(),
      errors: ["Unable to read ZIP archive. Ensure it is a valid .zip file."],
      warnings: [],
    };
  }

  const imagesByName = new Map<string, ExtractedZipImage>();
  const errors: string[] = [];
  const warnings: string[] = [];
  let totalExtracted = 0;

  for (const [entryPath, zipObj] of Object.entries(zip.files)) {
    if (zipObj.dir) continue;

    // Ignore macOS resource forks cleanly
    if (entryPath.startsWith("__MACOSX/") || entryPath.endsWith(".DS_Store")) {
      continue;
    }

    if (isUnsafeZipPath(entryPath)) {
      errors.push(`Unsafe ZIP entry rejected: "${entryPath}".`);
      continue;
    }

    const baseName = entryPath.split(/[\\/]/).pop() ?? "";
    if (!baseName) continue;

    const bytes = await zipObj.async("uint8array");
    totalExtracted += bytes.byteLength;

    if (totalExtracted > MAX_ZIP_EXTRACTED_BYTES) {
      errors.push(
        "ZIP extracted content exceeds the 50 MB total safety limit."
      );
      break;
    }

    const validation = validateQuestionImageBytes({
      filename: baseName,
      bytes,
    });

    if (!validation.valid || !validation.detectedMime) {
      errors.push(validation.error ?? `Invalid image "${baseName}" in ZIP.`);
      continue;
    }

    const normalizedKey = baseName.toLowerCase();
    if (imagesByName.has(normalizedKey)) {
      errors.push(
        `Duplicate image filename "${baseName}" found in ZIP archive.`
      );
      continue;
    }

    imagesByName.set(normalizedKey, {
      filename: sanitizeImageFilename(baseName),
      normalizedKey,
      mimeType: validation.detectedMime,
      bytes,
      sizeBytes: bytes.byteLength,
    });
  }

  return { imagesByName, errors, warnings };
}

export function reconcileExcelAndZipImages(
  referencedFilenames: { rowNumber: number; filename: string | null }[],
  imagesByName: Map<string, ExtractedZipImage>
): {
  missingReferences: string[];
  unusedImages: string[];
  matchedCount: number;
} {
  const missingReferences: string[] = [];
  const usedKeys = new Set<string>();
  let matchedCount = 0;

  for (const item of referencedFilenames) {
    if (!item.filename) continue;
    const key = item.filename.trim().toLowerCase();
    if (!imagesByName.has(key)) {
      missingReferences.push(
        `Row ${item.rowNumber}: Referenced image "${item.filename}" is missing.`
      );
    } else {
      usedKeys.add(key);
      matchedCount += 1;
    }
  }

  const unusedImages: string[] = [];
  for (const [key, img] of imagesByName.entries()) {
    if (!usedKeys.has(key)) {
      unusedImages.push(img.filename);
    }
  }

  return { missingReferences, unusedImages, matchedCount };
}
