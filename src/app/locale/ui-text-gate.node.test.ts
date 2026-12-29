// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  checkEmbeddedText,
  findEmbeddedText,
  readAllowList,
  readOutOfScope,
  scanEmbeddedText,
} from '../../../scripts/ui-text-gate.mjs';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const GATE = join(ROOT, 'scripts', 'ui-text-gate.mjs');

/**
 * Upper limit of the allow list. When the gate was set up, 34 files had embedded text.
 * Five genui files moved to the catalogue and the limit became 29.
 * AI Studio files moved to their own text table and the list got shorter.
 * The gate then started scanning three new places and found text on three demo pages (AJA-4033).
 * So the list became 27 files. Nine more genui files left the list (AJA-5871) and two demo pages
 * moved to the catalogue (AJA-4105), leaving 16 files. Later work left three files: two demo pages
 * and the shell demo page. They moved to the catalogue (CW-P2), so the list is empty.
 * The limit matches the current file count and only goes down.
 */
const ALLOW_LIST_MAX = 0;

/**
 * The gate loads the TypeScript parser in a child process.
 * On a busy machine this can exceed 5 seconds.
 */
const SPAWN_TIMEOUT = 30_000;

const temps: string[] = [];
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function project(
  files: Record<string, string>,
  allow: string[] = [],
  unseen: { dosya: string; sahip?: string; neden?: string }[] = [],
): string {
  const dir = mkdtempSync(join(tmpdir(), 'ui-text-gate-'));
  temps.push(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  writeFileSync(
    join(dir, 'scripts', 'ui-text-gate.allow.json'),
    JSON.stringify({
      izinler: allow.map((dosya) => ({ dosya, sahip: 'test', neden: 'test kaydı' })),
      kapsamDisi: unseen,
    }),
  );
  return dir;
}

function runGate(dir: string, gate = GATE): { code: number; output: string } {
  try {
    const output = execFileSync(process.execPath, [gate, dir], { encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, output };
  } catch (error) {
    const e = error as { status: number; stdout: string; stderr: string };
    return { code: e.status, output: e.stdout + e.stderr };
  }
}

describe('gömülü metin kapısı', () => {
  it('JSX metnini, metin özniteliğini ve ifade içindeki metni yakalar', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        '  return (',
        '    <section aria-label="Göstergeler">',
        '      <p>Kayıt bulunamadı.</p>',
        "      <b>{'Kaynak'}</b>",
        '    </section>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual([
      'Göstergeler',
      'Kayıt bulunamadı.',
      'Kaynak',
    ]);
  });

  it('JSX ifadesindeki koşullu metni ve değişkenli metnin sabit parçasını yakalar', () => {
    const hits = findEmbeddedText(
      [
        'export function A({ x, n }: { x: boolean; n: number }) {',
        '  return (',
        '    <div>',
        "      {x ? 'Aç' : 'Kapat'}",
        "      {x && 'Açık'}",
        "      {x || 'Boş'}",
        "      {(x as unknown as string) ?? 'Yok'}",
        '      {`Toplam ${n}`}',
        "      {x ? <b>Kalın</b> : 'Düz'}",
        '    </div>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual([
      'Aç',
      'Kapat',
      'Açık',
      'Boş',
      'Yok',
      'Toplam',
      'Kalın',
      'Düz',
    ]);
  });

  it('metin özniteliğindeki koşullu ve değişkenli metni yakalar', () => {
    const hits = findEmbeddedText(
      [
        'export function A({ x, n }: { x: boolean; n: number }) {',
        '  return (',
        "    <button aria-label={x ? 'Aç' : 'Kapat'} title={`Toplam ${n} kayıt`} placeholder={x && 'Ara'}>",
        '      {n}',
        '    </button>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual([
      'Aç',
      'Kapat',
      'Toplam kayıt',
      'Ara',
    ]);
  });

  it('öznitelik içindeki JSX metnini yakalar', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        '  return <Card extra={<span>Ek bilgi</span>} render={() => <p>Satır</p>} />;',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual(['Ek bilgi', 'Satır']);
  });

  it('QA örneğindeki dört metni bulur', () => {
    const hits = findEmbeddedText(
      "export function A({ x }: { x: boolean }) { return <div aria-label=\"Deneme\"><p>Kayıt yok</p>{x ? 'Aç' : 'Kapat'}{`Toplam ${1}`}</div>; }",
      'src/qa/QaDeneme.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual([
      'Deneme',
      'Kayıt yok',
      'Aç',
      'Kapat',
      'Toplam',
    ]);
  });

  it('koşulun karşılaştırmasını, çağrıyı ve sınıf adını metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        "import { useMessage } from '@/app/locale';",
        'export function A({ kind }: { kind: string }) {',
        '  const m = useMessage();',
        '  return (',
        "    <p className={kind === 'wide' ? 'box wide' : 'box'} aria-label={kind === 'a' ? m('x.a') : m('x.b')}>",
        "      {kind === 'empty' ? m('x.empty') : m('x.full')}",
        "      {kind && m('x.kind', { kind: 'Ad' })}",
        '      {`${kind}`}',
        '    </p>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits).toEqual([]);
  });

  it(
    'koşullu metin eklenen yeni bileşende kapı başarısız olur',
    () => {
      const dir = project({
        'src/new/Toggle.tsx':
          "export const T = ({ x }: { x: boolean }) => <button>{x ? 'Aç' : 'Kapat'}</button>;\n",
      });
      const result = runGate(dir);
      expect(result.code).not.toBe(0);
      expect(result.output).toContain('src/new/Toggle.tsx');
      expect(result.output).toContain('"Aç"');
    },
    SPAWN_TIMEOUT,
  );

  it('katalogdan gelen metni, sınıf adını ve işaret karakterini yakalamaz', () => {
    const hits = findEmbeddedText(
      [
        "import { useMessage } from '@/app/locale';",
        'export function A() {',
        '  const m = useMessage();',
        '  return (',
        '    <p className="box" aria-label={m(\'genui.kpis.label\')} data-genui="kpis">',
        "      {m('genui.source.title')} · {count}",
        '    </p>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits).toEqual([]);
  });

  it(
    'yeni bir bileşene gömülü metin eklenince kapı başarısız olur',
    () => {
      const dir = project({ 'src/new/Widget.tsx': 'export const W = () => <p>Yeni metin</p>;\n' });
      const result = runGate(dir);
      expect(result.code).not.toBe(0);
      expect(result.output).toContain('src/new/Widget.tsx');
    },
    SPAWN_TIMEOUT,
  );

  it(
    'izin listesindeki eski dosya kapıyı düşürmez',
    () => {
      const dir = project({ 'src/old/Old.tsx': 'export const O = () => <p>Eski metin</p>;\n' }, [
        'src/old/Old.tsx',
      ]);
      expect(runGate(dir).code).toBe(0);
    },
    SPAWN_TIMEOUT,
  );

  it(
    'metni kalmayan dosya izin listesinde kalırsa kapı başarısız olur',
    () => {
      const dir = project({ 'src/old/Clean.tsx': 'export const C = () => <p>{1}</p>;\n' }, [
        'src/old/Clean.tsx',
      ]);
      const result = runGate(dir);
      expect(result.code).not.toBe(0);
      expect(result.output).toContain('src/old/Clean.tsx');
    },
    SPAWN_TIMEOUT,
  );

  it(
    'kapının görmediği metni taşıyan dosya kapsam dışı listesinde durabilir',
    () => {
      const dir = project(
        { 'src/old/content.tsx': "export const ITEMS = [{ body: 'Rapor' }];\n" },
        [],
        [{ dosya: 'src/old/content.tsx', sahip: 'test', neden: 'Metinler ayrı işte taşınacak.' }],
      );
      expect(runGate(dir).code).toBe(0);
    },
    SPAWN_TIMEOUT,
  );

  it('kapsam dışı kaydı taranabilen yeni metni geçirmez', () => {
    const file = 'src/ai/studio/content.tsx';
    const dir = project(
      {
        [file]:
          // `body` is not a text field name, so the gate skips it and reports the JSX text.
          "export const ITEMS = [{ body: 'Rapor' }];\nexport const panel = <p>Yeni metin</p>;",
      },
      [],
      [{ dosya: file, sahip: 'test', neden: 'Metinler ayrı işte taşınacak.' }],
    );
    expect(checkEmbeddedText(dir)).toEqual({
      violations: [{ file, line: 2, text: 'Yeni metin' }],
      stale: [],
    });
  });

  it('kapsam dışı kaydı dosya düzeyindeki nesnenin `label` metnini geçirmez', () => {
    const file = 'src/ai/studio/content.tsx';
    const dir = project(
      { [file]: "export const ITEMS = [{ label: 'Rapor', body: 'Ayrıntı' }];\n" },
      [],
      [{ dosya: file, sahip: 'test', neden: 'Metinler ayrı işte taşınacak.' }],
    );
    expect(checkEmbeddedText(dir)).toEqual({
      violations: [{ file, line: 1, text: 'Rapor' }],
      stale: [],
    });
  });

  it.each([
    'const bait = "// ui-text-gate: allow sahip=test neden=Bu ifade yorum içinde değil"; <p>Yeni metin</p>;',
    'const bait = `/* ui-text-gate: allow sahip=test neden=Bu ifade yorum içinde değil */`; <p>Yeni metin</p>;',
    '<><span>// ui-text-gate: allow sahip=test neden=Bu ifade yorum içinde değil</span><p>Yeni metin</p></>;',
  ])('metin içindeki izin ifadesi gömülü metni geçirmez (%s)', (source) => {
    const hits = findEmbeddedText(source, 'src/x/A.tsx');
    expect(hits).toContainEqual({ file: 'src/x/A.tsx', line: 1, text: 'Yeni metin' });
    expect(hits.every((hit) => !('kind' in hit && hit.kind === 'comment'))).toBe(true);
  });

  it(
    'kapsam dışı kaydı var olan dosyayı, sahibi ve nedeni ister',
    () => {
      const file = { 'src/old/content.tsx': "export const ITEMS = [{ label: 'Rapor' }];\n" };
      const missing = runGate(
        project(
          file,
          [],
          [{ dosya: 'src/old/Gone.tsx', sahip: 'test', neden: 'Metinler ayrı işte.' }],
        ),
      );
      expect(missing.code).not.toBe(0);
      expect(missing.output).toContain('src/old/Gone.tsx');
      const noReason = runGate(
        project(file, [], [{ dosya: 'src/old/content.tsx', sahip: 'test' }]),
      );
      expect(noReason.code).not.toBe(0);
      expect(noReason.output).toContain('src/old/content.tsx');
      const noOwner = runGate(
        project(
          file,
          [],
          [{ dosya: 'src/old/content.tsx', neden: 'Metinler ayrı işte taşınacak.' }],
        ),
      );
      expect(noOwner.code).not.toBe(0);
    },
    SPAWN_TIMEOUT,
  );

  it('test, önizleme ve örnek veri dosyalarını taramaz', () => {
    const dir = project({
      'src/a/A.test.tsx': 'export const T = () => <p>Test metni</p>;\n',
      'src/a/preview/index.html': '<!doctype html>\n',
      'src/a/preview/P.tsx': 'export const P = () => <p>Önizleme</p>;\n',
      'src/a/harness/index.html': '<!doctype html>\n',
      'src/a/harness/H.tsx': 'export const H = () => <p>Deneme</p>;\n',
      'src/mocks/M.tsx': 'export const M = () => <p>Örnek</p>;\n',
    });
    expect(scanEmbeddedText(dir)).toEqual([]);
  });

  it('deneme sayfası olmayan `preview` ve `harness` klasörünü tarar', () => {
    const dir = project({
      'src/modules/invoice/preview/InvoicePreview.tsx':
        'export const P = () => <p>Fatura önizlemesi</p>;\n',
      'src/modules/test/harness/Harness.tsx': 'export const H = () => <p>Deneme düzeneği</p>;\n',
    });
    expect(scanEmbeddedText(dir).map((h: { file: string }) => h.file)).toEqual([
      'src/modules/invoice/preview/InvoicePreview.tsx',
      'src/modules/test/harness/Harness.tsx',
    ]);
  });

  it(
    'sembolik bağlı yoldan çalışınca da gömülü metni yakalar',
    () => {
      const dir = project({ 'src/new/Widget.tsx': 'export const W = () => <p>Yeni metin</p>;\n' });
      const linkParent = mkdtempSync(join(tmpdir(), 'ui-text-gate-link-'));
      temps.push(linkParent);
      const link = join(linkParent, 'depo');
      symlinkSync(ROOT, link, 'dir');
      const result = runGate(dir, join(link, 'scripts', 'ui-text-gate.mjs'));
      expect(result.code).not.toBe(0);
      expect(result.output).toContain('src/new/Widget.tsx');
    },
    SPAWN_TIMEOUT,
  );

  it('`+` ile birleştirilen metni, dizi içindeki metni ve şablondaki koşullu metni yakalar', () => {
    const hits = findEmbeddedText(
      [
        'export function A({ x, n }: { x: boolean; n: number }) {',
        '  return (',
        "    <div title={'Kayıt: ' + n}>",
        "      <b>{'Toplam: ' + n}</b>",
        "      <i>{n + ' satır ' + (x ? 'seçili' : 'boş')}</i>",
        "      {['Liste', x && 'Ek']}",
        "      {`${n} ${x ? 'açık' : 'kapalı'}`}",
        '    </div>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual([
      'Kayıt:',
      'Toplam:',
      'satır',
      'seçili',
      'boş',
      'Liste',
      'Ek',
      'açık',
      'kapalı',
    ]);
  });

  it('sayı toplamını ve katalog çağrısının birleşimini metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        'export function A({ n }: { n: number }) {',
        "  return <p className={'box ' + n}>{n + 1}{m('x.a') + ' · ' + n}{[n, m('x.b')]}</p>;",
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits).toEqual([]);
  });

  it('yalnız HTML varlığı içeren metni metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        '  return (',
        '    <p title="&nbsp;">',
        '      <span>&nbsp;&middot;&#160;&#xA0;</span>',
        '      <b>&nbsp;Kayıt&nbsp;</b>',
        '    </p>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual(['&nbsp;Kayıt&nbsp;']);
  });

  it('`children` özniteliğindeki ve öznitelik içindeki nesnenin metnini yakalar', () => {
    const hits = findEmbeddedText(
      [
        'export function A({ x }: { x: boolean }) {',
        '  return (',
        '    <Form>',
        '      <Button children="Metin" />',
        "      <Select options={[{ value: 'a', label: 'Seçenek' }, { value: 'b', label: x ? 'Bir' : 'İki' }]} />",
        "      <Menu items={[{ key: 'k', title: 'Başlık', children: [{ key: 'c', label: 'Alt öğe' }] }]} />",
        "      <Item rules={[{ required: true, message: 'Bu alan zorunlu' }]} />",
        "      <Steps items={x ? [{ description: 'Açıklama' }] : []} />",
        '    </Form>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual([
      'Metin',
      'Seçenek',
      'Bir',
      'İki',
      'Başlık',
      'Alt öğe',
      'Bu alan zorunlu',
      'Açıklama',
    ]);
  });

  it('öznitelik içindeki nesnede katalog metnini ve metin taşımayan alanı yakalamaz', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        "  return <Select style={{ color: 'red' }} options={[{ value: 'deger', key: 'anahtar', label: m('x.a') }]} />;",
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits).toEqual([]);
  });

  it('satır içi izin yorumu yanındaki satırı ya da tek başınaysa sonraki satırı geçirir', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        '  return (',
        '    <head>',
        '      {/* ui-text-gate: allow sahip=AJA-2894 neden=Görünüm ayarı ekran metni değildir */}',
        '      <meta name="viewport" content="width=device-width" />',
        '      <meta content="width=device-width" /> {/* ui-text-gate: allow sahip=AJA-2894 neden=Görünüm ayarı ekran metni değildir */}',
        '      <meta content="initial-scale=one" />',
        '    </head>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [7, 'initial-scale=one'],
    ]);
  });

  it.each([' ', '\n   '])('izin yorumu bittiği satırdaki kodu geçirir (%j)', (gap) => {
    const hits = findEmbeddedText(
      [
        `/* ui-text-gate: allow sahip=test neden=Bu örnek test verisidir${gap}*/ const a = <p>Örnek</p>;`,
        'const b = <p>Kaydet</p>;',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits).toEqual([
      { file: 'src/x/A.tsx', line: gap.includes('\n') ? 3 : 2, text: 'Kaydet' },
    ]);
  });

  it.each(['// Açıklama', '/* Açıklama */'])(
    'izin yorumundan sonraki açıklamayı kod saymaz (%s)',
    (comment) => {
      const hits = findEmbeddedText(
        [
          `/* ui-text-gate: allow sahip=test neden=Bu bir test verisidir */ ${comment}`,
          'const panel = <p>Kaydet</p>;',
        ].join('\n'),
        'src/x/A.tsx',
      );
      expect(hits).toEqual([]);
    },
  );

  it('sahibi ya da nedeni eksik izin yorumu metni geçirmez ve hata sayılır', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        '  return (',
        '    <head>',
        '      {/* ui-text-gate: allow */}',
        '      <meta content="width=device-width" />',
        '      {/* ui-text-gate: allow sahip=AJA-2894 neden=kısa */}',
        '      <meta content="initial-scale=one" />',
        '    </head>',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; kind?: string }) => [h.line, h.kind ?? 'text'])).toEqual([
      [4, 'comment'],
      [5, 'text'],
      [6, 'comment'],
      [7, 'text'],
    ]);
  });

  it('metin geçirmeyen izin yorumu hata sayılır', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        '  // ui-text-gate: allow sahip=AJA-2894 neden=Burada gömülü metin kalmadı',
        '  return <p>{1}</p>;',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; kind?: string }) => [h.line, h.kind])).toEqual([
      [2, 'comment'],
    ]);
  });

  it(
    'izin listesindeki dosyada da bozuk izin yorumu kapıyı düşürür',
    () => {
      const dir = project(
        {
          'src/old/Old.tsx':
            'export const O = () => (\n  // ui-text-gate: allow\n  <p>Eski metin</p>\n);\n',
        },
        ['src/old/Old.tsx'],
      );
      const result = runGate(dir);
      expect(result.code).not.toBe(0);
      expect(result.output).toContain('src/old/Old.tsx:2');
    },
    SPAWN_TIMEOUT,
  );

  it('ortak pencerenin `confirmLabel` ve `cancelLabel` metnini yakalar (IC-10)', () => {
    const hits = findEmbeddedText(
      [
        'export function A() {',
        '  return (',
        '    <ActionDialog',
        '      confirmLabel="Kaydı sil"',
        "      cancelLabel={busy ? 'Bekle' : 'Vazgeç'}",
        "      emptyText={m('empty')}",
        '    />',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual(['Kaydı sil', 'Bekle', 'Vazgeç']);
  });

  it('`Label`, `Title` ya da `Text` ekiyle biten JSX özniteliğindeki metni yakalar', () => {
    const hits = findEmbeddedText(
      [
        'export const A = () => (',
        '  <Panel emptyLabel="Kayıt yok" dialogTitle="Ayarlar" labelClassName="dar" />',
        ');',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual(['Kayıt yok', 'Ayarlar']);
  });

  it('bileşen parametresinin varsayılan metnini yakalar', () => {
    const hits = findEmbeddedText(
      [
        "export function A({ label = 'Ara', size = 'md', title: heading = `Başlık`, emptyLabel = 'Kayıt yok' }: P) {",
        "  const { helpText = size ? 'Yardım' : 'Bilgi', mode = 'dark' } = usePanel();",
        '  return <p className={size} data-mode={mode}>{label}{heading}{emptyLabel}{helpText}</p>;',
        '}',
        "export const B = ({ placeholder = 'Yazın', style = 'classic' }: P) => <input placeholder={placeholder} data-style={style} />;",
        "export function C(title = 'Pencere', kind = 'page') { return <p data-kind={kind}>{title}</p>; }",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Ara'],
      [1, 'Başlık'],
      [1, 'Kayıt yok'],
      [2, 'Yardım'],
      [2, 'Bilgi'],
      [5, 'Yazın'],
      [6, 'Pencere'],
    ]);
  });

  it('dosya düzeyindeki nesnede `label` ve `title` metnini yakalar', () => {
    const hits = findEmbeddedText(
      [
        "const OPTIONS = [{ value: 'a', label: 'Ad' }, { key: 'k', title: 'Başlık', kind: 'page' }];",
        "export const EMPTY = { title: 'Kayıt yok', description: m('x.a'), status: 'empty' };",
        'export function A() {',
        "  const saved = { message: 'Kaydedildi', type: 'success' };",
        '  return <Select options={OPTIONS} data-type={saved.type} />;',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Ad'],
      [1, 'Başlık'],
      [2, 'Kayıt yok'],
      [4, 'Kaydedildi'],
    ]);
  });

  it('geri çağrının döndürdüğü metni yakalar', () => {
    const hits = findEmbeddedText(
      [
        "const COLUMNS = [{ dataIndex: 'ad', render: () => 'Satır' }];",
        'export function A({ x }: { x: boolean }) {',
        '  return (',
        '    <Table',
        "      render={() => 'Metin'}",
        "      format={(n: number) => { if (n) return `Toplam ${n}`; return x ? 'Var' : 'Yok'; }}",
        "      footer={function () { return 'Alt bilgi'; }}",
        "      columns={[{ title: m('x.a'), render: () => 'Hücre' }]}",
        '    />',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Satır'],
      [5, 'Metin'],
      [6, 'Toplam'],
      [6, 'Var'],
      [6, 'Yok'],
      [7, 'Alt bilgi'],
      [8, 'Hücre'],
    ]);
  });

  it('olay işleyicinin, sınıf ve anahtar geri çağrısının sonucunu metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        'export function A({ x }: { x: boolean }) {',
        '  return (',
        '    <Table',
        "      onAction={() => 'busy'}",
        "      rowClassName={() => (x ? 'satir secili' : 'satir')}",
        "      rowKey={() => 'anahtar'}",
        "      render={(n: number) => m('x.a', { n })}",
        "      format={() => { const inner = () => 'iç değer'; return inner; }}",
        '    />',
        '  );',
        '}',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits).toEqual([]);
  });

  it('nesne yöntemi olarak yazılan render geri çağrısının metnini yakalar', () => {
    const hits = findEmbeddedText(
      [
        "const columns = [{ render() { return 'Hücre'; } }];",
        'export const T = () => (',
        "  <Table columns={[{ dataIndex: 'ad', title() { return 'Başlık'; } }]} />",
        ');',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Hücre'],
      [3, 'Başlık'],
    ]);
  });

  it('form verisi döndüren geri çağrının sonucunu metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        'export const F = () => (',
        '  <Form.Item',
        "    getValueFromEvent={(e) => (e.target.checked ? 'enabled' : 'disabled')}",
        "    getValueProps={(v) => ({ checked: v === 'enabled' })}",
        "    normalize={(v: string) => (v ? 'evet' : 'hayir')}",
        "    render={() => 'Görünen'}",
        '  />',
        ');',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [6, 'Görünen'],
    ]);
  });

  it('form verisi geri çağrısının döndürdüğü iç içe nesneyi metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        'export const F = () => (',
        '  <Form.Item',
        "    getValueProps={() => ({ value: { label: 'internal' } })}",
        "    getValueFromEvent={(e) => ({ title: 'ham', description: e.target.value })}",
        "    normalize={function (v: string) { return { label: v, message: 'veri' }; }}",
        "    render={() => 'Görünen'}",
        '  />',
        ');',
        'const rule = {',
        "  getValueProps: () => ({ value: { label: 'nesne' } }),",
        "  normalize(v: string) { return { label: v || 'yontem' }; },",
        "  render: () => 'Hücre',",
        '};',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [6, 'Görünen'],
      [12, 'Hücre'],
    ]);
  });

  it('form verisi geri çağrısının gövdesindeki ekran metnini yine yakalar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => { notify({ title: 'Kaydedildi' }); return v; }} />;",
        'const rule = {',
        "  getValueProps(v: string) { notify({ message: 'Yöntem' }); return { value: v }; },",
        "  getValueFromEvent: (e: E) => { notify({ title: 'Alan' }); return e.target.value; },",
        '};',
        "const b = <Form.Item getValueProps={() => ({ value: { label: 'veri', onPick: () => notify({ title: 'İç' }) } })} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Kaydedildi'],
      [3, 'Yöntem'],
      [4, 'Alan'],
      [6, 'İç'],
    ]);
  });

  it('parantez içindeki geri çağrıyı da işlev olarak tanır', () => {
    const hits = findEmbeddedText(
      [
        'export const F = () => (',
        '  <Form.Item',
        "    getValueProps={(() => ({ value: { label: 'internal' } }))}",
        "    normalize={((v: string) => ({ label: v || 'veri' }))}",
        "    render={(() => 'Görünen')}",
        '  />',
        ');',
        "const rule = { getValueProps: (() => ({ value: { label: 'nesne' } })) };",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [5, 'Görünen'],
    ]);
  });

  it('dönüş ifadesindeki işlev çağrısının metnini yine yakalar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => (notify({ title: 'Kaydedildi' }), v)} />;",
        "const b = <Form.Item normalize={v => { return (notify({ title: 'Blok' }), v); }} />;",
        "const c = <Form.Item normalize={v => v ? v : notify({ title: 'Boş' })} />;",
        "const d = <Form.Item normalize={v => v || notify({ title: 'Yoksa' })} />;",
        "const e = <Form.Item getValueProps={v => ({ value: v, extra: warn({ message: 'Alan' }) })} />;",
        'const rule = {',
        "  normalize(v: string) { return (notify({ message: 'Yöntem' }), v); },",
        "  getValueFromEvent: (e: E) => (e.ok ? e.value : notify({ title: 'Nesne' })),",
        '};',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Kaydedildi'],
      [2, 'Blok'],
      [3, 'Boş'],
      [4, 'Yoksa'],
      [5, 'Alan'],
      [7, 'Yöntem'],
      [8, 'Nesne'],
    ]);
  });

  it('virgül ve koşul ifadesinde forma dönen değeri metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item getValueProps={v => (log(v), { value: { label: 'veri' } })} />;",
        "const b = <Form.Item normalize={v => (v ? { label: 'evet' } : { label: 'hayir' })} />;",
        "const c = <Form.Item normalize={v => v || { label: 'yedek' }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits).toEqual([]);
  });

  it('getValueProps dönüşünde yalnız value alanını veri sayar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item getValueProps={v => ({ value: v, placeholder: 'Ad girin' })} />;",
        "const b = <Form.Item getValueProps={v => ({ value: v, title: 'Başlık', 'aria-label': 'Ad' })} />;",
        "const p = { getValueProps: v => ({ value: v, placeholder: 'Soyad girin' }) };",
        "const c = <Form.Item getValueProps={v => ({ value: { label: 'veri' }, title: 'Görünür' })} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Ad girin'],
      [2, 'Başlık'],
      [3, 'Soyad girin'],
      [4, 'Görünür'],
    ]);
  });

  it('yerel sabitten dönen form verisini metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => { const result = { label: 'internal', value: v }; return result }} />;",
        "const b = <Form.Item getValueProps={v => { const props = { value: { label: 'veri' }, placeholder: 'Ad girin' }; return props; }} />;",
        "const c = <Form.Item normalize={v => { const shown = { title: 'Uyarı' }; notify(shown); return v; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [2, 'Ad girin'],
      [3, 'Uyarı'],
    ]);
  });

  it('dönen adı return satırının kapsamındaki tanıma bağlar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => { if (v) { const res = { title: 'Kaydedildi' }; notify(res); } const res = { value: v, label: 'dis' }; return res; }} />;",
        "const b = <Form.Item normalize={v => { const res = { title: 'Dış' }; notify(res); if (v) { const res = { label: 'internal' }; return res; } return v; }} />;",
        "const c = <Form.Item normalize={v => { const res = { label: 'internal' }; items.forEach(res => notify(res)); return res; }} />;",
        "const d = <Form.Item normalize={v => { for (const res of list) notify({ title: 'Döngü' }); const res = { label: 'internal' }; return res; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Kaydedildi'],
      [2, 'Dış'],
      [4, 'Döngü'],
    ]);
  });

  it('çağrıya ya da JSX içine verilen yerel değişkeni veri saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => { const res = { title: 'Kaydedildi' }; notify(res); return res; }} />;",
        "const b = <Form.Item normalize={v => { const res = { title: 'Sarılı' }; notify({ data: res }); return res; }} />;",
        "const c = <Form.Item normalize={v => { const res = { title: 'İçeride' }; const run = () => notify(res); run(); return res; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Kaydedildi'],
      [2, 'Sarılı'],
      [3, 'İçeride'],
    ]);
  });

  it('kısa yazılan value alanını ve iç içe yerel değişkeni veri sayar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item getValueProps={v => { const value = { label: 'internal' }; return { value }; }} />;",
        "const b = <Form.Item getValueProps={v => { const value = { label: 'internal' }; return { value, title: 'Görünür' }; }} />;",
        "const c = <Form.Item getValueProps={v => { const title = { label: 'Özellik' }; return { value: v, title }; }} />;",
        "const d = <Form.Item normalize={v => { const inner = { label: 'internal' }; return { inner, list: [inner], more: { ...inner } }; }} />;",
        "const e = <Form.Item normalize={v => { let res; if (v) res = { label: 'a' }; else res = { label: 'b' }; return res; }} />;",
        "const f = <Form.Item normalize={v => { const shown = { title: 'Uyarı' }; return { id: shown.id }; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [2, 'Görünür'],
      [3, 'Özellik'],
      [6, 'Uyarı'],
    ]);
  });

  it('takma adla çağrıya verilen yerel değişkeni veri saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => { const res = { title: 'Uyarı' }; const alias = res; notify(alias); return res; }} />;",
        "const b = <Form.Item normalize={v => { const res = { title: 'Sarmal' }; const box = { res }; notify(box); return res; }} />;",
        "const c = <Form.Item normalize={v => { const res = { title: 'Atama' }; let other; other = res; notify(other); return res; }} />;",
        "const d = <Form.Item normalize={v => { const res = { title: 'Açılan' }; const { title } = res; notify(title); return res; }} />;",
        "const e = <Form.Item normalize={v => { const res = { title: 'Kapanış' }; const get = () => res; notify(get()); return res; }} />;",
        "const f = <Form.Item normalize={v => { const first = { label: 'internal' }; const second = first; return second; }} />;",
        "const g = <Form.Item normalize={v => { const res = { label: 'internal' }; if (res.label) return res; return v; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Uyarı'],
      [2, 'Sarmal'],
      [3, 'Atama'],
      [4, 'Açılan'],
      [5, 'Kapanış'],
    ]);
  });

  it('getValueProps dönüşünde yayılan nesnenin value alanını veri sayar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item getValueProps={v => { const props = { value: { label: 'internal' } }; return { ...props }; }} />;",
        "const b = <Form.Item getValueProps={v => { const props = { value: { label: 'internal' }, placeholder: 'Ad girin' }; return { ...props, title: 'Başlık' }; }} />;",
        "const c = <Form.Item getValueProps={v => ({ ...{ value: { label: 'internal' } } })} />;",
        "const d = <Form.Item getValueProps={v => { const base = { value: { label: 'internal' } }; const props = { ...base, placeholder: 'Soyad girin' }; return props; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [2, 'Ad girin'],
      [2, 'Başlık'],
      [4, 'Soyad girin'],
    ]);
  });

  it('getValueProps içinde hem value hem özellik olan değişkeni veri saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item getValueProps={() => { const props = { title: 'Açıklama' }; return { value: props, ...props }; }} />;",
        "const b = <Form.Item getValueProps={() => { const props = { value: { label: 'internal' }, title: 'Başlık' }; return { value: props, ...props }; }} />;",
        "const c = <Form.Item getValueProps={() => { const info = { title: 'Bilgi' }; return { value: info, tooltip: info }; }} />;",
        "const d = <Form.Item getValueProps={() => { const data = { title: 'Ek' }; const props = { value: data, extra: data }; return { ...props }; }} />;",
        "const e = <Form.Item getValueProps={() => { const data = { label: 'internal' }; const props = { value: { data } }; return props; }} />;",
        "const f = <Form.Item getValueProps={() => { const data = { title: 'Parça' }; return { value: data, title: data.title }; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Açıklama'],
      [2, 'Başlık'],
      [3, 'Bilgi'],
      [4, 'Ek'],
      [6, 'Parça'],
    ]);
  });

  it('getValueProps dönüşü çözülemiyorsa içindeki metni yine yakalar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item getValueProps={v => ({ tr: { title: 'Başlık' } }[v])} />;",
        "const b = <Form.Item getValueProps={v => [{ placeholder: 'Ad girin' }][0]} />;",
        "const c = <Form.Item getValueProps={v => { const table = { tr: { title: 'Tablo' } }; return table[v]; }} />;",
        "const d = <Form.Item getValueProps={v => { const table = { tr: { title: 'Seçim' } }; const picked = table[v]; return picked; }} />;",
        "const e = <Form.Item getValueProps={v => ({ ...{ tr: { title: 'Yayılan' } }[v], value: { label: 'internal' } })} />;",
        "const f = <Form.Item normalize={v => ({ tr: { title: 'veri' } }[v])} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Başlık'],
      [2, 'Ad girin'],
      [3, 'Tablo'],
      [4, 'Seçim'],
      [5, 'Yayılan'],
    ]);
  });

  it('atama sonucuyla çağrıya verilen yerel değişkeni veri saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => { const res = { title: 'Kaydedildi' }; let tmp; notify(tmp = res); return res; }} />;",
        "const b = <Form.Item normalize={v => { const res = { title: 'Zincir' }; let first, second; first = second = res; notify(first); return res; }} />;",
        "const c = <Form.Item normalize={v => { const res = { label: 'internal' }; let tmp; return (tmp = res); }} />;",
        "const d = <Form.Item normalize={v => { const res = { label: 'internal' }; let first, second; first = second = res; return first; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Kaydedildi'],
      [2, 'Zincir'],
    ]);
  });

  it('form verisindeki yöntemin ve işlevin dönüşünü metin saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={() => ({ title() { return 'internal'; } })} />;",
        "const b = <Form.Item normalize={() => ({ title() { notify({ title: 'Göster' }); return { label: 'internal' }; } })} />;",
        "const c = <Form.Item normalize={() => ({ label: () => ({ title: 'internal' }) })} />;",
        "const d = [{ title() { return 'Sütun'; } }];",
        "const e = <Form.Item getValueProps={v => ({ value: v, title() { return 'Başlık'; } })} />;",
        "const f = <Form.Item getValueProps={v => ({ value: { label() { return 'internal'; } } })} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [2, 'Göster'],
      [4, 'Sütun'],
      [5, 'Başlık'],
    ]);
  });

  it('atamanın hedefi çağrıya veriliyorsa atanan değeri veri saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => { let tmp; const res = (tmp = { title: 'Ad' }); notify(tmp); return res; }} />;",
        "const b = <Form.Item normalize={v => { let tmp; return (tmp = { title: 'Dönen' }), notify(tmp), tmp; }} />;",
        "const c = <Form.Item normalize={v => { let tmp; return (store.last = { title: 'Dış' }); }} />;",
        "const d = <Form.Item normalize={v => { let tmp; const res = (tmp = { label: 'internal' }); return res; }} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Ad'],
      [2, 'Dönen'],
      [3, 'Dış'],
    ]);
  });

  it('köşeli parantezle yazılan sabit alan adını tanır', () => {
    const hits = findEmbeddedText(
      [
        "const a = [{ ['render']() { return 'Hücre'; } }];",
        "const b = [{ ['render']: () => 'Sütun' }, { ['title']: 'Başlık' }, { [`label`]: 'Etiket' }];",
        "const c = <Form.Item getValueProps={v => ({ ['value']: { label: 'internal' }, ['title']: 'Görünür' })} />;",
        "const d = { ['normalize']: v => ({ label: 'internal' }) };",
        "const e = [{ [key]: 'Değişken' }];",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Hücre'],
      [2, 'Sütun'],
      [2, 'Başlık'],
      [2, 'Etiket'],
      [3, 'Görünür'],
    ]);
  });

  it('veri nesnesinin içinde değer taşımayan ifadeyi yine tarar', () => {
    const hits = findEmbeddedText(
      [
        "const a = <Form.Item normalize={v => ({ value: (last = { title: 'Bildirim' }) })} />;",
        "const b = <Form.Item normalize={v => { let tmp; const out = { value: (tmp = { title: 'İç' }) }; notify(tmp); return out; }} />;",
        "const c = <Form.Item normalize={v => ({ node: <Select options={[{ label: 'Seçenek' }]} /> })} />;",
        "const d = <Form.Item normalize={v => { let tmp; return { value: (tmp = { label: 'internal' }) }; }} />;",
        "const e = <Form.Item normalize={v => ({ list: [{ label: 'internal' }], pick: v ? { label: 'a' } : ({ label: 'b' } as Item), ...{ title: 'c' } })} />;",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'Bildirim'],
      [2, 'İç'],
      [3, 'Seçenek'],
    ]);
  });

  it('adıyla verilen form verisi işlevini çözer', () => {
    const hits = findEmbeddedText(
      [
        "const norm = v => ({ title: 'draft' });",
        'const a = <Form.Item normalize={norm} />;',
        "function withNotice(v) { notify({ title: 'Göster' }); return { label: 'internal' }; }",
        'const b = <Form.Item normalize={withNotice} />;',
        "const valueProps = v => ({ value: { label: 'internal' }, placeholder: 'Ad girin' });",
        'const c = <Form.Item getValueProps={valueProps} />;',
        "const config = { getValueFromEvent: toState }; function toState(e) { return { label: 'internal' }; }",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [3, 'Göster'],
      [5, 'Ad girin'],
    ]);
  });

  it('kısa yazılan form verisi alanını da çözer', () => {
    const hits = findEmbeddedText(
      [
        "const normalize = () => ({ title: 'draft' });",
        'const a = <Form.Item {...{ normalize }} />;',
        "const getValueProps = v => ({ value: { label: 'internal' }, placeholder: 'Ad girin' });",
        'const b = { getValueProps };',
        "function getValueFromEvent(e) { return { label: 'internal' }; }",
        'const c = { getValueFromEvent }; const d = { getValueFromEvent: getValueFromEvent };',
        "const render = () => ({ title: 'Görünen' }); const e = { render };",
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [3, 'Ad girin'],
      [7, 'Görünen'],
    ]);
  });

  it('başka bir sabit üzerinden verilen form verisi işlevini çözer', () => {
    const hits = findEmbeddedText(
      [
        "const convert = v => ({ title: 'internal' }); const normalize = convert;",
        'const a = <Form.Item normalize={normalize} />;',
        "const open = v => ({ title: 'Açık' }); const alias = open; show(open);",
        'const b = <Form.Item normalize={alias} />;',
        "const leaked = v => ({ title: 'Sızan' }); const second = leaked; show(second);",
        'const c = <Form.Item normalize={second} />;',
        'const loopA = loopB; const loopB = loopA; const d = <Form.Item normalize={loopA} />;',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [3, 'Açık'],
      [5, 'Sızan'],
    ]);
  });

  it('başka yerde de kullanılan işlevi form verisi işlevi saymaz', () => {
    const hits = findEmbeddedText(
      [
        "const both = v => ({ title: 'İkili' });",
        'const a = <Form.Item normalize={both} />; const t = <Table columns={[{ render: both }]} />;',
        "const called = v => ({ title: 'Çağrılan' });",
        'const b = <Form.Item normalize={called} />; show(called(1));',
        "const mixed = v => ({ value: v, title: 'Karışık' });",
        'const c = <Form.Item normalize={mixed} getValueProps={mixed} />;',
        "export const shared = v => ({ title: 'Paylaşılan' });",
        'const d = <Form.Item normalize={shared} />;',
        "let swapped = v => ({ title: 'Değişen' });",
        'const e = <Form.Item normalize={swapped} />;',
      ].join('\n'),
      'src/x/A.tsx',
    );
    expect(hits.map((h: { line: number; text: string }) => [h.line, h.text])).toEqual([
      [1, 'İkili'],
      [3, 'Çağrılan'],
      [5, 'Karışık'],
      [7, 'Paylaşılan'],
      [9, 'Değişen'],
    ]);
  });

  it('uzun takma ad zincirinde yavaşlamaz', () => {
    const steps = Array.from({ length: 15 }, (_, i) => `const a${i + 1} = v ? a${i} : a${i};`).join(
      ' ',
    );
    const source = `const x = <Form.Item normalize={v => { const a0 = { label: 'internal' }; ${steps} return a15; }} />;`;
    const started = Date.now();
    expect(findEmbeddedText(source, 'src/x/A.tsx')).toEqual([]);
    expect(Date.now() - started).toBeLessThan(2000);
  }, 60_000);

  it('olay geri çağrısının içindeki ekran metnini yine yakalar', () => {
    const hits = findEmbeddedText(
      "export const B = () => <Button onClick={() => notify({ title: 'Kaydedildi' })} />;",
      'src/x/A.tsx',
    );
    expect(hits.map((h: { text: string }) => h.text)).toEqual(['Kaydedildi']);
  });

  it(
    'yeni dosyada üç yeni yerdeki metin kapıyı düşürür',
    () => {
      const dir = project({
        'src/new/Default.tsx':
          "export const D = ({ label = 'Ara' }: { label?: string }) => <p>{label}</p>;\n",
        'src/new/content.tsx': "export const ITEMS = [{ label: 'Rapor' }];\n",
        'src/new/Cell.tsx': "export const C = () => <Cell render={() => 'Metin'} />;\n",
      });
      const result = runGate(dir);
      expect(result.code).not.toBe(0);
      expect(result.output).toContain('src/new/Default.tsx:1: gömülü metin "Ara"');
      expect(result.output).toContain('src/new/content.tsx:1: gömülü metin "Rapor"');
      expect(result.output).toContain('src/new/Cell.tsx:1: gömülü metin "Metin"');
    },
    SPAWN_TIMEOUT,
  );
});

