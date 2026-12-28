import usePageTitle from './usePageTitle.js';
import { parseBlocks, parseInline } from '../lib/legalText.js';
import './LegalPage.css';

const Inline = ({ text }) => parseInline(text).map((part, i) => {
  if (part.href) return <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>;
  if (part.bold) return <strong key={i}>{part.text}</strong>;
  return part.text;
});

function Block({ block }) {
  switch (block.type) {
    case 'h1': return <h1>{block.text}</h1>;
    case 'h2': return <h2>{block.text}</h2>;
    case 'list': return <ul>{block.items.map((item, i) => <li key={i}><Inline text={item} /></li>)}</ul>;
    case 'table': return (
      // The roles keep it a table for screen readers when phones show each row as a card.
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">{block.head.map(cell => <th key={cell} role="columnheader" scope="col">{cell}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {block.rows.map((row, i) => (
            <tr key={i} role="row">
              {row.map((cell, j) => <td key={j} role="cell" data-label={block.head[j]}><Inline text={cell} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    );
    default: return <p><Inline text={block.text} /></p>;
  }
}

// Terms and Privacy Policy. The wording lives in src/legal/. When it changes, see src/lib/terms.js.
export default function LegalPage({ title, text }) {
  usePageTitle(`${title} | Club Impz`);
  return <article className="legal-page">{parseBlocks(text).map((block, i) => <Block key={i} block={block} />)}</article>;
}
