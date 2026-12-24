const nothing = () => {};

/**
 * Il posto della scena 3D quando il locale non serve: sul telefono di chi gioca davanti allo schermo
 * del computer, e in tutti finché i modelli non sono pronti. Stessi comandi di PubScene, senza grafica.
 */
export class LightScene {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.handGroup = { visible: false };
    this.chamberCount = 6;
    this.hand = [];
    this.selected = [];
    this.waiting = new Set();
    this.speed = 1;
  }

  animate(onFrame) { this.timer = setInterval(onFrame, 100); }

  stop() {
    clearInterval(this.timer);
    this.clearWaiting();
  }

  setFastMode(on) { this.speed = on ? 5 : 1; }
  syncHand(cards) { this.hand = cards; }
  setSelectedCardIds(ids) { this.selected = ids; }

  /** Fino a 3 carte; il Diavolo si gioca sempre da solo. */
  toggleCardSelectionById(id) {
    const isDevil = (cardId) => this.hand.find((c) => c.id === cardId)?.type === 'DEVIL';
    if (!this.hand.some((c) => c.id === id)) return;
    if (this.selected.includes(id)) this.selected = this.selected.filter((x) => x !== id);
    else if (isDevil(id)) this.selected = [id];
    else {
      const others = this.selected.filter((x) => !isDevil(x));
      this.selected = others.length < 3 ? [...others, id] : others;
    }
    this.callbacks.onSelectionChange?.(this.selected);
  }

  after(ms, fn) {
    const timer = setTimeout(() => { this.waiting.delete(timer); fn(); }, ms / this.speed);
    this.waiting.add(timer);
  }

  clearWaiting() {
    for (const timer of this.waiting) clearTimeout(timer);
    this.waiting.clear();
  }

  clearPile() {
    this.clearWaiting();
    this.callbacks.onReveal?.(null);
  }

  clearRevealedDice() { this.callbacks.onReveal?.(null); }

  animateRevealCards(cards, onFlip) {
    this.callbacks.onReveal?.({ cards });
    cards.forEach((_, i) => this.after(450 + i * 450, () => onFlip?.()));
  }

  animateCupReveal(holderId, dice) { this.after(900, () => this.callbacks.onReveal?.({ cup: dice })); }
  animateDiceReveal(dice, face) { this.callbacks.onReveal?.({ dice, face }); }

  // stessi tempi della scena 3D: chi guarda lo schermo e chi guarda il telefono lo scoprono insieme
  animateRoulette(targetId, seatIndex, fired, onTrigger) { this.after(1900, () => onTrigger?.(fired)); }
  animatePoison(targetId, seatIndex, fatal, onDrink) { this.after(1300, () => onDrink?.(fatal)); }

  /** I fumetti escono dai ritratti dei giocatori. */
  getProjectedSeatPositions(players) {
    return players.map((player) => {
      const box = document.querySelector(`.roster [data-id="${CSS.escape(player.id)}"]`)?.getBoundingClientRect();
      return { player, x: box ? box.left + box.width / 2 : 0, y: box ? box.top + 14 : 0, visible: Boolean(box?.width) };
    });
  }
}

for (const name of [
  'setQuality', 'setLookSensitivity', 'setCosmetics', 'setCloseup', 'setViewShift', 'setMode', 'setVialCount', 'setTensionMode',
  'syncPlayers', 'syncMyDice', 'setPeekingDice', 'clearHand', 'setCanSelectCards', 'setExternalHoverCardId', 'recenterCamera', 'startRound',
  'react', 'reactRoom', 'triggerPlayerEmote', 'triggerPlayerAccuse', 'setVenue', 'syncCup', 'shakeCup', 'setRemoteLook', 'setPlayerSpeakingLevel', 'animateCardsPlayed'
]) LightScene.prototype[name] = nothing;
