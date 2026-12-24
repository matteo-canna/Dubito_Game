/**
 * La classifica della serata: i punti di chi gioca, partita dopo partita, finché la stanza resta aperta.
 * Contano solo le persone; i bot possono togliere punti a tutti ma non ne prendono.
 */
export const EVENING_POINTS = { win: 3, second: 1, finalFactor: 2 };

const TITLES = [
  { id: 'BLUFF', value: (r) => r.bluffsKept },
  { id: 'NOSE', value: (r) => r.goodCalls },
  { id: 'LIVES', value: (r) => r.survived }
];
const TITLE_MIN = 2;
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export class Evening {
  constructor() {
    this.reset();
  }

  reset() {
    this.rows = [];
    this.matches = 0;
    this.lastMatch = null;
  }

  /** Chi esce e rientra riceve un posto nuovo: con lo stesso nome ritrova i suoi punti. */
  rowFor(player, isHere) {
    const known = this.rows.find((r) => r.id === player.id)
      || this.rows.find((r) => !isHere(r.id) && sameName(r.name, player.name));
    if (known) return Object.assign(known, { id: player.id, name: player.name, characterId: player.characterId, variantIndex: player.variantIndex ?? 0 });
    const row = {
      id: player.id, name: player.name, characterId: player.characterId, variantIndex: player.variantIndex ?? 0,
      points: 0, wins: 0, played: 0, gained: 0, bluffsKept: 0, goodCalls: 0, survived: 0
    };
    this.rows.push(row);
    return row;
  }

  /** Un tavolo ha finito. matchNo è lo stesso per i tavoli che giocano insieme. */
  record({ players, winnerId, winnerTeam = null, isFinal = false, matchNo, isHere = () => true }) {
    if (matchNo !== this.lastMatch) {
      this.lastMatch = matchNo;
      this.matches += 1;
      for (const r of this.rows) r.gained = 0;
    }
    const factor = isFinal ? EVENING_POINTS.finalFactor : 1;
    const won = (p) => (winnerTeam === null ? p.id === winnerId : p.team === winnerTeam);
    const lastOut = Math.max(0, ...players.filter((p) => !won(p)).map((p) => p.stats.outRound ?? 0));
    for (const p of players) {
      if (p.isBot) continue;
      const row = this.rowFor(p, isHere);
      const second = winnerTeam === null && !won(p) && lastOut > 0 && p.stats.outRound === lastOut;
      const points = (won(p) ? EVENING_POINTS.win : second ? EVENING_POINTS.second : 0) * factor;
      row.points += points;
      row.gained += points;
      row.wins += won(p) ? 1 : 0;
      row.played += 1;
      row.bluffsKept += Math.max(0, p.stats.bluffs - p.stats.caught);
      row.goodCalls += p.stats.goodCalls;
      row.survived += Math.max(0, p.stats.risks - (p.alive ? 0 : 1));
    }
  }

  view(isHere) {
    if (!this.rows.length) return null;
    const rows = this.rows
      .map(({ id, name, characterId, variantIndex, points, wins, played, gained }) => ({ id, name, characterId, variantIndex, points, wins, played, gained, here: isHere(id) }))
      .sort((a, b) => b.points - a.points || b.wins - a.wins || a.played - b.played || a.name.localeCompare(b.name));
    let place = 0;
    rows.forEach((r, i) => {
      const above = rows[i - 1];
      if (!above || above.points !== r.points || above.wins !== r.wins) place = i + 1;
      r.place = place;
    });
    const titles = TITLES.map(({ id, value }) => {
      const best = Math.max(...this.rows.map(value));
      const names = this.rows.filter((r) => value(r) === best).map((r) => r.name);
      return best >= TITLE_MIN && names.length <= 2 ? { id, names, value: best } : null;
    }).filter(Boolean);
    return { matches: this.matches, rows, titles };
  }
}
