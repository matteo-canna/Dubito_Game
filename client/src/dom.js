/** Costruttore DOM: il testo passa sempre da nodi di testo, mai da innerHTML. */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style') for (const [k, v] of Object.entries(value)) node.style.setProperty(k, v);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key in node && !key.startsWith('aria') && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function setText(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

export function show(node, visible) {
  if (node) node.hidden = !visible;
}

/** Telefono in verticale o in orizzontale: si gioca con le dita e lo spazio è poco. */
export const isPhone = () => window.matchMedia('(pointer: coarse) and (max-width: 760px), (pointer: coarse) and (max-height: 500px)').matches;

// Icone a tratto unico, disegnate sulla stessa griglia 24×24.
const ICONS = {
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  micOff: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6M4 3l16 18',
  chat: 'M4 5h16v11H11l-4 4v-4H4z',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  musicOff: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM3 3l18 18',
  gear: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2',
  close: 'M5 5l14 14M19 5L5 19',
  back: 'M15 5l-7 7 7 7',
  invite: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  eyeOff: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM4 4l16 16',
  center: 'M12 4v4M12 16v4M4 12h4M16 12h4M12 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
  forward: 'M4 6l7 6-7 6zM12 6l7 6-7 6z',
  book: 'M4 5c3-1 6-1 8 1 2-2 5-2 8-1v13c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v13',
  person: 'M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c1-5 4-7 8-7s7 2 8 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  remove: 'M5 12h14',
  add: 'M12 5v14M5 12h14',
  check: 'M4 12l5 5L20 6',
  fist: 'M6 11V8a2 2 0 0 1 4 0V7a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v5c0 4-2 7-6 7s-7-2-7-6v-2a2 2 0 0 1 4 0v2',
  point: 'M8 12V5a1.7 1.7 0 0 1 3.4 0v5M11.400 10a1.700 1.700 0 0 1 3.400 0M14.800 10.500a1.700 1.700 0 0 1 3.200 1V15c0 3-2 5-5.500 5-3 0-4-1-6.500-5l-1.200-2c-.6-1.600 1.200-2.400 2.200-1.200L8 13',
  laugh: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM7 13h10c0 3-2 5-5 5s-5-2-5-5zM8 9l2 1M16 9l-2 1',
  sweat: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8 16c1-1.500 2-1.500 4 0s3 1.500 4 0M9 10h.01M15 10h.01M18.500 4c1 1.500 1.500 2 1.500 3a1.500 1.500 0 0 1-3 0c0-1 .5-1.500 1.500-3z'
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name] || ICONS.more);
  svg.append(path);
  return svg;
}

export function iconButton(name, label, onClick, extra = {}) {
  return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onClick, ...extra }, icon(name));
}

const base = import.meta.env?.BASE_URL || './';
export function portrait(characterId, { variant = null, alt = '' } = {}) {
  const img = h('img', { src: `${base}portraits/${characterId}.webp`, alt, draggable: 'false', width: '320', height: '320' });
  return h('span', { class: 'portrait', style: variant ? { '--ring': variant } : null }, img);
}

/** Gruppo di opzioni a scelta singola (radiogroup con frecce da tastiera). */
export function choice(label, options, value, onPick, { disabled = false, className = '' } = {}) {
  const buttons = options.map((o) => h('button', {
    type: 'button',
    role: 'radio',
    class: 'choice-opt',
    'aria-checked': String(o.value === value),
    tabindex: o.value === value ? '0' : '-1',
    disabled,
    title: o.hint || null,
    onClick: () => o.value !== value && onPick(o.value)
  }, o.node || o.label));
  return h('div', {
    role: 'radiogroup',
    'aria-label': label,
    class: `choice ${className}`,
    onKeydown: (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const at = buttons.indexOf(document.activeElement);
      const next = buttons[(at + step + buttons.length) % buttons.length];
      next.focus();
      next.click();
    }
  }, buttons);
}

export function toggle(label, checked, onChange, { hint = '', disabled = false } = {}) {
  return h('label', { class: 'toggle' },
    h('span', { class: 'toggle-text' }, label, hint && h('small', {}, hint)),
    h('input', { type: 'checkbox', role: 'switch', checked, disabled, onChange: (e) => onChange(e.target.checked) }),
    h('span', { class: 'toggle-knob', 'aria-hidden': 'true' })
  );
}

export function field(label, control, hint = '') {
  return h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint && h('small', { class: 'field-hint' }, hint));
}
