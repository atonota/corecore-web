/**
 * Visible texts of the tour panel. The tour definition gives the tour content (step title and text).
 * Texts that need values are functions. A sentence is not assembled from parts.
 */
export const tourText = {
  label: (name: string) => `Tur: ${name}`,
  progress: (current: number, total: number) => `Adım ${current} / ${total}`,
  announce: (current: number, total: number, title: string) =>
    `Adım ${current} / ${total}: ${title}`,
  back: 'Geri',
  next: 'İleri',
  finish: 'Bitir',
  snooze: 'Ertele',
  skip: 'Turu atla',
  restart: 'Turu yeniden başlat',
} as const;
