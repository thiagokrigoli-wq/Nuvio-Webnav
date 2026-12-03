import { useEffect } from 'react';

/**
 * Spatial keyboard navigation for cards, buttons, and sidebar/carousel items
 * tagged with `data-nav-item`. Supports ArrowUp/Down/Left/Right, Enter, and Escape.
 */
export function useKeyboardNav(onEscape?: () => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (onEscape) {
          e.preventDefault();
          onEscape();
        }
        return;
      }

      if (isTextInput) return;

      if (e.key === 'Enter' && target?.hasAttribute('data-nav-item')) {
        if (target.tagName !== 'A' && target.tagName !== 'BUTTON') {
          e.preventDefault();
          target.click();
        }
        return;
      }

      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        return;
      }

      const items = Array.from(
        document.querySelectorAll<HTMLElement>('[data-nav-item]'),
      ).filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && !el.hasAttribute('disabled');
      });

      if (items.length === 0) return;

      const activeEl = document.activeElement as HTMLElement | null;
      if (!activeEl || !items.includes(activeEl)) {
        e.preventDefault();
        items[0].focus({ preventScroll: false });
        items[0].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        return;
      }

      const currentRect = activeEl.getBoundingClientRect();
      const cx = currentRect.left + currentRect.width / 2;
      const cy = currentRect.top + currentRect.height / 2;

      let bestCandidate: HTMLElement | null = null;
      let bestScore = Number.POSITIVE_INFINITY;

      for (const candidate of items) {
        if (candidate === activeEl) continue;
        const rect = candidate.getBoundingClientRect();
        const nx = rect.left + rect.width / 2;
        const ny = rect.top + rect.height / 2;
        const dx = nx - cx;
        const dy = ny - cy;

        let valid = false;
        let primaryDist = 0;
        let secondaryDist = 0;

        switch (e.key) {
          case 'ArrowRight':
            valid = dx > 12;
            primaryDist = dx;
            secondaryDist = Math.abs(dy);
            break;
          case 'ArrowLeft':
            valid = dx < -12;
            primaryDist = -dx;
            secondaryDist = Math.abs(dy);
            break;
          case 'ArrowDown':
            valid = dy > 12;
            primaryDist = dy;
            secondaryDist = Math.abs(dx);
            break;
          case 'ArrowUp':
            valid = dy < -12;
            primaryDist = -dy;
            secondaryDist = Math.abs(dx);
            break;
        }

        if (!valid) continue;

        // Heavily favor items aligned along the movement axis
        const score = primaryDist + secondaryDist * 2.5;
        if (score < bestScore) {
          bestScore = score;
          bestCandidate = candidate;
        }
      }

      if (bestCandidate) {
        e.preventDefault();
        bestCandidate.focus({ preventScroll: true });
        bestCandidate.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onEscape, enabled]);
}
