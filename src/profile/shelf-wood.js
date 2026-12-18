// PS10 (docs/50_PROFILE_SIDES.md): the shelf wood. PS9 made the shelving
// one oak in every room; since PS10 it's a choice of three woods, free,
// picked in the Room colour sheet under the colours. Oak stays the
// default, so a profile that never picks looks as it did. Saved as
// S.shelfWood (in prefs, so it follows the account) and published as
// profiles.shelf_wood (migration 031) so friends see your shelf in your
// wood.
//
// 18-storefront.css holds each wood's colours as --shelf-* tokens under
// [data-wood]; they're listed here so a test can hold the two in step.

export const SHELF_WOODS = [
  {id: 'maple', label: 'Maple', top: '#E9CB9C', base: '#D4AE7A', lo: '#C29A63'},
  {id: 'oak', label: 'Oak', top: '#D7AE73', base: '#B8894F', lo: '#9F7340'},
  {id: 'walnut', label: 'Walnut', top: '#8A6242', base: '#6A4630', lo: '#563826'},
];

export const SHELF_WOOD_IDS = SHELF_WOODS.map(w => w.id);

export function shelfWoodInfo(id){
  return SHELF_WOODS.find(w => w.id === id) || SHELF_WOODS[1];
}

// A friend's shelf in the wood they published; nothing published, or an id
// this build doesn't know, reads as oak.
export function friendShelfWood(published){
  return shelfWoodInfo(published).id;
}
