import type { Member } from '@worknest/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { TooltipProvider } from '@/components/ui/menu';

export const member = (patch: Partial<Member> = {}): Member => ({
  id: 'mem_1',
  email: 'asha@example.com',
  name: 'Asha Verma',
  avatarUrl: null,
  role: 'OWNER',
  status: 'ACTIVE',
  weeklyCapacityMinutes: 2400,
  joinedAt: '2026-01-01T09:00:00.000Z',
  deactivatedAt: null,
  ...patch,
});

/** Renders with the providers every screen relies on. `data` seeds the query cache. */
export function renderApp(
  ui: ReactNode,
  { data = [], path = '/' }: { data?: [unknown[], unknown][]; path?: string } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['members'], [member()]);
  for (const [key, value] of data) client.setQueryData(key, value);
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    ),
  };
}
