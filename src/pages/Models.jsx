import { lazy, Suspense, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, Search01Icon } from '@hugeicons/core-free-icons';
import usePageTitle from './usePageTitle.js';
import { NUMBER_SEARCH_ON, OPEN_TRAITS, TRAITS } from '../lib/impTraits.js';
import { findModels } from '../lib/impModels.js';
import './Models.css';

// The 3D code is large, so it only downloads when someone opens this page.
const ModelViewer = lazy(() => import('../components/ModelViewer/ModelViewer.jsx'));

function TraitGroup({ group, picked, onToggle }) {
  return (
    <details className="models__group" open={group === 'Body'}>
      <summary>
        {group}
        <span className="models__group-size">{TRAITS[group].length}</span>
        <HugeiconsIcon icon={ArrowDown01Icon} size={18} aria-hidden="true" />
      </summary>
      <ul>
        {TRAITS[group].map(([name, count]) => {
          const open = OPEN_TRAITS[group]?.includes(name) ?? false;
          return (
            <li key={name}>
              <label className="models__trait" data-off={!open || undefined}>
                <input type="checkbox" disabled={!open} checked={picked.includes(name)} onChange={() => onToggle(group, name)} />
                <span>{name}</span>
                <span className="models__count">{count.toLocaleString()}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export default function Models() {
  usePageTitle('3D Models | Club Impz');
  const [number, setNumber] = useState('');
  const [picked, setPicked] = useState({}); // { Body: ['Green'] }
  const [traitsOpen, setTraitsOpen] = useState(false); // phones only: wider screens always show the traits

  const toggle = (group, name) => setPicked(old => {
    const names = old[group] ?? [];
    return { ...old, [group]: names.includes(name) ? names.filter(n => n !== name) : [...names, name] };
  });
  const pickedCount = Object.values(picked).flat().length;
  const clear = () => { setNumber(''); setPicked({}); };
  const model = findModels(number, picked)[0];

  return (
    <div className="models">
      <aside className="models__filters" aria-label="Filters">
        <h1>3D Models</h1>
        <label className="models__label" htmlFor="imp-number">Imp generation number</label>
        <div className="models__search">
          <HugeiconsIcon icon={Search01Icon} size={18} aria-hidden="true" />
          <input
            id="imp-number" type="text" inputMode="numeric" autoComplete="off" maxLength={4}
            placeholder={NUMBER_SEARCH_ON ? 'Type 1 or 2' : 'Coming soon'} disabled={!NUMBER_SEARCH_ON}
            value={number} onChange={event => setNumber(event.target.value.replace(/\D/g, ''))}
          />
        </div>

        <div className="models__traits-head">
          <h2>Traits</h2>
          {(number !== '' || pickedCount > 0) && <button type="button" className="models__clear" onClick={clear}>Clear all</button>}
          <button type="button" className="models__toggle" aria-expanded={traitsOpen} aria-controls="imp-traits" onClick={() => setTraitsOpen(open => !open)}>
            {traitsOpen ? 'Hide' : 'Show'}<span className="visually-hidden"> traits</span>
          </button>
        </div>
        <div id="imp-traits" className="models__traits" data-open={traitsOpen || undefined}>
          {Object.keys(TRAITS).map(group => <TraitGroup key={group} group={group} picked={picked[group] ?? []} onToggle={toggle} />)}
        </div>
      </aside>

      <section className="models__stage" aria-label="3D model">
        {model
          ? <Suspense fallback={<p className="models__empty">Loading 3D model…</p>}><ModelViewer file={model.file} alt={model.alt} /></Suspense>
          : <p className="models__empty" role="status">No 3D model matches these filters yet.</p>}
      </section>
    </div>
  );
}
