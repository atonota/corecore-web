/** On-screen texts of the settings pages (G-97). */
export const settingsMessages = {
  tr: {
    general: 'Genel ayarlar',
    branding: 'Marka',
    hr: 'İK ayarları',
    save: 'Ayarları kaydet',
    noClient: 'Ayar bağlantısı kurulmadı. Bu sayfa şimdilik açılamıyor.',
  },
  en: {
    general: 'General settings',
    branding: 'Branding',
    hr: 'HR settings',
    save: 'Save settings',
    noClient: 'The settings connection is not set up. This page cannot open yet.',
  },
} as const;

export type SettingsMessageKey = keyof (typeof settingsMessages)['tr'];

export const guardianMessages = {
  tr: {
    title: 'Veli onayı',
    email: 'Velinizin e-posta adresi',
    send: 'Onay iste',
    pending: 'Velinizin onayını bekliyoruz.',
    reason: 'Veliniz onay verene kadar bu seçenekler kapalı kalır.',
    measurement: 'Ölçüm',
    personalization: 'Kişiselleştirme',
    refresh: 'Onay durumunu kontrol et',
    error: 'İsteğin sonucunu doğrulayamadık. Onay durumunu kontrol edin.',
  },
  en: {
    title: 'Guardian consent',
    email: 'Guardian email address',
    send: 'Request consent',
    pending: 'Waiting for your guardian’s consent.',
    reason: 'These options stay off until your guardian gives consent.',
    measurement: 'Measurement',
    personalization: 'Personalization',
    refresh: 'Check consent status',
    error: 'We could not confirm the request. Check the consent status.',
  },
} as const;
