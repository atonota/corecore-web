/**
 * Downloads the text as a file. The file is built in the browser; no second request goes to the server.
 * A UTF-8 mark (BOM) helps spreadsheet programs recognize UTF-8 by default.
 */
export function saveTextFile(name: string, content: string, bom = true) {
  const blob = new Blob(bom ? ['\uFEFF', content] : [content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Release the object URL once the browser starts the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const UNSAFE = new Set('\\/:*?"<>|');

/** No path separator or control character stays in the file name. */
export const fileName = (doctype: string, suffix = '') =>
  `${Array.from(doctype, (char) => (UNSAFE.has(char) || char.charCodeAt(0) < 32 ? '-' : char)).join('')}${suffix}.csv`;
