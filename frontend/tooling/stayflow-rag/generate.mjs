// Renders the public Vietnamese FAQ, user guide, privacy policy and terms as the Markdown the backend chatbot searches
// (backend/src/main/resources/stayflow-rag). The console content stays the only source: edit it, then run
//   pnpm stayflow-rag:generate
// CI runs `pnpm stayflow-rag:check`, which fails until the Markdown matches.
//
// Rules the backend chunking relies on:
// - one file per document, front matter `title` and `source` (the public page path);
// - `#` document title, `##` section, `###` sub-section (guide articles), `####` stays inside its section;
// - paragraphs, lists, steps, definitions and tables become Markdown text;
// - screenshots, videos and contact cards are dropped: they hold no answerable text, and a contact e-mail in a
//   tool result is refused by the chatbot's private-data guard;
// - Vietnamese only.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';

// Console sources import their siblings without an extension, which Node does not resolve on its own.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.')) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const content = '../../app/console/src/shared';
const { vi } = await import(`${content}/landing-i18n/vi.ts`);
const { termsVi } = await import(`${content}/landing-content/legal/terms-vi.ts`);
const { privacyVi } = await import(`${content}/landing-content/legal/privacy-vi.ts`);
const { userGuideVi } = await import(`${content}/landing-content/user-guide/vi.ts`);

const RAG_DIRECTORY = new URL('../../../backend/src/main/resources/stayflow-rag/', import.meta.url);

const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function block(b) {
  switch (b.kind) {
    case 'p':
      return b.lead ? `**${b.lead}:** ${b.text}` : b.text;
    case 'subheading':
      return `#### ${b.text}`;
    case 'callout':
      return `> ${b.title ? `**${b.title}:** ` : ''}${b.text}`;
    case 'ul':
      return b.items.map((item) => `- ${item}`).join('\n');
    case 'steps':
      return b.items.map((item, index) => `${index + 1}. ${item}`).join('\n');
    case 'dl':
      return b.items.map((item) => `- **${item.term}:** ${item.desc}`).join('\n');
    case 'table':
      return [
        `| ${b.head.map(cell).join(' | ')} |`,
        `| ${b.head.map(() => '---').join(' | ')} |`,
        ...b.rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
      ].join('\n');
    default:
      return null;
  }
}

const blocks = (list) => list.map(block).filter(Boolean).join('\n\n');
const heading = (level, s) => `${'#'.repeat(level)} ${s.number ? `${s.number}. ` : ''}${s.title}`;
const front = (title, source) => `---\ntitle: ${title}\nsource: ${source}\n---\n\n# ${title}`;
const file = (parts) => `${parts.filter(Boolean).join('\n\n').trim()}\n`;

const legal = (doc, source) =>
  file([
    front(doc.meta.title, source),
    doc.meta.description,
    ...doc.sections.map((s) => `${heading(2, s)}\n\n${blocks(s.blocks)}`),
  ]);

function guide() {
  const { hub, topics } = userGuideVi;
  return file([
    front(hub.meta.title, '/huong-dan-su-dung'),
    hub.intro,
    `## ${hub.rolesTitle}\n\n${blocks([{ kind: 'table', ...hub.roles }, hub.note])}`,
    `## ${hub.glossaryTitle}\n\n${blocks([{ kind: 'dl', items: hub.glossary }])}`,
    ...Object.values(topics).flatMap((topic) => [
      `## ${topic.label}\n\n**Dành cho:** ${topic.audience}\n\n${topic.summary}`,
      ...topic.sections.map((s) => `${heading(3, s)}\n\n${blocks(s.blocks)}`),
    ]),
  ]);
}

const faq = () => file([front(vi.faq.title, '/#faq'), ...vi.faq.items.map((item) => `## ${item.q}\n\n${item.a}`)]);

const documents = {
  'cau-hoi-thuong-gap.md': faq(),
  'huong-dan-su-dung.md': guide(),
  'chinh-sach-bao-mat.md': legal(privacyVi, '/chinh-sach-bao-mat'),
  'dieu-khoan-su-dung.md': legal(termsVi, '/dieu-khoan-su-dung'),
};

await mkdir(RAG_DIRECTORY, { recursive: true });
const existing = (await readdir(RAG_DIRECTORY)).filter((name) => name.endsWith('.md'));
if (process.argv.includes('--check')) {
  const stale = [
    ...existing.filter((name) => !(name in documents)),
    ...(await Promise.all(
      Object.entries(documents).map(async ([name, text]) =>
        existing.includes(name) && (await readFile(new URL(name, RAG_DIRECTORY), 'utf8')) === text ? null : name,
      ),
    )),
  ].filter(Boolean);
  if (stale.length) throw new Error(`stayflow-rag is stale (${stale.join(', ')}); run pnpm stayflow-rag:generate`);
} else {
  // A document removed from the console must not linger as searchable text.
  for (const name of existing) if (!(name in documents)) await rm(new URL(name, RAG_DIRECTORY));
  for (const [name, text] of Object.entries(documents)) await writeFile(new URL(name, RAG_DIRECTORY), text);
}
