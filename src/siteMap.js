// The one list of menu cards and pages. Add a page here and it gets a route and a menu link.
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
    label: 'Contact Us',
    links: [
      { label: 'Mail Us', path: '/contact/mail-us' },
      { label: 'Official Discord Server', path: '/contact/discord' },
    ],
  },
];

export const PAGES = MENU.flatMap(card => card.links);
