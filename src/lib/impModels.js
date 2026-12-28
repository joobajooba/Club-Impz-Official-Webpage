import greenImp from '../assets/models/green_imp.glb?url';
import fireCapImp from '../assets/models/fire_cap_imp.glb?url';

// The 3D models we have so far. Add a new one here and the filters can find it.
// "number" is a test number for the search box, not the Imp's real number in the collection.
export const MODELS = [
  { number: 1, file: greenImp, alt: 'Green Imp with cream horns and purple eyes', traits: { Body: 'Green' } },
  { number: 2, file: fireCapImp, alt: 'Pink Imp with a flaming orange cap, 3D glasses and silver chest armour', traits: { Body: 'Pink' } },
];

// picked: { Body: ['Green'], … }. Like OpenSea: any of the ticks within a group, and every group must match.
export const findModels = (number, picked) => MODELS.filter(model =>
  (number === '' || model.number === Number(number)) &&
  Object.entries(picked).every(([group, names]) => names.length === 0 || names.includes(model.traits[group])));
