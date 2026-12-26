import { LINKS } from './siteLinks.js';

// The one list of menu cards and pages. Add a page here and it gets a route and a menu link.
// A link with `href` instead of `path` goes to another website (in a new tab) and has no page here.
export const MENU = [
  {
    label: 'Information',
    links: [
      { label: 'Meet the Team', path: '/info/meet-the-team' },
      { label: 'Official Links', path: '/info/official-links' },
      { label: 'FAQs', path: '/info/faqs' },
      { label: 'News', path: '/info/news' },
    ],
  },
  {
    label: 'Club Tools',
    links: [
      { label: '3D Models', path: '/tools/3d-models' },
      { label: 'Imp Customisation', path: '/tools/imp-customisation' },
      { label: 'Implingz Collection', path: '/tools/implingz-collection' },
      { label: 'Imp Coin Market', path: '/tools/imp-coin-market' },
    ],
  },
  {
    label: 'The Community',
    links: [
      { label: 'Members', path: '/community/members' },
      { label: 'Hall of Fame', path: '/community/hall-of-fame' },
      { label: 'Club Calendar', path: '/community/club-calendar' },
      { label: 'Previous Events', path: '/community/previous-events' },
    ],
  },
  {
    label: 'Stores',
    links: [
      { label: 'Official Store', path: '/stores/official-store' },
      { label: 'Imp Coin Vendor', path: '/stores/imp-coin-vendor' },
    ],
  },
  {
    label: 'Contact Us',
    links: [
      { label: 'Mail Us', path: '/contact/mail-us' },
      { label: 'Official Discord Server', href: LINKS.discord },
    ],
  },
  {
    label: 'Lore',
    links: [
      { label: 'Planet XYZ', path: '/lore/planet-xyz' },
      { label: 'Imp Races/Biomes', path: '/lore/imp-races-biomes' },
      { label: 'Imp Characters', path: '/lore/imp-characters' },
    ],
  },
];

export const PAGES = MENU.flatMap(card => card.links).filter(link => link.path);
