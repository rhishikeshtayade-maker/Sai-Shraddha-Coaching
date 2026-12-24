export function parsePageParam(
  raw: string | string[] | null | undefined
): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return 1;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return 1;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) return 1;
  return parsed;
}

export function getPaginationRange(page: number, pageSize: number) {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const safePage = Number.isSafeInteger(page) && page >= 1 ? page : 1;
  const from = (safePage - 1) * safePageSize;
  const to = from + safePageSize - 1;
  return { page: safePage, pageSize: safePageSize, from, to };
}

export interface PaginationMeta {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  startItem: number;
  endItem: number;
  hasPrev: boolean;
  hasNext: boolean;
  isOutOfRange: boolean;
}

export function getPaginationMeta(
  requestedPage: number,
  totalCount: number,
  pageSize: number
): PaginationMeta {
  const safeTotal = Math.max(0, Math.floor(totalCount));
  const safeSize = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const safeRequested =
    Number.isSafeInteger(requestedPage) && requestedPage >= 1
      ? requestedPage
      : 1;
  const isOutOfRange = safeTotal > 0 && safeRequested > totalPages;
  const currentPage = Math.min(safeRequested, totalPages);
  const startItem = safeTotal === 0 ? 0 : (currentPage - 1) * safeSize + 1;
  const endItem = safeTotal === 0 ? 0 : Math.min(currentPage * safeSize, safeTotal);

  return {
    currentPage,
    totalPages,
    totalCount: safeTotal,
    startItem,
    endItem,
    hasPrev: currentPage > 1,
    hasNext: currentPage < totalPages,
    isOutOfRange,
  };
}
