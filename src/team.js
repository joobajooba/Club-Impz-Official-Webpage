import j00ba from './assets/team/j00ba.png';
import jonnyd from './assets/team/jonnyd.png';
import cha from './assets/team/cha.png';

// The Meet the Team page, in order. To add someone:
//   1. Put a 640 x 640 PNG of their imp in src/assets/team/ and import it above.
//   2. Add a line below. `accent` is a colour from src/styles/variables.css (the --team-accent-* ones).
//      `x` is their X username without the @; leave it out and no X button is shown.
//   { name: 'Name', role: 'Role', picture: name, intro: 'One sentence about them.', accent: '--team-accent-red', x: 'username' },
export const TEAM = [
  { name: 'J00BA', role: 'Project Founder', picture: j00ba, accent: '--team-accent-red',
    intro: 'J00BA founded Club Impz and leads the project, setting its direction and deciding what comes next.' },
  { name: 'jonnyD', role: 'Community Manager', picture: jonnyd, accent: '--team-accent-violet',
    intro: 'jonnyD looks after the Club Impz community, welcoming new members and keeping everyone connected.' },
  { name: 'CHA', role: 'Modelling', picture: cha, accent: '--team-accent-gold',
    intro: 'CHA handles the modelling for Club Impz, helping bring the imps to life.' },
];
