import { appConfigSchema, ISSUE_STATUSES } from '@worknest/shared';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDraft } from '@/features/settings/section';
import { neighbours } from '@/features/settings/workflow-section';

describe('workflow rules', () => {
  it('start with one step in each direction and never trap an issue', () => {
    const rules = neighbours();
    expect(appConfigSchema.shape.transitions.parse(rules)).toEqual(rules);
    expect(ISSUE_STATUSES.every((s) => rules[s].length > 0)).toBe(true);
    expect(rules.IN_REVIEW).toEqual(['IN_PROGRESS', 'TESTING']);
  });
});

describe('settings draft', () => {
  it('follows saved values, keeps edits, and can be discarded', () => {
    const { result, rerender } = renderHook((saved) => useDraft(saved), {
      initialProps: { name: 'Studio', zone: 'UTC' },
    });
    act(() => result.current.set({ name: 'Atelier' }));
    rerender({ name: 'Studio', zone: 'Asia/Kolkata' });
    expect(result.current.value).toEqual({ name: 'Atelier', zone: 'Asia/Kolkata' });
    expect(result.current.dirty).toBe(true);
    act(() => result.current.reset());
    expect(result.current.dirty).toBe(false);
  });
  it('is not dirty when a value is changed back', () => {
    const { result } = renderHook(() => useDraft({ on: true }));
    act(() => result.current.set({ on: false }));
    act(() => result.current.set({ on: true }));
    expect(result.current.dirty).toBe(false);
  });
});
