import { useCallback, useEffect, useRef, useState } from 'react';
import usePageTitle from './usePageTitle.js';
import { supabase } from '../lib/supabase.js';
import { COUNTRIES } from '../lib/countries.js';
import { accountAge } from '../lib/accountAge.js';
import { impPicture } from '../lib/wallet.js';
import './Members.css';

const COUNTRY_NAMES = Object.fromEntries(COUNTRIES.map(c => [c.code, c.name]));
const COLUMNS = ['Profile', 'Username', 'Address', 'Region', 'Account Age', 'Total Impz', 'T1 Total', 'T2 Total', 'T3 Total'];
const COUNTS = [['total', 'Total Impz'], ['t1', 'T1 Total'], ['t2', 'T2 Total'], ['t3', 'T3 Total']];

const None = ({ why }) => <span className="members__none"><span aria-hidden="true">–</span><span className="visually-hidden">{why}</span></span>;

function Member({ member }) {
  const place = member.total > 0 && member.place <= 3 ? member.place : null;
  return (
    <tr role="row" className="members__row" data-place={place}>
      <td role="cell" className="members__pic">
        {/* Their chosen Impling (18 and over only, decided in the database); otherwise the first letter of the username. */}
        {member.picture
          ? <img className="members__avatar members__avatar--imp" src={impPicture(member.picture)} alt="" loading="lazy" />
          : <span className="members__avatar" aria-hidden="true">{member.username[0].toUpperCase()}</span>}
        {place && <span className="members__place"><span className="visually-hidden">Place </span>{place}</span>}
      </td>
      <th role="rowheader" scope="row" className="members__name">{member.username}</th>
      {/* Shortened in the database: the full address never reaches this page. Hidden for 13 to 17s. */}
      <td role="cell" data-label="Address" className="members__address">{member.address ?? <None why="No wallet shown" />}</td>
      <td role="cell" data-label="Region">{COUNTRY_NAMES[member.country] ?? <None why="Not shared" />}</td>
      <td role="cell" data-label="Account Age">{accountAge(member.joined)}</td>
      {COUNTS.map(([key, label]) => (
        <td key={key} role="cell" data-label={label} className={`members__count members__count--${key}`} data-zero={member[key] === 0 || undefined}>
          {member[key] == null ? <None why="No wallet linked" /> : member[key].toLocaleString()}
        </td>
      ))}
    </tr>
  );
}

export default function Members() {
  usePageTitle('Members | Club Impz');
  const [members, setMembers] = useState([]);
  const [info, setInfo] = useState(null); // { count, synced_at } once loaded
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const started = useRef(false);

  const load = useCallback(async offset => {
    setStatus('loading');
    const { data, error } = await supabase.functions.invoke('members', { body: { offset } });
    if (error || !Array.isArray(data?.members)) return setStatus('error');
    // Someone may have moved down a page since the last one loaded: never list them twice.
    setMembers(old => {
      const seen = new Set(old.map(m => m.username));
      return [...old, ...data.members.filter(m => !seen.has(m.username))];
    });
    setInfo({ count: data.count, synced_at: data.synced_at, next: offset + data.members.length });
    setStatus('ready');
  }, []);

  useEffect(() => {
    if (started.current) return; // development mode runs effects twice
    started.current = true;
    load(0);
  }, [load]);

  const next = info?.next ?? 0;
  return (
    <div className="members">
      <header className="members__header">
        <h1>Members</h1>
        {info && <p>{info.count.toLocaleString()} {info.count === 1 ? 'member' : 'members'}, biggest Impz collections first.</p>}
      </header>

      {members.length > 0 && (
        <div className="members__frame">
          {/* Roles are written out because phones show each row as a card, which can hide the table from screen readers. */}
          <table role="table" className="members__table">
            <caption className="visually-hidden">Club Impz members and the Impz they hold</caption>
            <thead role="rowgroup">
              <tr role="row">{COLUMNS.map(name => <th key={name} role="columnheader" scope="col">{name}</th>)}</tr>
            </thead>
            <tbody role="rowgroup">{members.map(m => <Member key={m.username} member={m} />)}</tbody>
          </table>
        </div>
      )}

      <div className="members__status" role="status">
        {status === 'loading' && <p>Loading members…</p>}
        {status === 'ready' && members.length === 0 && <p>No members yet.</p>}
        {status === 'ready' && members.length > 0 && !info.synced_at && <p>Impz counts are not available right now.</p>}
        {status === 'error' && <p className="members__error">We could not load the members. Please try again.</p>}
      </div>
      {status === 'error' && <button type="button" className="members__button" onClick={() => load(next)}>Try again</button>}
      {status === 'ready' && next < info.count && <button type="button" className="members__button" onClick={() => load(next)}>Show more</button>}
    </div>
  );
}
