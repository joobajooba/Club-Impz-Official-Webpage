// Every trait in the Implingz collection, with how many of the 2,222 Impz have it.
// [name, count], in the order the filter bar shows them.
export const TRAITS = {
  Body: [
    ['Blue', 270], ['Cyan', 306], ['Diamond', 10], ['Gold', 20], ['Green', 264],
    ['Khaki', 277], ['Pink', 269], ['Purple', 267], ['Red', 252], ['Silver', 287],
  ],
  Head: [
    ['Afro', 177], ['Blonde', 189], ['Bob', 175], ['Cap', 171], ['Clown', 87],
    ['Crown', 28], ['Fez', 76], ['Geezer', 148], ['Halo', 87], ['Hawk', 181],
    ['MAYC Brim', 21], ['Sea Captain', 26], ['Slick', 165], ['Soldier', 156], ['Spiky', 153],
    ['Straw Hat', 87], ['Tiara', 159], ['None', 136],
  ],
  Eyes: [
    ['3D Glasses', 173], ['Bug-Eye', 160], ['Eye Patch', 190], ['Ghostly', 172], ['Glasses', 165],
    ['Goggles', 57], ['Gold Pupils', 169], ['Hearts', 74], ['Lazer', 26], ['Mask', 18],
    ['Monacle', 197], ['Neon Beam', 26], ['Purple Pupils', 147], ['Red Pupils', 197], ['Robo', 58],
    ['Shades', 182], ['Stars', 71], ['Tracker Blue', 79], ['Tracker Purple', 61],
  ],
  Clothing: [
    ['Armour', 108], ['Battle Armour', 99], ['Bikini', 110], ['Blue Skull Tee', 122], ['Demon Hoodie', 101],
    ['Elegant', 115], ['Gi', 126], ['Polka Dress', 103], ['Puffer', 125], ['Pyjamas', 99],
    ['Ragged Vest', 105], ['Robinhood Hoodie', 109], ['Robinhood Tee', 108], ['Skelly Tee', 108], ['Trench', 114],
    ['Vest', 109], ['Waterproof Coat', 120], ['White Tee', 102], ['Worker Vest', 111], ['None', 128],
  ],
  Back: [
    ['Angel Wings', 135], ['Bone Wings', 147], ['Cape', 23], ['Golden Wings', 18], ['Imp Wings', 124],
    ['Mechanical Wings', 155], ['Samurai', 125], ['Scythe', 116], ['Sword', 134], ['Trident', 133],
    ['None', 1112],
  ],
  Tier: [
    ['Tier 1', 1560], ['Tier 2', 558], ['Tier 3', 104],
  ],
  Background: [
    ['Obsidian', 2222],
  ],
};

// Traits visitors can tick. Everything else is greyed out until its 3D models exist.
export const OPEN_TRAITS = { Body: ['Green'] };

// BEFORE LAUNCH: set this to false. It switches off the number search, which only knows the two test numbers.
export const NUMBER_SEARCH_ON = true;
