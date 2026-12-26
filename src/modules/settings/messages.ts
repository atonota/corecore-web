/** On-screen texts of the settings pages (G-97). */
export const settingsMessages = {
  tr: {
    general: 'Genel ayarlar',
    branding: 'Marka',
    save: 'Ayarları kaydet',
    noClient: 'Ayar bağlantısı kurulmadı. Bu sayfa şimdilik açılamıyor.',
  },
  en: {
    general: 'General settings',
    branding: 'Branding',
    save: 'Save settings',
    noClient: 'The settings connection is not set up. This page cannot open yet.',
  },
} as const;

export type SettingsMessageKey = keyof (typeof settingsMessages)['tr'];
