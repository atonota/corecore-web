/**
 * English source and Turkish copy for the shell's status parts (G-93):
 * the offline notice, the unread notification counter and the command field's search results.
 * Numbers arrive as formatted text. The caller formats them with `useFormat()` (IC-13).
 */
export const statusMessages = {
  en: {
    offline:
      'You are offline. Saving and searching do not work. This notice goes away when the connection returns.',
    unread: (n: string, one: boolean) =>
      one ? `${n} unread notification` : `${n} unread notifications`,
    results: 'Search results',
    searching: 'Searching.',
    noResults: 'No records found.',
    searchFailed: 'Could not search. Check the connection and try again.',
  },
  tr: {
    offline: 'Bağlantı yok. Kaydetme ve arama çalışmaz. Bağlantı gelince bu uyarı kalkar.',
    unread: (n: string) => `${n} okunmamış bildirim`,
    results: 'Arama sonuçları',
    searching: 'Aranıyor.',
    noResults: 'Kayıt bulunamadı.',
    searchFailed: 'Arama yapılamadı. Bağlantıyı denetleyip yeniden deneyin.',
  },
} as const;
