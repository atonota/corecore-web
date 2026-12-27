/** On-screen texts of the settings pages (G-97). */
export const settingsMessages = {
  tr: {
    general: 'Genel ayarlar',
    branding: 'Marka',
    hr: 'İK ayarları',
    save: 'Ayarları kaydet',
    noClient: 'Ayar bağlantısı kurulmadı. Bu sayfa şimdilik açılamıyor.',
    densityTitle: 'Görünüm',
    densityLabel: 'Ekran yoğunluğu',
    densityAuto: 'Önerilen',
    densityComfortable: 'Rahat',
    densityCompact: 'Sıkı',
    densityHelp:
      'Sıkı seçenek satırlar arasındaki boşluğu azaltır. Düğmeler ve alanlar biraz alçalır. Yazı ve dokunma alanı küçülmez. Önerilen seçenek bölgenize göre gelir. Seçiminiz bu tarayıcıda saklanır.',
  },
  en: {
    general: 'General settings',
    branding: 'Branding',
    hr: 'HR settings',
    save: 'Save settings',
    noClient: 'The settings connection is not set up. This page cannot open yet.',
    densityTitle: 'Display',
    densityLabel: 'Screen density',
    densityAuto: 'Suggested',
    densityComfortable: 'Comfortable',
    densityCompact: 'Compact',
    densityHelp:
      'Compact reduces the space between rows. Buttons and fields get a little shorter. Text and touch areas do not shrink. The suggested option comes from your region. Your choice is kept in this browser.',
  },
} as const;

export type SettingsMessageKey = keyof (typeof settingsMessages)['tr'];