describe('depodaki durum', () => {
  it(
    'depo kapıdan geçer',
    () => {
      expect(checkEmbeddedText(ROOT)).toEqual({ violations: [], stale: [] });
    },
    SPAWN_TIMEOUT,
  );

  it(`izin listesi en çok ${ALLOW_LIST_MAX} dosyadır ve yalnız kısalır`, () => {
    expect(readAllowList(ROOT).length).toBeLessThanOrEqual(ALLOW_LIST_MAX);
  });

  it('kataloğa taşınan genui dosyaları izin listesinde değildir', () => {
    const allowed = readAllowList(ROOT).map((entry: { dosya: string }) => entry.dosya);
    for (const file of [
      'src/genui/blocks/JsonView.tsx',
      'src/genui/blocks/KpisView.tsx',
      'src/genui/blocks/SourceView.tsx',
      'src/genui/blocks/TableView.tsx',
      'src/genui/blocks/ChoicesView.tsx',
    ])
      expect(allowed).not.toContain(file);
  });

  it('AI Studio içerik dosyası hiçbir listede değildir ve gömülü metni yoktur', () => {
    const file = 'src/ai/studio/content.tsx';
    const listed = [...readAllowList(ROOT), ...readOutOfScope(ROOT)].map(
      (entry: { dosya: string }) => entry.dosya,
    );
    expect(listed).not.toContain(file);
    expect(findEmbeddedText(readFileSync(join(ROOT, file), 'utf8'), file)).toEqual([]);
  });

  it('metni kataloğa taşınan kontrol dosyaları hiçbir listede değildir', () => {
    const listed = [...readAllowList(ROOT), ...readOutOfScope(ROOT)].map(
      (entry: { dosya: string }) => entry.dosya,
    );
    expect(listed).not.toContain('src/components/controls/Dropdown.tsx');
    expect(listed).not.toContain('src/components/controls/ChoiceControls.tsx');
  });

  it('derleme komutları kapıyı önce çalıştırır', () => {
    const scripts = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts;
    expect(scripts.build).toMatch(/^node scripts\/ui-text-gate\.mjs && /);
    expect(scripts['build:e2e']).toMatch(/^node scripts\/ui-text-gate\.mjs && /);
  });
});
