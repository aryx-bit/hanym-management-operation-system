/**
 * Helper format mata uang untuk UI Field & Logistics Hanym.
 * Semua nilai uang adalah integer rupiah (tanpa float/desimal).
 */
export function formatRupiah(value: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.trunc(Math.max(0, value)));
}

export function formatTime(isoDateTime: string): string {
  try {
    return new Date(isoDateTime).toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return isoDateTime;
  }
}
