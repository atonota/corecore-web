import { LanguageProvider } from '@/app/locale';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ModuleProvider, type ModuleClient } from '../runtime';
import AiOperationsPage from '../ai-operations/Page';

const proposal = {
  proposal_id: 'sample-10',
  status: 'pending',
  result: '',
  tool: 'update_record',
  preview: { action: 'update', summary: 'Sample change' },
  digest: 'a'.repeat(64),
  expires_at: '2099-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  destructive: false,
  billable: false,
};
function panel(client: ModuleClient, tenant = 'sample') {
  return (
    <LanguageProvider initialLanguage="tr">
      <ModuleProvider value={{ tenant, user: 'admin', mode: 'example', client }}>
        <AiOperationsPage />
      </ModuleProvider>
    </LanguageProvider>
  );
}
afterEach(cleanup);

async function open(current = proposal) {
  const client = {
    listProposals: vi.fn().mockResolvedValue({
      proposals: Array.from({ length: 20 }, (_, i) => ({
        ...proposal,
        proposal_id: 'sample-' + i,
      })),
      has_next_page: false,
    }),
    getProposal: vi.fn().mockResolvedValueOnce(proposal).mockResolvedValue(current),
    approveProposal: vi.fn().mockRejectedValue({ kind: 'timeout' }),
    rejectProposal: vi.fn().mockRejectedValue({ kind: 'network' }),
  };
  const view = render(panel(client));
  const trigger = (await screen.findAllByRole('button', { name: 'İncele' }))[10]!;
  trigger.focus();
  fireEvent.click(trigger);
  const review = within(screen.getByRole('region', { name: 'İncele' }));
  fireEvent.click(await review.findByRole('checkbox'));
  return {
    client,
    view,
    trigger,
    review,
    approve: () => fireEvent.click(review.getByRole('button', { name: 'Onayla ve uygula' })),
  };
}

it('A moves focus into review and back to the middle row', async () => {
  const { trigger, review } = await open();
  const close = review.getByRole('button', { name: 'İncelemeyi kapat' });
  expect(close).toHaveFocus();
  fireEvent.click(close);
  expect(trigger).toHaveFocus();
});

it('B reconciles a lost approval without repeating it', async () => {
  const { client, review, approve } = await open({
    ...proposal,
    status: 'consumed',
    result: 'succeeded',
  });
  approve();
  expect(await review.findByText('Sunucu işlemin tamamlandığını doğruladı.')).toBeVisible();
  expect(review.queryByRole('checkbox')).toBeNull();
  expect(client.approveProposal).toHaveBeenCalledTimes(1);
});

it('C requires new consent for a changed digest', async () => {
  const digest = 'b'.repeat(64);
  const { client, review, approve } = await open({
    ...proposal,
    digest,
    preview: { ...proposal.preview, summary: 'Updated' },
  });
  approve();
  expect(await review.findByText('Updated')).toBeVisible();
  expect(review.getByRole('checkbox')).not.toBeChecked();
  expect(review.getByRole('button', { name: 'Onayla ve uygula' })).toBeDisabled();
  expect(client.approveProposal).toHaveBeenCalledTimes(1);
  fireEvent.click(review.getByRole('checkbox'));
  approve();
  expect(client.approveProposal).toHaveBeenLastCalledWith(
    proposal.proposal_id,
    digest,
    expect.anything(),
  );
});

it('C removes both actions after expiry on a lost rejection', async () => {
  const { client, review } = await open({ ...proposal, expires_at: '2000-01-01T00:00:00Z' });
  fireEvent.click(review.getByRole('button', { name: 'Öneriyi reddet' }));
  expect(
    await review.findByText('Bu öneri onaylanamaz. Güncel öneriyi yeniden okuyun.'),
  ).toBeVisible();
  expect(review.getAllByRole('button')).toHaveLength(1);
  expect(client.rejectProposal).toHaveBeenCalledTimes(1);
});

it('discards the review on tenant change and fails closed on denied reads', async () => {
  const { client, view, approve, review } = await open();
  client.getProposal.mockRejectedValue({ kind: 'forbidden' });
  approve();
  expect(await review.findByText('Bu işlem için yetkiniz yok.')).toBeVisible();
  expect(review.queryByRole('checkbox')).toBeNull();
  view.rerender(panel(client, 'other'));
  expect(screen.queryByRole('region', { name: 'İncele' })).toBeNull();
});

it('requires fresh consent even when the pending digest did not change', async () => {
  const { client, review, approve } = await open();
  approve();
  expect(await review.findByRole('alert')).toBeVisible();
  expect(review.getByRole('checkbox')).not.toBeChecked();
  expect(review.getByRole('checkbox')).toBeEnabled();
  expect(review.getByRole('button', { name: 'Onayla ve uygula' })).toBeDisabled();
  expect(client.getProposal).toHaveBeenCalledTimes(2);
  expect(client.approveProposal).toHaveBeenCalledTimes(1);
});
