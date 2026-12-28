import { LINKS } from './siteLinks.js';

// The FAQs page, in the order shown. Edit the words freely.
// - An answer is a list of pieces joined together: plain text in quotes, or a link:
//     { text: 'OpenSea', href: 'https://…' }  another website (opens in a new tab)
//     { text: 'Club Calendar', to: '/community/club-calendar' }  a page on this site
// - `list` (optional) shows bullet points under the answer.
// - To add a question, copy a { q: …, a: [ … ] } block into a group. To add a group, copy a whole group.
export const FAQS = [
  {
    group: 'The Implingz Collection',
    questions: [
      { q: 'What is the Implingz Collection?',
        a: ['Implingz is a collection of 2,222 pixel art imps. Each one is randomly generated from a mix of hand-drawn traits.'] },
      { q: 'When was Implingz released?',
        a: ['Implingz launched in August 2026 as a free mint on OpenSea. The mint has now ended.'] },
      { q: 'What chain are Implingz on?',
        a: ['Implingz are on Robinhood Chain, which uses ETH for network fees.'] },
      { q: 'How can I get an Imp?',
        a: ['You can buy one from another holder on ', { text: 'OpenSea', href: LINKS.collection },
          '. You’ll need a crypto wallet that works with Robinhood Chain, such as MetaMask or Robinhood Wallet, and some ETH on that chain to cover the price and fees.'] },
    ],
  },
  {
    group: 'Playing in Club Impz',
    questions: [
      { q: 'What is Club Impz?',
        a: ['Club Impz is a social gaming platform built around the Implingz collection. It’s a place to play games, win prizes and make friends.'] },
      { q: 'Do I need an Imp to play?',
        a: ['No. Anyone can play inside Club Impz, and you don’t need to own an Imp. Owning one does come with extra benefits.'] },
    ],
  },
  {
    group: 'Owning an Imp',
    questions: [
      { q: 'What is the purpose of an Imp?',
        a: ['Your Imp is a collectible piece of pixel art and your character in the Club Impz world. Owning one also gives you bonuses in our games and social space.'] },
      { q: 'What bonuses do Impz give me in Club Impz?',
        a: ['Impz give you different bonuses to use in our games and social space, including:'],
        list: [
          'XP boosts, to help you level up faster',
          'In-game currency boosts, to help you earn more as you play',
          'Imp customisation, so you can style your own Imp using the traits you own and show off your collection',
        ] },
    ],
  },
  {
    group: 'Community and safety',
    questions: [
      { q: 'How do I join the community?',
        a: ['Join our ', { text: 'Discord', href: LINKS.discord }, ' to meet other members, and check the ',
          { text: 'Club Calendar', to: '/community/club-calendar' }, ' for upcoming events.'] },
      { q: 'How do I know a link is official?',
        a: ['Only use links from our ', { text: 'Official Links', to: '/info/official-links' },
          ' page. Be careful with direct messages offering mints or prizes, even if they look like they come from us.'] },
      { q: 'Is it safe to connect my wallet?',
        a: ['Yes. We only ask for a free signature to prove the wallet is yours, and we store its public address and the date you linked it. Linking a wallet is for members aged 18 and over. We’ll never ask for your recovery phrase or private key.'] },
    ],
  },
];
