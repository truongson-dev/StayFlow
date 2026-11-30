import { useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { XStack, YStack } from 'tamagui';
import { ChevronLeft, ChevronRight } from '../icons';
import { useUiText } from '../i18n/use-ui-text';
import { Button } from './button';
import { paginateText } from './text-pagination';
import { Text } from './typography';

export interface PagedTextProps {
  text: string;
  label?: string;
  previousLabel?: string;
  nextLabel?: string;
}

/** A plain-text reader for a bounded flex slot, with no scrolling or omitted text. */
export function PagedText({ text, label, previousLabel, nextLabel }: PagedTextProps) {
  const t = useUiText();
  const container = useRef<ComponentRef<typeof YStack>>(null);
  const slot = useRef<ComponentRef<typeof YStack>>(null);
  const navigation = useRef<ComponentRef<typeof XStack>>(null);
  const content = useRef<ComponentRef<typeof Text>>(null);
  const focusAfterPageChange = useRef(false);
  const [pagination, setPagination] = useState({ text, pages: [text] });
  const [page, setPage] = useState(0);
  const pages = pagination.text === text ? pagination.pages : [text];
  const current = Math.min(page, pages.length - 1);

  useLayoutEffect(() => {
    const body = slot.current;
    const paragraph = content.current;
    const outer = container.current;
    const footer = navigation.current;
    if (
      !(body instanceof HTMLElement) ||
      !(paragraph instanceof HTMLElement) ||
      !(outer instanceof HTMLElement) ||
      !(footer instanceof HTMLElement)
    )
      return;
    let disposed = false;
    const measure = () => {
      if (disposed) return;
      if (!text) {
        setPagination((previous) => (previous.text === text ? previous : { text, pages: [''] }));
        setPage(0);
        return;
      }
      if (body.clientWidth <= 0 || outer.clientHeight <= 0) return;
      const source = paragraph.firstChild;
      if (!source || source.nodeType !== Node.TEXT_NODE) return;
      const original = source.nodeValue;
      const originalDisplay = footer.style.display;
      let next: string[];
      try {
        // Measure the actual Text and its computed font/wrapping. Synchronous
        // temporary content is restored before paint. Preserve React's text node,
        // and keep the reader outside a live region so measurement is not announced.
        const fits = (candidate: string, height: number) => {
          source.nodeValue = candidate;
          return paragraph.getBoundingClientRect().height <= height && paragraph.scrollWidth <= body.clientWidth;
        };
        // Decide from the full fixed slot, independently of the current footer.
        // A short product name can use a one-line slot without a 48px pager.
        if (fits(text, outer.clientHeight)) {
          next = [text];
        } else {
          footer.style.display = 'flex';
          const gap = Number.parseFloat(getComputedStyle(outer).rowGap) || 0;
          const pageHeight = outer.clientHeight - footer.getBoundingClientRect().height - gap;
          next = paginateText(text, (candidate) => fits(candidate, pageHeight));
        }
      } finally {
        source.nodeValue = original;
        footer.style.display = originalDisplay;
      }
      setPagination((previous) =>
        previous.text === text &&
        previous.pages.length === next.length &&
        previous.pages.every((value, index) => value === next[index])
          ? previous
          : { text, pages: next },
      );
      setPage((previous) => Math.min(previous, next.length - 1));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    // Font replacement changes glyph metrics without necessarily resizing the slot.
    void document.fonts?.ready.then(measure);
    document.fonts?.addEventListener('loadingdone', measure);
    return () => {
      disposed = true;
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', measure);
    };
  }, [text]);

  useLayoutEffect(() => {
    if (!focusAfterPageChange.current) return;
    focusAfterPageChange.current = false;
    if (content.current instanceof HTMLElement) content.current.focus({ preventScroll: true });
  }, [current]);

  const changePage = (next: number) => {
    focusAfterPageChange.current = true;
    setPage(Math.max(0, Math.min(pages.length - 1, next)));
  };

  return (
    <YStack ref={container} flex={1} minHeight={0} minWidth={0} gap="$sm">
      <YStack ref={slot} flex={1} minHeight={0} minWidth={0}>
        <Text
          ref={content}
          asChild
          margin={0}
          width="100%"
          flexShrink={0}
          style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' }}
        >
          <p tabIndex={-1} aria-label={label}>
            {pages[current]}
          </p>
        </Text>
      </YStack>
      <XStack
        ref={navigation}
        role="navigation"
        aria-label={label ?? t('Phân trang')}
        aria-hidden={pages.length <= 1}
        display={pages.length > 1 ? 'flex' : 'none'}
        alignItems="center"
        justifyContent="space-between"
        flexShrink={0}
        gap="$sm"
      >
        <Button
          intent="outline"
          iconOnly
          aria-label={previousLabel ?? t('Trang trước')}
          disabled={current === 0}
          onPress={() => changePage(current - 1)}
        >
          <ChevronLeft color="$actionTextThemed" />
        </Button>
        <Text role="status" aria-live="polite" aria-atomic>
          {t('Trang {0}', current + 1)} / {pages.length}
        </Text>
        <Button
          intent="outline"
          iconOnly
          aria-label={nextLabel ?? t('Trang sau')}
          disabled={current === pages.length - 1}
          onPress={() => changePage(current + 1)}
        >
          <ChevronRight color="$actionTextThemed" />
        </Button>
      </XStack>
    </YStack>
  );
}
