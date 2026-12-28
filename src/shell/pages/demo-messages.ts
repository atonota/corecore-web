/** Texts of the shell's demo pages. They exist only in the e2e build, so they stay out of the catalogue. */
export const demoMessages = {
  en: {
    home: 'Home page',
    /** Language choice demo page (AJA-1772). */
    languageTitle: 'Language demo',
    intro: 'Fill in the form. Then change the language in the menu. What you wrote stays.',
    form: 'Request',
    subject: 'Subject',
    draft: 'Draft',
    filter: 'Filter',
    /** Shell demo page. */
    shellTitle: 'Shell demo',
    linkBefore: 'If you have a question, the',
    link: 'help page',
    linkAfter: 'shows you the way.',
  },
  tr: {
    home: 'Ana sayfa',
    languageTitle: 'Dil denemesi',
    intro: 'Formu doldurun. Sonra menüden dili değiştirin. Yazdıklarınız kalır.',
    form: 'Talep',
    subject: 'Konu',
    draft: 'Taslak',
    filter: 'Süzgeç',
    shellTitle: 'Kabuk denemesi',
    linkBefore: 'Sorunuz varsa',
    link: 'yardım sayfası',
    linkAfter: 'size yol gösterir.',
  },
} as const;
