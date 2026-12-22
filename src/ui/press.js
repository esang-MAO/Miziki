// A row's own words as its button, for lists where the whole row takes the
// tap: a keyboard and a screen reader reach `node`, and Enter or Space
// sends the same click the row already listens for. The row itself can't be
// the button, since it holds others (its ⋯).
export function pressable(node, label, checked){
  node.setAttribute('role', checked === undefined ? 'button' : 'checkbox');
  if(checked !== undefined) node.setAttribute('aria-checked', String(checked));
  if(label) node.setAttribute('aria-label', label);
  node.tabIndex = 0;
  node.addEventListener('keydown', e => {
    if(e.target !== node || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    node.click();
  });
  return node;
}
