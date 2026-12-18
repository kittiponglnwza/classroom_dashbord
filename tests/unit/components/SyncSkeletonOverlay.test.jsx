import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import SyncSkeletonOverlay from '../../../src/components/cinematic/SyncSkeletonOverlay';

describe('SyncSkeletonOverlay', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays visible while sync is pending and completes once sync is ready', () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const { rerender } = render(
      <SyncSkeletonOverlay isSyncReady={false} lang="en" userName="TopZ" onComplete={onComplete} />
    );

    expect(screen.getByTestId('sync-skeleton-overlay')).toHaveAttribute('aria-busy', 'true');
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(onComplete).not.toHaveBeenCalled();

    rerender(
      <SyncSkeletonOverlay isSyncReady lang="en" userName="TopZ" onComplete={onComplete} />
    );
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('skips via button and Escape key', () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const view = render(<SyncSkeletonOverlay lang="th" onComplete={onComplete} />);
    fireEvent.click(screen.getByTestId('skip-sync-skeleton-btn'));
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
    view.unmount();

    const onCompleteEsc = vi.fn();
    render(<SyncSkeletonOverlay lang="th" onComplete={onCompleteEsc} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onCompleteEsc).toHaveBeenCalledTimes(1);
  });
});
