// @vitest-environment node
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * GV-2 gate. Code that renders HTML lives only in the `src/components/safe-html/` folder.
 * The rule is in `eslint.config.js`. `npm run lint` runs this rule in CI.
 */
const eslint = new ESLint();

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.map((message) => message.ruleId ?? 'parse-error');
}

const DANGEROUS = 'export const X = () => <div dangerouslySetInnerHTML={{ __html: "x" }} />;\n';
const SRCDOC = 'export const F = (h: string) => <iframe title="x" srcDoc={h} />;\n';
const INNER = 'export function f(el: HTMLElement): void {\n  el.innerHTML = "x";\n}\n';

const DOM_FILE = 'src/modules/ornek/dom.ts';

function inFunction(statement: string): string {
  return `export function f(el: HTMLElement, range: Range): unknown {\n  return [el, range, ${statement}];\n}\n`;
}

describe('HTML basma kapısı (GV-2)', () => {
  it('dangerouslySetInnerHTML başka dosyada geçerse kırmızı olur', async () => {
    expect(await ruleIds(DANGEROUS, 'src/modules/ornek/Page.tsx')).toContain(
      'no-restricted-syntax',
    );
  });

  it('innerHTML ataması başka dosyada geçerse kırmızı olur', async () => {
    expect(await ruleIds(INNER, 'src/modules/ornek/dom.ts')).toContain('no-restricted-syntax');
  });

  it('iframe srcDoc özniteliği başka dosyada geçerse kırmızı olur', async () => {
    expect(await ruleIds(SRCDOC, 'src/modules/ornek/Frame.tsx')).toContain('no-restricted-syntax');
  });

  it('SafeHtml klasöründe izin verir', async () => {
    expect(await ruleIds(DANGEROUS, 'src/components/safe-html/SafeHtml.tsx')).toEqual([]);
  });

  it.each(['innerHTML', 'outerHTML', 'srcdoc'])(
    'köşeli parantezli %s ataması kırmızı olur',
    async (name) => {
      expect(await ruleIds(inFunction(`(el["${name}"] = "x")`), DOM_FILE)).toContain(
        'no-restricted-syntax',
      );
      expect(await ruleIds(inFunction(`(el[\`${name}\`] = "x")`), DOM_FILE)).toContain(
        'no-restricted-syntax',
      );
    },
  );

  it.each(['el.setAttribute("srcdoc", "x")', 'el["setAttribute"]("SrcDoc", "x")'])(
    'srcdoc yazan setAttribute çağrısı kırmızı olur: %s',
    async (call) => {
      expect(await ruleIds(inFunction(call), DOM_FILE)).toContain('no-restricted-syntax');
    },
  );

  it('başka öznitelik yazan setAttribute çağrısına izin verir', async () => {
    expect(await ruleIds(inFunction('el.setAttribute("title", "x")'), DOM_FILE)).toEqual([]);
  });

  it.each([
    'document.write("x")',
    'document.writeln("x")',
    'window.document.write("x")',
    'document["write"]("x")',
  ])('belgeye HTML yazan çağrı kırmızı olur: %s', async (call) => {
    expect(await ruleIds(inFunction(call), DOM_FILE)).toContain('no-restricted-syntax');
  });

  it('createContextualFragment çağrısı kırmızı olur', async () => {
    expect(await ruleIds(inFunction('range.createContextualFragment("x")'), DOM_FILE)).toContain(
      'no-restricted-syntax',
    );
  });

  it.each(['el.setHTMLUnsafe("x")', 'Document.parseHTMLUnsafe("x")'])(
    'temizlemeden HTML yazan yeni çağrı kırmızı olur: %s',
    async (call) => {
      expect(await ruleIds(inFunction(call), DOM_FILE)).toContain('no-restricted-syntax');
    },
  );

  it('parseFromString çağrısı kırmızı olur', async () => {
    expect(
      await ruleIds(inFunction('new DOMParser().parseFromString("x", "text/html")'), DOM_FILE),
    ).toContain('no-restricted-syntax');
  });
});
