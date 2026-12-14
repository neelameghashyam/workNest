import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useSelection } from '@/lib/use-selection';

const setup = (shown: string[]) =>
  renderHook((props: { shown: string[] }) => useSelection(props.shown), { initialProps: { shown } });
const list = (r: ReturnType<typeof setup>) => [...r.result.current.ids].join('');

describe('useSelection', () => {
  it('selects single rows and ranges in both directions', () => {
    const hook = setup(['a', 'b', 'c', 'd', 'e']);
    act(() => hook.result.current.toggle('b', false));
    act(() => hook.result.current.toggle('d', true));
    expect(list(hook)).toBe('bcd');
    act(() => hook.result.current.toggle('a', true));
    expect(list(hook)).toBe('abcd');
    act(() => hook.result.current.toggle('c', false));
    expect(list(hook)).toBe('abd');
    // A range from a row that was just cleared clears the rest as well.
    act(() => hook.result.current.toggle('b', true));
    expect(list(hook)).toBe('ad');
  });

  it('selects all, and forgets what is no longer shown', () => {
    const hook = setup(['a', 'b', 'c']);
    act(() => hook.result.current.toggle('a', false));
    expect(hook.result.current.all).toBe('indeterminate');
    act(() => hook.result.current.toggleAll());
    expect(hook.result.current.all).toBe(true);
    hook.rerender({ shown: ['b', 'x'] });
    expect(list(hook)).toBe('b');
    act(() => hook.result.current.toggle('x', false));
    hook.rerender({ shown: ['a', 'b', 'c', 'x'] });
    expect(list(hook)).toBe('bx');
    act(() => hook.result.current.clear());
    expect(hook.result.current.all).toBe(false);
  });
});
