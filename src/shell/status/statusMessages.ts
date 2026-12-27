/**
 * English source and Turkish copy for the shell's status parts (G-93):
 * the offline notice, the unread notification counter and the command field's search results.
 * Numbers arrive as formatted text. The caller formats them with `useFormat()` (IC-13).
 */
export const statusMessages = {
  en: {
    retry: 'Retry removal',
    serverFailed: 'The server could not remove the subscription.',
    serverRemoved: 'The server removed the subscription.',
    browserFailed: 'The browser could not cancel the subscription.',
    browserRemoved: 'The browser cancelled the subscription.',
    workerFailed: 'The browser could not remove the notification worker.',
    settings: 'Notification settings',
    push: 'Push notifications',
    title: 'New notification',
    close: 'Close',
    unavailable: 'The notification service is unavailable.',
    denied: 'Notification permission was denied. Allow notifications in your browser settings.',
    install: 'On iPhone or iPad, add this app to your Home Screen and open it there.',
    unsupported: 'This browser does not support push notifications.',
    failed: 'Could not update notifications. Try again.',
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
    retry: 'Silmeyi yeniden dene',
    serverFailed: 'Sunucu aboneliği silemedi.',
    serverRemoved: 'Sunucu aboneliği sildi.',
    browserFailed: 'Tarayıcı aboneliği iptal edemedi.',
    browserRemoved: 'Tarayıcı aboneliği iptal etti.',
    workerFailed: 'Tarayıcı bildirim çalışanını kaldıramadı.',
    settings: 'Bildirim ayarları',
    push: 'Anlık bildirim',
    title: 'Yeni bildirim',
    close: 'Kapat',
    unavailable: 'Anlık bildirim hizmeti henüz hazır değil.',
    denied: 'Bildirim iznini reddettiniz. Tarayıcı ayarlarından bildirimlere izin verebilirsiniz.',
    install:
      'iPhone veya iPad’de uygulamayı ana ekrana ekleyin. Sonra uygulamayı ana ekrandan açın.',
    unsupported: 'Bu tarayıcı anlık bildirimleri desteklemiyor.',
    failed: 'Bildirim ayarı değiştirilemedi. Yeniden deneyin.',
    offline: 'Bağlantı yok. Kaydetme ve arama çalışmaz. Bağlantı gelince bu uyarı kalkar.',
    unread: (n: string) => `${n} okunmamış bildirim`,
    results: 'Arama sonuçları',
    searching: 'Aranıyor.',
    noResults: 'Kayıt bulunamadı.',
    searchFailed: 'Arama yapılamadı. Bağlantıyı denetleyip yeniden deneyin.',
  },
} as const;
