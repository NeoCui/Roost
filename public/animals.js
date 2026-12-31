export const ANIMALS = [
  ['bear', 'Bear'], ['bunny', 'Bunny'], ['cat', 'Cat'], ['dog', 'Dog'], ['fox', 'Fox'], ['panda', 'Panda'],
  ['lion', 'Lion'], ['monkey', 'Monkey'], ['elephant', 'Elephant'], ['giraffe', 'Giraffe'], ['koala', 'Koala'], ['penguin', 'Penguin'],
  ['pig', 'Pig'], ['frog', 'Frog'], ['turtle', 'Turtle'], ['hedgehog', 'Hedgehog'], ['bird', 'Bird'], ['dino', 'Dinosaur'],
];
const ids = ANIMALS.map(([id]) => id);

/** Anyone who hasn't picked an animal gets one by their place in the family, so nobody starts out the same. */
export const animalOf = (who) => (ids.includes(who.animal) ? who.animal : ids[(who.order ?? 0) % ids.length]);
export const freeAnimal = (family) => ids.find((id) => !family.some((p) => animalOf(p) === id)) ?? ids[0];
