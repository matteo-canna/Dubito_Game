import { createGameSocket, LocalSocketClient } from './localSocket.js';

const SEAT_KEY = 'dubito_seat';

/**
 * Collegamento al tavolo: server Socket.IO oppure motore nel browser.
 * Se la linea cade, riprende il posto con il gettone ricevuto entrando nella stanza.
 */
export class Net {
  constructor({ onStatus, onLost }) {
    this.onStatus = onStatus; // 'online' | 'offline' | 'resuming'
    this.onLost = onLost; // il tavolo non esiste più
    this.handlers = [];
    this.remote = createGameSocket();
    this.local = this.remote.isLocalEngine ? this.remote : null;
    this.active = this.remote;
    this.token = this.readToken();
    if (this.remote.isLocalEngine) return;
    this.remote.on('connect', () => this.resume());
    this.remote.on('disconnect', () => this.active === this.remote && this.onStatus(this.token ? 'resuming' : 'offline'));
    this.remote.on('connect_error', () => this.active === this.remote && this.onStatus(this.token ? 'resuming' : 'offline'));
  }

  get isLocal() { return this.active === this.local; }
  get hasServer() { return !this.remote.isLocalEngine; }
  get online() { return this.isLocal || this.remote.connected; }

  readToken() {
    try { return sessionStorage.getItem(SEAT_KEY); } catch { return null; }
  }

  setToken(token) {
    this.token = token || null;
    try {
      if (token) sessionStorage.setItem(SEAT_KEY, token);
      else sessionStorage.removeItem(SEAT_KEY);
    } catch { /* memoria bloccata: niente ripresa dopo un ricaricamento */ }
  }

  resume() {
    if (this.active !== this.remote || !this.token) {
      this.onStatus('online');
      return;
    }
    this.remote.emit('room:resume', { token: this.token }, (res) => {
      this.onStatus('online');
      if (res?.ok) return;
      this.setToken(null);
      this.onLost();
    });
  }

  attach(socket) {
    for (const [event, fn] of this.handlers) socket.on(event, (...args) => this.active === socket && fn(...args));
  }

  on(event, fn) {
    this.handlers.push([event, fn]);
    const sockets = new Set([this.remote, this.local].filter(Boolean));
    for (const socket of sockets) socket.on(event, (...args) => this.active === socket && fn(...args));
  }

  /** Passa al motore nel browser: allenamento guidato, o partita coi bot quando il server non risponde. */
  goLocal() {
    if (!this.local) {
      this.local = new LocalSocketClient();
      this.attach(this.local);
    }
    this.active = this.local;
  }

  goRemote() {
    this.active = this.remote;
    if (this.hasServer) this.onStatus(this.remote.connected ? 'online' : 'offline');
  }

  emit(event, payload) {
    this.active.emit(event, payload);
  }

  /** Invia e aspetta la risposta; se la linea è muta, dopo 8 secondi risponde con un errore. */
  ask(event, payload = {}) {
    return new Promise((resolve) => {
      if (!this.online) {
        resolve({ ok: false, error: 'Il server non risponde. Controlla la connessione.' });
        return;
      }
      const timer = setTimeout(() => resolve({ ok: false, error: 'Il server non risponde. Controlla la connessione.' }), 8000);
      this.active.emit(event, payload, (res) => {
        clearTimeout(timer);
        resolve(res || { ok: false, error: 'Dati non validi.' });
      });
    });
  }

  /** Entra in una stanza (crea, unisciti, solitaria…) e conserva il gettone del posto. */
  async enter(event, payload) {
    const res = await this.ask(event, { ...payload, resumable: true });
    if (res.ok && res.token && !this.isLocal) this.setToken(res.token);
    return res;
  }

  leave() {
    this.active.emit('room:leave');
    this.setToken(null);
    if (this.active !== this.remote) this.goRemote();
  }
}
