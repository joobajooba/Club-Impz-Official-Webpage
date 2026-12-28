// Turns the Terms and Privacy Policy files (src/legal/*.md) into simple blocks for LegalPage.
// Only what those two files use: headings, paragraphs, bullet lists, tables, **bold** and [links](https://…).
const cells = line => line.replace(/^\|\s*|\s*\|$/g, '').split(/\s*\|\s*/);

export function parseBlocks(text) {
  return text.trim().split(/\n\s*\n/).map(block => {
    const lines = block.split('\n').map(line => line.trim());
    if (lines[0].startsWith('# ')) return { type: 'h1', text: lines[0].slice(2) };
    if (lines[0].startsWith('## ')) return { type: 'h2', text: lines[0].slice(3) };
    if (lines.every(line => line.startsWith('- '))) return { type: 'list', items: lines.map(line => line.slice(2)) };
    if (lines.every(line => line.startsWith('|'))) return { type: 'table', head: cells(lines[0]), rows: lines.slice(2).map(cells) };
    return { type: 'p', text: lines.join(' ') };
  });
}

// "a **b** [c](https://d)" -> [{ text }, { text, bold }, { text, href }]
export function parseInline(text) {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/).filter(Boolean).map(part => {
    if (part.startsWith('**')) return { text: part.slice(2, -2), bold: true };
    const link = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/.exec(part);
    return link ? { text: link[1], href: link[2] } : { text: part };
  });
}
