// The part of Markdown the shop's pages use, turned into HTML: headings, paragraphs, lists, tables, rules, links, bold,
// italic and code. HTML comments are left out, and everything else is shown as text: no raw HTML passes through.

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function safeHref(href: string): string | null {
  const value = href.trim();
  if (/^(https?:|mailto:|tel:)/i.test(value) || value.startsWith('/') || value.startsWith('#')) return value;
  return null;
}

export function inline(text: string): string {
  const parts: string[] = [];
  let rest = text;
  const pattern = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|_([^_]+)_/;
  while (rest.length) {
    const match = pattern.exec(rest);
    if (!match) {
      parts.push(escape(rest));
      break;
    }
    parts.push(escape(rest.slice(0, match.index)));
    if (match[1] !== undefined) parts.push(`<code>${escape(match[1])}</code>`);
    else if (match[2] !== undefined) {
      const href = safeHref(match[3]);
      const external = href !== null && /^https?:/i.test(href);
      parts.push(href === null ? escape(match[2]) : `<a href="${escape(href)}"${external ? ' rel="noopener noreferrer"' : ''}>${inline(match[2])}</a>`);
    } else if (match[4] !== undefined || match[5] !== undefined) parts.push(`<strong>${inline(match[4] ?? match[5])}</strong>`);
    else parts.push(`<em>${inline(match[6] ?? match[7])}</em>`);
    rest = rest.slice(match.index + match[0].length);
  }
  return parts.join('');
}

function cells(line: string): string[] {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

export type Rendered = { title: string; html: string };

export function renderMarkdown(source: string): Rendered {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let title = '';
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
      continue;
    }
    // A comment, such as the example content's placeholder marker, is not shown.
    if (line.trim().startsWith('<!--')) {
      while (index < lines.length && !lines[index].includes('-->')) index++;
      index++;
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      if (level === 1 && !title) title = heading[2].trim();
      else out.push(`<h${level}>${inline(heading[2].trim())}</h${level}>`);
      index++;
      continue;
    }
    if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      out.push('<hr>');
      index++;
      continue;
    }
    if (line.trim().startsWith('|') && index + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[index + 1])) {
      const head = cells(line);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim().startsWith('|')) rows.push(cells(lines[index++]));
      out.push(`<table><thead><tr>${head.map((cell) => `<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${rows
        .map((row) => `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`);
      continue;
    }
    const bullet = /^\s*[-*]\s+/;
    const numbered = /^\s*\d+[.)]\s+/;
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = numbered.test(line);
      const marker = ordered ? numbered : bullet;
      const items: string[] = [];
      while (index < lines.length && marker.test(lines[index])) items.push(lines[index++].replace(marker, ''));
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((item) => `<li>${inline(item.trim())}</li>`).join('')}</${tag}>`);
      continue;
    }
    const paragraph: string[] = [];
    while (index < lines.length && lines[index].trim() && !/^(#{1,4})\s/.test(lines[index]) && !bullet.test(lines[index]) && !numbered.test(lines[index]) && !lines[index].trim().startsWith('|')) {
      paragraph.push(lines[index++].trim());
    }
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  return { title, html: out.join('\n') };
}
