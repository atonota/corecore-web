/**
 * On-screen texts of the data transfer page (G-97 part 3, CW-P4).
 * The text lives in the shared catalogue under the `dataTransfer.` prefix.
 * Record type and field names are not in the catalogue. The server provides them.
 */
import { useMemo } from 'react';

import type { AppLanguage } from '@/app/locale/language';
import { translate, type MessageKey } from '@/app/locale/messages';

import { useModule } from '../context';

/** The page texts in a language. */
export function dataTransferCopy(language: AppLanguage) {
  const m = (key: MessageKey, values?: Record<string, string | number>) =>
    translate(language, key, values);
  return {
    title: m('dataTransfer.title'),
    intro: m('dataTransfer.intro'),
    importTitle: m('dataTransfer.importTitle'),
    importDoctype: m('dataTransfer.importDoctype'),
    exportDoctype: m('dataTransfer.exportDoctype'),
    doctypePlaceholder: m('dataTransfer.doctypePlaceholder'),
    noDoctypes: m('dataTransfer.noDoctypes'),
    template: m('dataTransfer.template'),
    templateNote: m('dataTransfer.templateNote'),
    file: m('dataTransfer.file'),
    fileNote: m('dataTransfer.fileNote'),
    upload: m('dataTransfer.upload'),
    uploading: m('dataTransfer.uploading'),
    mapping: m('dataTransfer.mapping'),
    mappingNote: m('dataTransfer.mappingNote'),
    skip: m('dataTransfer.skip'),
    start: m('dataTransfer.start'),
    starting: m('dataTransfer.starting'),
    started: m('dataTransfer.started'),
    result: m('dataTransfer.result'),
    reading: m('dataTransfer.reading'),
    statusPending: m('dataTransfer.statusPending'),
    statusSuccess: m('dataTransfer.statusSuccess'),
    statusPartial: m('dataTransfer.statusPartial'),
    statusError: m('dataTransfer.statusError'),
    statusTimedOut: m('dataTransfer.statusTimedOut'),
    errorReport: m('dataTransfer.errorReport'),
    noMessage: m('dataTransfer.noMessage'),
    exportTitle: m('dataTransfer.exportTitle'),
    exportNote: m('dataTransfer.exportNote'),
    separator: m('dataTransfer.separator'),
    comma: m('dataTransfer.comma'),
    semicolon: m('dataTransfer.semicolon'),
    bom: m('dataTransfer.bom'),
    exportButton: m('dataTransfer.exportButton'),
    exporting: m('dataTransfer.exporting'),
    personalTitle: m('dataTransfer.personalTitle'),
    personalNote: m('dataTransfer.personalNote'),
    personalButton: m('dataTransfer.personalButton'),
    personalSending: m('dataTransfer.personalSending'),
    personalDone: m('dataTransfer.personalDone'),
    rowCount: (rows: number) => m('dataTransfer.rowCount', { rows }),
    columnField: (header: string) => m('dataTransfer.columnField', { header }),
    failedRow: (rows: number[], message: string) =>
      rows.length > 0
        ? m('dataTransfer.failedRow', { rows: rows.join(', '), message })
        : m('dataTransfer.failedRowUnknown', { message }),
    exported: (rows: number) => m('dataTransfer.exported', { rows }),
    exportTruncated: (rows: number) => m('dataTransfer.exportTruncated', { rows }),
  };
}

export type DataTransferCopy = ReturnType<typeof dataTransferCopy>;

export function useDataTransferCopy(): DataTransferCopy {
  const language = useModule()?.locale ?? 'tr';
  return useMemo(() => dataTransferCopy(language), [language]);
}
