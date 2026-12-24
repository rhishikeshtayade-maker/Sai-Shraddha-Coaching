/**
 * Sanitizes an untrusted redirect target so only relative same-origin paths
 * are allowed, blocking protocol-relative (`//evil.com`), backslash (`/\`),
 * encoded (`/%2f/evil.com`, `/%5cevil.com`), and absolute external URLs.
 */
export function sanitizeRedirectPath(
  rawNext: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!rawNext) return fallback;
  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\r\n\t\0\\]/.test(trimmed)
  ) {
    return fallback;
  }

  try {
    const decoded = decodeURIComponent(trimmed);
    if (
      !decoded.startsWith("/") ||
      decoded.startsWith("//") ||
      decoded.startsWith("/\\") ||
      /[\r\n\t\0\\]/.test(decoded)
    ) {
      return fallback;
    }

    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
