/**
 * Dialog test page. Opens only in the e2e build at `/_demo/dialog`.
 * The route row is in `src/shell/routes.ts`. The texts are sample data for tests.
 */
import { Button } from 'antd';

import { ActionDialog, ConfirmPopover, SidePanel } from '..';
import { useRef, useState } from 'react';

const DRAFTS = ['Mart taslağı', 'Nisan taslağı', 'Mayıs taslağı'];

const LONG_BODY = Array.from(
  { length: 12 },
  (_, i) => `Değişiklik ${i + 1}: rolün okuma izni açılır. Kayıtlar bu rolde görünür.`,
);

export default function DialogDemoPage() {
  const [drafts, setDrafts] = useState(DRAFTS);
  const [removing, setRemoving] = useState<string | undefined>();
  const [longOpen, setLongOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [result, setResult] = useState('');
  const note = useRef<HTMLInputElement>(null);

  return (
    <div className="dialog-demo">
      {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
      <h2>Taslaklar</h2>
      <ul className="dialog-demo-list" data-testid="drafts">
        {drafts.map((name) => (
          <li key={name}>
            <span>{name}</span>
            <Button data-testid={`remove-${name}`} onClick={() => setRemoving(name)}>
              {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
              {`${name} sil`}
            </Button>
          </li>
        ))}
      </ul>
      <Button data-testid="open-long" onClick={() => setLongOpen(true)}>
        {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
        Değişiklikleri gözden geçir
      </Button>
      <Button data-testid="open-panel" onClick={() => setPanelOpen(true)}>
        {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
        Yan paneli aç
      </Button>
      <ConfirmPopover
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        title="Bağlantı kaldırılsın mı?"
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        confirmLabel="Bağlantıyı kaldır"
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        cancelLabel="Vazgeç"
        onConfirm={() => setResult('Bağlantı kaldırıldı.')}
      >
        {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
        <Button data-testid="open-popconfirm">Bağlantıyı kaldır</Button>
      </ConfirmPopover>
      <output data-testid="result">{result}</output>
      <input
        ref={note}
        data-testid="note"
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        aria-label="Not"
      />

      <ActionDialog
        open={removing !== undefined}
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        title="Taslak silinsin mi?"
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        confirmLabel="Taslağı sil"
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        cancelLabel="Vazgeç"
        danger
        onConfirm={() => {
          setDrafts((list) => list.filter((name) => name !== removing));
          setRemoving(undefined);
        }}
        onCancel={() => setRemoving(undefined)}
      >
        {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
        <p>{removing} kalıcı olarak silinir.</p>
      </ActionDialog>
      <ActionDialog
        open={longOpen}
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        title="Değişiklikleri gözden geçirin"
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        confirmLabel="Değişiklikleri kaydet"
        // ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez
        cancelLabel="Düzenlemeye devam et"
        onConfirm={() => setLongOpen(false)}
        onCancel={() => setLongOpen(false)}
      >
        <ul>
          {LONG_BODY.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </ActionDialog>
      {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
      <SidePanel title="Çalışma alanı" open={panelOpen} onClose={() => setPanelOpen(false)}>
        {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
        <p>Panelin içeriği.</p>
        <Button
          data-testid="panel-to-note"
          onClick={() => {
            // The user asks to go to the note. The panel closes, then focus moves there on purpose.
            setPanelOpen(false);
            requestAnimationFrame(() => note.current?.focus());
          }}
        >
          {/* ui-text-gate: allow sahip=AJA-1745 neden=Yalnız e2e derlemesinde açılan deneme sayfası, örnek metin çevrilmez */}
          Nota geç
        </Button>
      </SidePanel>
    </div>
  );
}
