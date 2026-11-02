import { useEffect } from 'react';

/**
 * Adds the `in` class to any element with the `reveal` class once it scrolls
 * into view, triggering the fade-up animation defined in shared/styles/global.css.
 */
export function useReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll('.reveal'));
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion) {
      els.forEach((el) => el.classList.add('in'));
      return;
    }

    els.forEach((el) => el.classList.remove('in'));

    if (!('IntersectionObserver' in window) || els.length === 0) {
      els.forEach((el) => el.classList.add('in'));
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );

    let frame = 0;
    let nextFrame = 0;

    frame = window.requestAnimationFrame(() => {
      nextFrame = window.requestAnimationFrame(() => {
        els.forEach((el) => io.observe(el));
      });
    });

    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(nextFrame);
      io.disconnect();
    };
  });
}
