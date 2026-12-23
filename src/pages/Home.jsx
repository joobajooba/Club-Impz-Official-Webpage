import { useState } from 'react';
import PixelImp, { Pixels } from '../components/PixelImp/PixelImp.jsx';
import { PROPS, randomImp } from '../components/PixelImp/sprites.js';
import ScallopEdge from '../components/ScallopEdge/ScallopEdge.jsx';
import { LINKS } from '../siteLinks.js';
import usePageTitle from './usePageTitle.js';
import './Home.css';

// The same nine imps greet every visitor; the button mixes new ones.
const FIRST_IMPS = [
  { color: 'red', horns: 'tall', eyes: 'angry', mouth: 'grin', tile: 'cool' },
  { color: 'bone', horns: 'crown', eyes: 'round', mouth: 'small', tile: 'warm' },
  { color: 'blue', horns: 'curled', eyes: 'cyclops', mouth: 'fangs', tile: 'dusk' },
  { color: 'violet', horns: 'stubby', eyes: 'sleepy', mouth: 'small', tile: 'cool' },
  { color: 'orange', horns: 'curled', eyes: 'round', mouth: 'grin', tile: 'dusk' },
  { color: 'red', horns: 'crown', eyes: 'cyclops', mouth: 'small', tile: 'warm' },
  { color: 'blue', horns: 'tall', eyes: 'round', mouth: 'grin', tile: 'warm' },
  { color: 'violet', horns: 'curled', eyes: 'angry', mouth: 'fangs', tile: 'cool' },
  { color: 'bone', horns: 'stubby', eyes: 'angry', mouth: 'grin', tile: 'dusk' },
];

// Play games, win prizes, make friends: each imp is thinking about one of them.
const CLUB_IMPS = [
  { imp: FIRST_IMPS[6], thought: 'gamepad', x: 3, bubbleY: 14 },
  { imp: FIRST_IMPS[8], thought: 'trophy', x: 24, bubbleY: 11 },
  { imp: FIRST_IMPS[0], thought: 'heart', x: 45, bubbleY: 15 },
];

// Discord and OpenSea open in a new tab, so visitors keep this page.
const NEW_TAB = { target: '_blank', rel: 'noopener noreferrer' };

function ClubScene() {
  return (
    <svg className="scene pixel-corners" viewBox="0 4 64 44" shapeRendering="crispEdges" role="img"
      aria-label="Three pixel imps thinking about games, a trophy and a heart">
      {CLUB_IMPS.map(({ imp, thought, x, bubbleY }) => (
        <g key={thought}>
          <g transform={`translate(${x} 32)`}><PixelImp imp={imp} /></g>
          <g className={`scene__thought scene__thought--${thought}`}>
            <g transform={`translate(${x + 1} ${bubbleY})`}>
              <path className="scene__bubble" d="M1 0H13V1H14V11H13V12H8V14H6V12H1V11H0V1H1Z" />
              <g transform={`translate(2.5 ${(12 - PROPS[thought].length) / 2})`}><Pixels rows={PROPS[thought]} /></g>
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}

function TraitMixer() {
  const [imps, setImps] = useState(FIRST_IMPS);
  return (
    <div className="mixer">
      <div className="mixer__grid" role="img" aria-label="Nine pixel imps with different colours, horns, eyes and mouths">
        {imps.map((imp, index) => (
          <svg key={index} className={`mixer__tile mixer__tile--${imp.tile} pixel-corners`} viewBox="-2 -2 20 18" shapeRendering="crispEdges">
            <PixelImp imp={imp} />
          </svg>
        ))}
      </div>
      <div className="mixer__bar">
        <button type="button" className="button button--dark pixel-corners" onClick={() => setImps(imps.map(randomImp))}>
          Mix the traits
        </button>
        <p className="mixer__note">These imps are just for fun. The real ones live on OpenSea.</p>
      </div>
    </div>
  );
}

export default function Home() {
  usePageTitle('Club Impz');
  return (
    <div className="home">
      <section className="hero">
        <div className="hero__inner">
          <h1 className="hero__title">Club <br />Impz</h1>
          <div className="hero__buttons">
            <a className="button button--light pixel-corners" href={LINKS.play}>Start Playing</a>
            <a className="button button--dark pixel-corners" href={LINKS.discord} {...NEW_TAB}>Join the Community</a>
            <a className="button button--dark pixel-corners" href={LINKS.collection} {...NEW_TAB}>View Collection</a>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="about-title">
        <ScallopEdge />
        <div className="section__inner">
          <ClubScene />
          <div className="section__text">
            <h2 id="about-title">What is Club Impz?</h2>
            <p>
              Club Impz is building a social gaming platform for the Implingz collection. It’s a place for
              the community to grow, with fun games to play, prizes to win and friends to make along the way.
            </p>
            <a className="button button--brand pixel-corners" href={LINKS.discord} {...NEW_TAB}>Join the Community</a>
          </div>
        </div>
      </section>

      <section className="section section--band" aria-labelledby="collection-title">
        <ScallopEdge />
        <div className="section__inner section__inner--flipped">
          <TraitMixer />
          <div className="section__text">
            <h2 id="collection-title">The Imp Collection</h2>
            <p>
              Meet the Implingz: 2,222 imps, each randomly generated from a wide mix of traits and first
              brought to life as pixel art. The collection launched as a free mint on Robinhood Chain
              through OpenSea.
            </p>
            <a className="button button--brand pixel-corners" href={LINKS.collection} {...NEW_TAB}>View Collection</a>
          </div>
        </div>
      </section>
    </div>
  );
}
