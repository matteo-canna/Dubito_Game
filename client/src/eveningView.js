import { CHARACTER_VARIANTS } from '../../shared/constants.js';
import { h, portrait } from './dom.js';
import { t } from './i18n.js';
import { confirmModal } from './panels.js';

const ring = (p) => ({ variant: CHARACTER_VARIANTS[(p.variantIndex || 0) % CHARACTER_VARIANTS.length].badgeColor });

const TITLES = {
  BLUFF: { label: 'Faccia di bronzo', text: 'bugie passate lisce: {n}' },
  NOSE: { label: 'Fiuto', text: 'bugie smascherate: {n}' },
  LIVES: { label: 'Sette vite', text: 'rischi corsi: {n}' }
};

/** Serve almeno un avversario in carne e ossa: contro i soli bot la classifica non dice nulla. */
export const hasEvening = (state) => Boolean(state.evening && state.evening.rows.length > 1);

/** La classifica della serata, uguale a fine partita e in sala. */
export function eveningBoard(state) {
  const { rows, titles, matches } = state.evening;
  return h('section', { class: 'evening', 'aria-label': t('Classifica della serata') },
    h('ol', { class: `standings ${rows.length > 6 ? 'is-long' : ''}` }, rows.map((r) => h('li', { class: [r.place === 1 && r.points > 0 && 'is-first', r.id === state.yourId && 'is-you', !r.here && 'is-away'].filter(Boolean).join(' ') },
      h('b', { class: 'place' }, String(r.place)),
      portrait(r.characterId, ring(r)),
      h('span', { class: 'who' }, h('strong', {}, r.name), h('small', {}, r.here ? t(r.wins === 1 ? '{wins} vinta su {n}' : '{wins} vinte su {n}', { wins: r.wins, n: r.played }) : t('è andato via'))),
      r.gained > 0 && h('span', { class: 'gain' }, `+${r.gained}`),
      h('span', { class: 'points', 'aria-label': t('{n} punti', { n: r.points }) }, String(r.points))))),
    titles.length > 0 && h('ul', { class: 'honours' }, titles.map((x) => h('li', {}, h('strong', {}, t(TITLES[x.id].label)), h('span', {}, x.names.join(', ')), h('small', {}, t(TITLES[x.id].text, { n: x.value }))))),
    h('p', { class: 'muted' }, t('Partite giocate: {n}. Vincere vale 3 punti, arrivare secondi 1, la finale il doppio.', { n: matches })));
}

export const askResetEvening = (send) => confirmModal(t('Azzerare la classifica?'), t('I punti della serata ripartono da zero per tutti.'), t('Azzera classifica'), () => send('room:resetEvening'));

/** Il tabellone: i tavoli a sinistra, la finale a destra. */
export function bracketView(state) {
  const { tables, championId } = state.bracket;
  const winners = tables.map((tb) => tb.players.find((p) => p.id === tb.winnerId));
  return h('section', { class: 'bracket', 'aria-label': t('Tabellone del torneo') },
    h('ol', { class: 'heats' }, tables.map((tb, i) => h('li', {},
      h('small', {}, t('Tavolo {n}', { n: i + 1 })),
      h('span', { class: 'heat-faces' }, tb.players.map((p) => h('span', { class: tb.winnerId && p.id !== tb.winnerId ? 'is-out' : '', title: p.name }, portrait(p.characterId, ring(p))))),
      h('strong', {}, winners[i]?.name || t('si gioca'))))),
    h('div', { class: 'grand-final' },
      h('small', {}, t('Finale')),
      h('ul', {}, winners.map((p) => h('li', { class: !p ? 'is-open' : championId === p.id ? 'is-champion' : championId ? 'is-out' : '' },
        p ? portrait(p.characterId, ring(p)) : h('span', { class: 'portrait' }), h('span', {}, p?.name || '?'))))));
}
