/** Texts of the tour demo page. The page exists only in the e2e build, so they stay out of the catalogue. */
export const tourDemoMessages = {
  en: {
    title: 'Tour demo',
    form: { label: 'Leave form', reason: 'Reason', save: 'Save' },
    intro: { title: 'Welcome', body: 'This short tour shows how to write a leave request.' },
    reason: {
      title: 'Reason',
      body: 'Write the reason for your leave in this field. You can type while the tour is open.',
    },
    save: { title: 'Save', body: 'When you finish, select the save button.' },
  },
  tr: {
    title: 'Tur denemesi',
    form: { label: 'İzin formu', reason: 'Gerekçe', save: 'Kaydet' },
    intro: {
      title: 'Hoş geldiniz',
      body: 'Bu kısa tur izin isteğini nasıl yazacağınızı gösterir.',
    },
    reason: {
      title: 'Gerekçe',
      body: 'İzin gerekçesini bu alana yazın. Tur açıkken de yazabilirsiniz.',
    },
    save: { title: 'Kaydet', body: 'Bitince kaydet düğmesine basın.' },
  },
} as const;
