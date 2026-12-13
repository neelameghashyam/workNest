import type { Issue, IssueDetail, IssueSummary } from '@worknest/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMoveIssue, useUpdateIssue } from '@/features/issues/api';
import { queryClient } from '@/lib/query';

const issue = (patch: Partial<IssueDetail> = {}) =>
  ({
    id: 'iss_1',
    key: 'WORK-001',
    title: 'Login page',
    status: 'TO_DO',
    priority: 'LOW',
    assigneeId: null,
    description: null,
    labels: [],
    rank: 1,
    version: 1,
    ...patch,
  }) as IssueDetail;

/** A server holding one issue. It applies changes and refuses outdated versions like the real one. */
function fakeServer(start: IssueDetail) {
  let current = start;
  const sent: { version?: number; patch: Partial<Issue> }[] = [];
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
    if (init.method === 'GET') return Promise.resolve(reply(200, current));
    const { version, ...patch } = JSON.parse(init.body as string) as Partial<Issue>;
    sent.push({ ...(version ? { version } : {}), patch });
    if (version !== undefined && version !== current.version)
      return Promise.resolve(
        reply(409, { error: { code: 'VERSION_CONFLICT', message: 'Changed meanwhile' } }),
      );
    current = { ...current, ...patch, version: current.version + 1 };
    return Promise.resolve(reply(200, current));
  });
  return {
    sent,
    get current() {
      return current;
    },
    changeElsewhere(patch: Partial<IssueDetail>) {
      current = { ...current, ...patch, version: current.version + 1 };
    },
  };
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
const LIST = ['issues', {}];
const listed = () => queryClient.getQueryData<IssueSummary[]>(LIST)![0]!;

beforeEach(() => {
  queryClient.clear();
  queryClient.setQueryData(LIST, [issue()]);
});
afterEach(() => vi.unstubAllGlobals());

describe('changing an issue', () => {
  it('shows the change at once and keeps it after the server confirms', async () => {
    const server = fakeServer(issue());
    const { result } = renderHook(() => useUpdateIssue(), { wrapper });
    act(() => result.current.mutate({ issue: issue(), patch: { priority: 'HIGH' } }));
    await waitFor(() => expect(listed().priority).toBe('HIGH'));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listed()).toMatchObject({ priority: 'HIGH', version: 2 });
    expect(server.sent).toHaveLength(1);
  });

  it('sends quick changes in order, each with the version the last one produced', async () => {
    const server = fakeServer(issue());
    const { result } = renderHook(() => [useUpdateIssue(), useUpdateIssue()] as const, { wrapper });
    act(() => {
      result.current[0].mutate({ issue: issue(), patch: { priority: 'HIGH' } });
      result.current[1].mutate({ issue: issue(), patch: { title: 'Sign-in page' } });
    });
    await waitFor(() => expect(result.current[1].isSuccess).toBe(true));
    expect(server.sent.map((s) => s.version)).toEqual([1, 2]);
    expect(server.current).toMatchObject({ priority: 'HIGH', title: 'Sign-in page', version: 3 });
  });

  it('goes through when a teammate changed something else', async () => {
    const server = fakeServer(issue());
    server.changeElsewhere({ title: 'Renamed by a teammate' });
    const { result } = renderHook(() => useUpdateIssue(), { wrapper });
    act(() => result.current.mutate({ issue: issue(), patch: { priority: 'HIGH' } }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(server.current).toMatchObject({ priority: 'HIGH', title: 'Renamed by a teammate' });
  });

  it('never overwrites the same field silently, and puts the old value back', async () => {
    const server = fakeServer(issue());
    server.changeElsewhere({ priority: 'URGENT' });
    const { result } = renderHook(() => useUpdateIssue(), { wrapper });
    act(() => result.current.mutate({ issue: issue(), patch: { priority: 'HIGH' } }));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(server.current.priority).toBe('URGENT');
    expect(listed().priority).toBe('LOW');
  });

  it('returns a card to its column when a move is refused', async () => {
    let refuse = () => undefined as void;
    const held = new Promise<void>((resolve) => (refuse = resolve));
    const body = JSON.stringify({ error: { code: 'TRANSITION_NOT_ALLOWED', message: 'No' } });
    vi.stubGlobal('fetch', () => held.then(() => new Response(body, { status: 400 })));
    const { result } = renderHook(() => useMoveIssue(), { wrapper });
    act(() => result.current.mutate({ issue: issue(), status: 'DONE', rank: 5 }));
    await waitFor(() => expect(listed().status).toBe('DONE'));
    refuse();
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(listed()).toMatchObject({ status: 'TO_DO', rank: 1 });
  });
});
