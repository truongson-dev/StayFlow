import { websitePath } from '@/shared/landing-platform';
import { LinkButton } from '@di/ui/marketing.web';
import { Text } from '@di/ui';
import { layoutClasses } from '@/shared/landing-styles';
import styles from './document-reader.module.css';
import type { DocBlock } from '@/shared/landing-content';
import { YoutubeEmbed } from '@/shared/landing-ui';

const marketingClasses = (value: string = '') => layoutClasses(styles, value);

function CalloutIcon({ tone }: { tone: 'note' | 'tip' | 'warning' }) {
  if (tone === 'tip') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path
          d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tone === 'warning') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path
          d="M10.3 4.2 2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0Z"
          strokeLinejoin="round"
        />
        <path d="M12 9.5v4" strokeLinecap="round" />
        <circle cx="12" cy="16.75" r="0.75" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" strokeLinecap="round" />
      <circle cx="12" cy="7.75" r="0.75" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function DocumentCallout({ block }: { block: Extract<DocBlock, { kind: 'callout' }> }) {
  const tone = block.tone ?? 'note';
  return (
    <div className={marketingClasses(`doc-callout ${tone === 'warning' ? 'doc-callout--warning' : ''}`)}>
      <span className={marketingClasses('doc-callout__icon')} aria-hidden>
        <CalloutIcon tone={tone} />
      </span>
      <div className={marketingClasses('doc-callout__body')}>
        {block.title && (
          <Text render="p" display="block" className={marketingClasses('doc-callout__title text-[15px] sm:text-base')}>
            {block.title}
          </Text>
        )}
        <Text
          render="p"
          display="block"
          className={marketingClasses('doc-callout__content text-[15px] font-medium text-ink sm:text-base')}
        >
          {block.text}
        </Text>
      </div>
    </div>
  );
}

export function DocumentBlock({ block }: { block: DocBlock }) {
  switch (block.kind) {
    case 'p':
      return (
        <Text render="p" display="block" className={marketingClasses('text-[15px] leading-7 text-sub sm:text-base')}>
          {block.lead && <strong className={marketingClasses('font-semibold text-ink')}>{block.lead} </strong>}
          {block.text}
        </Text>
      );
    case 'subheading':
      return (
        <Text render="h3" display="block" className={marketingClasses('doc-subheading')}>
          {block.text}
        </Text>
      );
    case 'callout':
      return <DocumentCallout block={block} />;
    case 'ul':
      return (
        <ul className={marketingClasses('space-y-2.5')}>
          {block.items.map((item) => (
            <li
              key={item}
              className={marketingClasses('flex items-start gap-3 text-[15px] leading-7 text-sub sm:text-base')}
            >
              <span className={marketingClasses('mt-[11px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand')} aria-hidden />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      );
    case 'steps':
      return (
        <ol className={marketingClasses('doc-steps')}>
          {block.items.map((item) => (
            <li key={item} className={marketingClasses('doc-step')}>
              <span>{item}</span>
            </li>
          ))}
        </ol>
      );
    case 'dl':
      return (
        <dl className={marketingClasses('grid gap-3 sm:grid-cols-2')}>
          {block.items.map((item) => (
            <div
              key={item.term}
              className={marketingClasses('rounded-2xl border border-line bg-page-soft/60 px-4 py-4')}
            >
              <dt className={marketingClasses('text-[13px] font-bold uppercase tracking-wide text-brand')}>
                {item.term}
              </dt>
              <dd className={marketingClasses('mt-1.5 text-[15px] leading-7 text-sub')}>{item.desc}</dd>
            </div>
          ))}
        </dl>
      );
    case 'table':
      return (
        <div className={marketingClasses('doc-table-frame')}>
          <table className={marketingClasses('doc-table')}>
            <thead>
              <tr>
                {block.head.map((cell) => (
                  <th key={cell} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row.join('|')}>
                  {row.map((cell, i) => (
                    <td key={i}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'figure':
      // Each screenshot carries its own caption so the reader can tell it apart from the step text around it.
      return (
        <div className={marketingClasses('doc-figure')}>
          <div className={marketingClasses('doc-figure__row')}>
            {block.images.map((image) => (
              <figure
                key={image.src}
                className={marketingClasses(`doc-shot-item doc-shot-item--${image.frame ?? 'screen'}`)}
              >
                <img
                  src={image.src.startsWith('/') ? websitePath(image.src) : image.src}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className={marketingClasses(`doc-shot doc-shot--${image.frame ?? 'screen'}`)}
                />
                <figcaption className={marketingClasses('doc-figure__caption')}>{image.alt}</figcaption>
              </figure>
            ))}
          </div>
          {block.caption && <p className={marketingClasses('doc-figure__caption')}>{block.caption}</p>}
        </div>
      );
    case 'video':
      return (
        <div className={marketingClasses('doc-video')}>
          <YoutubeEmbed
            key={block.videoId}
            videoId={block.videoId}
            thumbnail={block.thumbnail}
            title={block.title}
            playLabel={block.playLabel}
          />
          <p className={marketingClasses('doc-figure__caption')}>
            {block.title}
            {block.note && ` · ${block.note}`}
          </p>
        </div>
      );
    case 'contact':
      return (
        <dl className={marketingClasses('space-y-3')}>
          {block.items.map((item) => (
            <div key={item.label} className={marketingClasses('flex flex-col gap-0.5 sm:flex-row sm:gap-3')}>
              <dt className={marketingClasses('w-24 shrink-0 text-[15px] font-semibold text-ink')}>{item.label}</dt>
              <dd className={marketingClasses('text-[15px] leading-7 text-sub')}>
                {item.href ? (
                  <LinkButton
                    noTextWrap
                    href={item.href.startsWith('/') ? websitePath(item.href) : item.href}
                    className={marketingClasses('text-brand transition-colors hover:text-brand-hover')}
                  >
                    {item.value}
                  </LinkButton>
                ) : (
                  item.value
                )}
              </dd>
            </div>
          ))}
        </dl>
      );
  }
}
