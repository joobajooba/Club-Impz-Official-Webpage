import usePageTitle from './usePageTitle.js';
import { TEAM } from '../team.js';
import xLogoWhite from '../assets/logos/x-logo-white.svg';
import xLogoBlack from '../assets/logos/x-logo-black.svg';
import './MeetTheTeam.css';

export default function MeetTheTeam() {
  usePageTitle('Meet the Team | Club Impz');

  return (
    <div className="team-page">
      <h1 className="team-page__title">Meet the Team</h1>
      <p className="team-page__intro">The people behind Club Impz.</p>

      <ul className="team-page__list">
        {TEAM.map(member => (
          // The accent is set through the DOM, which the security policy allows.
          <li key={member.name} className="team-card" style={{ '--accent': `var(${member.accent})` }}>
            <article className="team-card__inner" aria-labelledby={`team-${member.name}`}>
              <div className="team-card__person">
                <img className="team-card__picture" src={member.picture} alt={`${member.name}'s imp`} width="640" height="640" draggable="false" />
                <div className="team-card__who">
                  <p className="team-card__name">{member.name}</p>
                  <p className="team-card__role">{member.role}</p>
                  {member.x && (
                    <a className="team-card__x" href={`https://x.com/${encodeURIComponent(member.x)}`} target="_blank" rel="noopener noreferrer">
                      <img className="team-card__x-logo team-card__x-logo--dark-theme" src={xLogoWhite} alt="" />
                      <img className="team-card__x-logo team-card__x-logo--light-theme" src={xLogoBlack} alt="" />
                      <span className="visually-hidden">{member.name} on X (opens in a new tab)</span>
                    </a>
                  )}
                </div>
              </div>
              <div className="team-card__about">
                <p className="team-card__label">Team Club Impz</p>
                <h2 id={`team-${member.name}`} className="team-card__heading">Meet {member.name}</h2>
                <p className="team-card__intro">{member.intro}</p>
              </div>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
