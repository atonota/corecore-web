/**
 * Content of the sample flow in the assistant panel (AJA-4330). It is a made-up conversation, not
 * interface text, so it stays with the panel and out of the catalogue that loads on first open.
 * Step, mode and button names come from the catalogue.
 */
export const sampleMessages = {
  en: {
    badge: 'Sample',
    note: 'Sample flow. The events did not come from the server.',
    stepsLabel: 'Steps of the sample flow',
    intentText: 'Set the end date of the leave request for Sample Person 3 to 11 December 2026.',
    planNote: 'Tool events are added in order. The ones below are sample events.',
    events: [
      { tool: 'leave_request.read', text: 'LVE-0041 was read. Sample event.' },
      { tool: 'leave_balance.compute', text: '11 days of leave remain. Sample event.' },
      { tool: 'proposal.open', text: 'A change proposal was opened. Sample event.' },
    ],
    previewLabel: 'Change proposal',
    previewTitle: 'The end date of request LVE-0041 moves one day earlier.',
    facts: [
      { term: 'Risk level', value: 'R1 Low' },
      { term: 'Target record', value: 'Leave request LVE-0041, Sample Person 3' },
      {
        term: 'Can it be undone?',
        value: 'It is not undone automatically. The “Propose undo” button opens a new proposal.',
      },
    ],
    diffCaption: 'Before and after',
    diffScroll: 'Before and after table',
    diffHead: { field: 'Field', before: 'Before', after: 'After' },
    diffRows: [
      { field: 'End date', before: '12 December 2026', after: '11 December 2026' },
      { field: 'Number of days', before: '5', after: '4' },
    ],
    source:
      'Source: Leave request LVE-0041 and the leave balance of Sample Person 3. The records are samples.',
    approvalText: 'Only you give the approval. The approval buttons are off in this sample.',
    applyText: 'After the approval, the server does the work once. No work is done in this sample.',
    undoText: 'The server has no undo. So there is no “Undo” button.',
    undoButton: 'Propose undo',
  },
  tr: {
    badge: 'Örnek',
    note: 'Örnek akış. Olaylar sunucudan gelmedi.',
    stepsLabel: 'Örnek akışın adımları',
    intentText: 'Örnek Kişi 3 için açılan izin talebinin bitiş tarihini 11 Aralık 2026 yap.',
    planNote: 'Araç olayları sırayla eklenir. Aşağıdakiler örnek olaydır.',
    events: [
      { tool: 'izin_talebi.oku', text: 'İZN-0041 okundu. Örnek olay.' },
      { tool: 'izin_bakiyesi.hesapla', text: 'Kalan izin 11 gün. Örnek olay.' },
      { tool: 'oneri.ac', text: 'Değişiklik önerisi açıldı. Örnek olay.' },
    ],
    previewLabel: 'Değişiklik önerisi',
    previewTitle: 'İZN-0041 talebinin bitiş tarihi bir gün öne alınır.',
    facts: [
      { term: 'Risk düzeyi', value: 'R1 Düşük' },
      { term: 'Hedef kayıt', value: 'İzin talebi İZN-0041, Örnek Kişi 3' },
      {
        term: 'Geri alınabilir mi?',
        value: 'Kendiliğinden geri alınmaz. "Geri almayı öner" düğmesi yeni bir öneri açar.',
      },
    ],
    diffCaption: 'Önce ve sonra',
    diffScroll: 'Önce ve sonra tablosu',
    diffHead: { field: 'Alan', before: 'Önce', after: 'Sonra' },
    diffRows: [
      { field: 'Bitiş tarihi', before: '12 Aralık 2026', after: '11 Aralık 2026' },
      { field: 'Gün sayısı', before: '5', after: '4' },
    ],
    source: 'Kaynak: İzin talebi İZN-0041 ve Örnek Kişi 3 izin bakiyesi. Kayıtlar örnektir.',
    approvalText: 'Onayı yalnız siz verirsiniz. Bu örnekte onay düğmeleri kapalıdır.',
    applyText: 'Onaydan sonra sunucu işi bir kez yapar. Bu örnekte iş yapılmaz.',
    undoText: 'Sunucuda geri alma yok. Bu yüzden "Geri al" düğmesi yok.',
    undoButton: 'Geri almayı öner',
  },
} as const;
