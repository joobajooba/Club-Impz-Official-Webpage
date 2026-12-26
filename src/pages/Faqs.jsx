import { useId, useState } from 'react';
import { Link } from 'react-router';
import usePageTitle from './usePageTitle.js';
import { FAQS } from '../faqs.js';
import './Faqs.css';

// One piece of an answer: text, a link to another site (new tab), or a link to a page here (no reload).
function Piece({ piece }) {
  if (typeof piece === 'string') return piece;
  if (piece.to) return <Link className="faq__link" to={piece.to}>{piece.text}</Link>;
  return (
    <a className="faq__link" href={piece.href} target="_blank" rel="noopener noreferrer">
      {piece.text}<span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

function Question({ item }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="faq">
      <h3 className="faq__heading">
        <button type="button" className="faq__question" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          <span>{item.q}</span>
          <svg className="faq__arrow" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </h3>
      <div id={id} className="faq__answer" hidden={!open}>
        <p>{item.a.map((piece, i) => <Piece key={i} piece={piece} />)}</p>
        {item.list && <ul>{item.list.map(line => <li key={line}>{line}</li>)}</ul>}
      </div>
    </li>
  );
}

export default function Faqs() {
  usePageTitle('FAQs | Club Impz');
  return (
    <div className="faq-page">
      <h1 className="faq-page__title">FAQs</h1>
      <p className="faq-page__intro">Quick answers about Implingz and Club Impz.</p>
      {FAQS.map((group, n) => (
        <section key={group.group} className="faq-group" aria-labelledby={`faq-group-${n}`}>
          <h2 id={`faq-group-${n}`} className="faq-group__title">{group.group}</h2>
          <ul className="faq-group__list">
            {group.questions.map(item => <Question key={item.q} item={item} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
