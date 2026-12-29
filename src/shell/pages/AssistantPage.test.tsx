import { screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { render } from '../testing/turkish';
import AssistantPage from './AssistantPage';

function mount(state?: { q?: string }) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/asistan', state: state ?? null }]}>
      <AssistantPage />
    </MemoryRouter>,
  );
}

describe('AssistantPage (AJA-6599)', () => {
  it('does not say "Sorunuz alındı." when the page opens without a question', () => {
    mount();
    expect(screen.getByRole('heading', { level: 1, name: 'Asistan' })).toBeVisible();
    expect(screen.queryByText(/Sorunuz alındı/)).not.toBeInTheDocument();
    // The page still says the truth: this version gives no reply.
    expect(screen.getByText(/Asistan yanıtı bu sürümde yok/)).toBeVisible();
  });

  it('does not say "Sorunuz alındı." for an empty question', () => {
    mount({ q: '   ' });
    expect(screen.queryByText(/Sorunuz alındı/)).not.toBeInTheDocument();
  });

  it('says "Sorunuz alındı." and shows the question after the user sends one', () => {
    mount({ q: 'Kalan iznim kaç gün?' });
    expect(screen.getByText('Kalan iznim kaç gün?')).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Sorunuz alındı.');
    expect(screen.getByText(/Asistan yanıtı bu sürümde yok/)).toBeVisible();
  });
});
