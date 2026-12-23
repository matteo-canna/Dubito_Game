import { GAME_MODES, GAME_PHASES } from '../../shared/constants.js';
import { h, show } from './dom.js';
import { t } from './i18n.js';
import { cardPlural } from './hudView.js';

/**
 * Partita guidata: una partita vera contro due bot facili, con un maestro di sala
 * che spiega ogni cosa la prima volta che succede.
 */
export class Tutorial {
  constructor(app) {
    this.app = app;
    this.seen = new Set();
    this.queue = [];
    this.current = null;
  }

  once(id, text) {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.queue.push(text);
    if (!this.current) this.next();
  }

  next() {
    this.current = this.queue.shift() || null;
    const { coach } = this.app.hud;
    show(coach, Boolean(this.current));
    if (!this.current) return;
    coach.replaceChildren(h('p', {}, this.current), h('button', { type: 'button', class: 'btn btn-small btn-brass', onClick: () => this.next() }, t('Ho capito')));
  }

  onState(state) {
    const me = state.players.find((p) => p.id === state.yourId);
    if (!me) return;
    if (state.gameMode === GAME_MODES.DECK) {
      this.onDeckState(state, me);
    } else if (state.gameMode === GAME_MODES.DICE) {
      this.onDiceState(state, me);
    }
  }

  onDeckState(state, me) {
    if (state.phase === GAME_PHASES.PLAYING) {
      this.once('table', t('In alto leggi la carta del giro: {cards}. Tutti giurano di giocare solo quella. Il jolly vale sempre.', { cards: cardPlural(state.tableCard) }));
      const mine = state.currentTurnId === state.yourId;
      if (mine && state.mustCallLiar) this.once('must', t('Sei l’unico con delle carte in mano: ora puoi solo dubitare.'));
      else if (mine) {
        const good = state.yourHand.filter((c) => c.type === state.tableCard || c.type === 'JOKER').length;
        this.once('play', good
          ? t('Tocca a te. Hai {n} carte giuste: toccane una, poi premi il pulsante dorato. Puoi anche mescolarci un bluff.', { n: good })
          : t('Tocca a te e non hai carte giuste: devi bluffare. Tocca una carta qualsiasi e premi il pulsante dorato.'));
        if (state.lastPlay) this.once('doubt', t('Chi ha giocato prima di te potrebbe mentire. Se non ci credi, premi «Dubito!». Se sbagli, però, il revolver tocca a te.'));
      }
    } else if (state.phase === GAME_PHASES.ROULETTE) {
      this.once('roulette', t('Chi perde il confronto preme il grilletto. I pallini accanto al ritratto contano i colpi già tentati: più ne vedi, più il prossimo è pericoloso.'));
    } else if (state.phase === GAME_PHASES.MATCH_OVER) {
      this.once('end', t('Partita finita. Ora sai tutto: prova un tavolo vero, oppure i dadi.'));
      this.app.finishTutorial();
    }
    if (!me.alive) this.once('dead', t('Sei fuori, capita. Premi «Avanti veloce» per vedere subito chi vince.'));
  }

  onDiceState(state, me) {
    if (state.phase === GAME_PHASES.PLAYING) {
      this.once('dice_own', t('Ognuno ha 5 dadi nascosti sotto il bicchiere. In basso vedi i tuoi: l’occhio ti fa coprire o sbirciare i dadi.'));
      this.once('dice_wild', t('L’uno vale come jolly e conta per qualsiasi faccia, tranne quando si punta proprio sugli uno.'));
      const mine = state.currentTurnId === state.yourId;
      if (mine) {
        if (!state.currentBid) {
          this.once('dice_open', t('Tocca a te aprire il giro. Scegli quantità e faccia pensando a tutti i dadi del tavolo, poi premi il pulsante dorato.'));
        } else {
          this.once('dice_raise', t('Tocca a te. Per alzare la puntata aumenta la quantità, oppure scegli una faccia più alta con la stessa quantità.'));
          if (state.currentBid.playerId !== state.yourId) {
            this.once('dice_doubt', t('Se pensi che al tavolo ci siano meno dadi di quelli puntati, premi «Dubito!». Si alzano i bicchieri e chi ha torto beve.'));
            this.once('dice_spoton', t('Se credi che il numero al tavolo sia identico alla puntata, premi «Esatto!». Se indovini, bevono tutti gli altri.'));
          }
        }
      }
    } else if (state.phase === GAME_PHASES.POISON) {
      this.once('dice_poison', t('Chi perde il confronto beve una fiala di veleno. Le fiale accanto al ritratto indicano quante vite restano.'));
    } else if (state.phase === GAME_PHASES.MATCH_OVER) {
      this.once('dice_end', t('Partita finita. Ora conosci anche i dadi: prova un tavolo vero, oppure le carte.'));
      this.app.finishTutorial();
    }
    if (!me.alive) this.once('dead', t('Sei fuori, capita. Premi «Avanti veloce» per vedere subito chi vince.'));
  }

  stop() {
    this.queue = [];
    this.current = null;
    show(this.app.hud.coach, false);
  }
}
