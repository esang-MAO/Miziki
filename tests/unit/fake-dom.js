// A small page for screen tests: enough of an element to build a screen
// from, find a control in it by class or text, and tap, drag or type.
function matches(node, sel){
  if(sel.startsWith('.')) return node.className.split(' ').includes(sel.slice(1));
  return node.tag === sel;
}
export function fakeEl(tag = 'div', cls = '', text){
  const listeners = {};
  const attrs = {};
  let own = text === undefined ? '' : String(text);
  const node = {
    tag, className: cls || '', style: {}, dataset: {}, children: [], disabled: false, value: '', parent: null,
    get childNodes(){ return node.children; },
    get firstChild(){ return node.children[0] || null; },
    get nextSibling(){ const s = node.parent ? node.parent.children : []; return s[s.indexOf(node) + 1] || null; },
    get textContent(){ return own + node.children.map(c => c.textContent).join(''); },
    set textContent(v){ own = String(v); node.children = []; },
    set innerHTML(_v){ own = ''; node.children = []; },
    appendChild(c){ c.parent = node; node.children.push(c); return c; },
    replaceChildren(...kids){ own = ''; node.children = []; kids.forEach(node.appendChild); },
    insertBefore(c, ref){
      c.parent = node;
      const i = ref ? node.children.indexOf(ref) : -1;
      if(i < 0) node.children.push(c); else node.children.splice(i, 0, c);
      return c;
    },
    remove(){ if(node.parent) node.parent.children = node.parent.children.filter(c => c !== node); },
    contains(c){ return c === node || node.children.some(k => k.contains(c)); },
    setAttribute(n, v){ attrs[n] = String(v); },
    getAttribute(n){ return n in attrs ? attrs[n] : null; },
    addEventListener(type, fn){ (listeners[type] = listeners[type] || []).push(fn); },
    // runs the listeners and waits for the ones that answer later
    fire(type, e = {}){ return Promise.all((listeners[type] || []).map(fn => fn({ target: node, preventDefault(){}, ...e }))); },
    click(){ return node.disabled ? Promise.resolve([]) : node.fire('click'); },
    enter(v){ node.value = String(v); return node.fire('input'); },
    all(sel){ return node.children.flatMap(c => [...(matches(c, sel) ? [c] : []), ...c.all(sel)]); },
    querySelector(sel){ return sel.split(' ').reduce((at, s) => (at ? at.all(s)[0] || null : null), node); },
    button(label){ return node.all('button').find(b => b.textContent === label) || null; },
    getContext(){ return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }); },
  };
  node.classList = {
    add: (...c) => { node.className = [...new Set([...node.className.split(' ').filter(Boolean), ...c])].join(' '); },
    remove: (...c) => { node.className = node.className.split(' ').filter(x => !c.includes(x)).join(' '); },
    contains: c => node.className.split(' ').includes(c),
  };
  return node;
}

// The page's own fixed elements ("#eqSheetBody"), made when first asked for.
export function fakePage(){
  const byId = new Map();
  const $ = sel => { if(!byId.has(sel)) byId.set(sel, fakeEl()); return byId.get(sel); };
  globalThis.document = { createElement: tag => fakeEl(tag), getElementById: () => null, querySelector: $ };
  globalThis.window = globalThis;
  return { $, el: (tag, cls, text) => fakeEl(tag, cls, text) };
}
