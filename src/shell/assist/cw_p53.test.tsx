import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { ConductorAnswer, ConductorClient } from '@/api/conductor-client';
import { createConductorClient } from '@/api/conductor-client';

import { ViewDataContext, type ShellViewData } from '../view-data/context';
import { render } from '../testing/turkish';
import { AssistPanel } from './AssistPanel';
import { conductorReply } from '@/mocks/conductor';

/** The chat chunk and antd load slowly on a busy machine. */
const WAIT = { timeout: 5_000 };

function renderPanel(conductor: ConductorClient) {
  const viewData: ShellViewData = {
    conductor,
    workspaces: { items: [{ id: 'acme', name: 'Örnek Şirket' }], current: 'acme' },
  };
  return render(
    <ViewDataContext.Provider value={viewData}>
      <AssistPanel
        open
        mode="dock"
        onClose={vi.fn()}
        panelRef={{ current: null }}
        closeRef={() => undefined}
      />
    </ViewDataContext.Provider>,
  );
}

async function send(text: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('textbox', { name: 'Şef’e ileti' }, WAIT));
  await user.paste(text);
  await user.click(screen.getByRole('button', { name: 'Gönder' }));
  return user;
}

const answerOf = async () => screen.findByRole('article', { name: 'Şef' }, WAIT);

describe('Şef sohbeti (CW-P53)', { timeout: 20_000 }, () => {
  // The panel loads the chat chunk lazily. The first import is slow in jsdom.
  beforeAll(() => import('./ConductorChat'));

  it('CW-P53-A: iki uzmanlı yanıtı tek yanıt, kaynak ve çalışan araçlarla gösterir', async () => {
    const ask = vi.fn().mockResolvedValue(conductorReply('two'));
    renderPanel({ ask, decide: vi.fn() });
    expect(await screen.findByText('Örnek Şirket', {}, WAIT)).toBeInTheDocument();
    expect(screen.getByText('Yalnız açabildiğiniz kayıtlar')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Kip' })).toBeInTheDocument();
    await send('Bu ay satış ne kadar?');
    const answer = await answerOf();
    expect(screen.getAllByRole('article', { name: 'Şef' })).toHaveLength(1);
    expect(within(answer).getByText(conductorReply('two').answer)).toBeInTheDocument();
    const tools = within(answer).getByRole('list', { name: 'Çalışan araçlar' });
    expect(
      within(tools)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['sales_reader: tamam', 'stock_reader: tamam']);
    const sources = within(answer).getByRole('list', { name: 'Kaynaklar' });
    expect(within(sources).getByText('Sales Summary')).toBeInTheDocument();
    expect(within(answer).getByText('Eksik iş yok.')).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith('Bu ay satış ne kadar?', [], expect.any(AbortSignal));
  });

  it('CW-P53-B: kapalı uzmanın işini eksik kalan iş olarak yazar', async () => {
    renderPanel({ ask: vi.fn().mockResolvedValue(conductorReply('closed')), decide: vi.fn() });
    await send('Satış ve stok');
    const missing = within(await answerOf()).getByRole('list', { name: 'Eksik kalan iş' });
    expect(within(missing).getByText(/Stok uzmanı kapalı/)).toBeInTheDocument();
  });

  it('CW-P53-C: yazma önerisini önceki ve sonraki hâliyle gösterir, onaysız istek göndermez', async () => {
    const decide = vi.fn().mockResolvedValue(undefined);
    renderPanel({ ask: vi.fn().mockResolvedValue(conductorReply('write')), decide });
    const user = await send('Bitiş tarihini değiştir');
    const answer = await answerOf();
    expect(within(answer).getByText('12.12.2026')).toBeInTheDocument();
    expect(within(answer).getByText('11.12.2026')).toBeInTheDocument();
    expect(decide).not.toHaveBeenCalled();
    await user.click(within(answer).getByRole('button', { name: 'Onayla' }));
    expect(decide).toHaveBeenCalledWith('PRP-0001', 'approved');
  });

  it('süren isteği Durdur düğmesiyle keser ve odağı ileti alanına verir', async () => {
    let signal: AbortSignal | undefined;
    const ask = vi.fn(
      (_m: string, _h: unknown, s?: AbortSignal) =>
        new Promise<ConductorAnswer>((_resolve, reject) => {
          signal = s;
          s?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
        }),
    );
    renderPanel({ ask, decide: vi.fn() });
    const user = await send('Uzun iş');
    await user.click(await screen.findByRole('button', { name: 'Durdur' }, WAIT));
    expect(signal?.aborted).toBe(true);
    expect(await screen.findByText('İsteği durdurdunuz.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Şef’e ileti' })).toHaveFocus();
  });
});

describe('Şef istemcisi (CW-P53)', () => {
  const api = (body: unknown) => ({
    requestDocument: vi.fn().mockResolvedValue({ ok: true, status: 200, etag: undefined, body }),
    getProposal: vi.fn().mockResolvedValue({ digest: 'd1' }),
    approveProposal: vi.fn().mockResolvedValue({ proposal: { status: 'consumed' } }),
    rejectProposal: vi.fn(),
  });

  it('iletiyi ve son on konuşma adımını ask_conductor ucuna gönderir', async () => {
    const fake = api({ message: conductorReply('two') });
    const history = Array.from({ length: 12 }, (_, i) => ({
      role: 'user' as const,
      content: String(i),
    }));
    await createConductorClient(fake as never).ask('Soru', history);
    expect(fake.requestDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: '/api/method/platform_core.api.ai.ask_conductor',
        body: { message: 'Soru', history: history.slice(-10) },
        timeout: 'model',
      }),
    );
  });

  it('sözleşmeye uymayan yanıtı reddeder', async () => {
    const fake = api({ message: { answer: 'x' } });
    await expect(createConductorClient(fake as never).ask('Soru', [])).rejects.toMatchObject({
      kind: 'invalid_response',
    });
  });

  it('onayı önerinin güncel özetiyle gönderir', async () => {
    const fake = api({});
    await createConductorClient(fake as never).decide('PRP-0001', 'approved');
    expect(fake.approveProposal).toHaveBeenCalledWith('PRP-0001', 'd1', {});
  });
});
