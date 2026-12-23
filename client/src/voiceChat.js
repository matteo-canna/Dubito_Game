/**
 * Voce tra i giocatori: WebRTC da persona a persona, con la voce che arriva dal posto a sedere.
 * Chi accende il microfono apre il collegamento verso tutti gli umani della stanza; chi ascolta
 * soltanto risponde. Se due persone chiamano insieme, cede quella con l'id più alto.
 */
const DEFAULT_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

export class SpatialVoiceChat {
  constructor(net, soundEngine) {
    this.net = net;
    this.soundEngine = soundEngine;
    this.iceServers = DEFAULT_ICE;
    this.localStream = null;
    this.localMeter = null;
    this.enabled = false;
    this.muted = true;
    this.volume = 1;
    this.myId = null;
    this.peers = new Map();
    this.seatCoords = new Map();
    this.hushed = new Set(); // silenziati dall'host
    this.localMutes = new Set(); // silenziati solo per me
    this.bindEvents();
  }

  setMyId(id) {
    if (id === this.myId) return;
    this.dropPeers();
    this.myId = id;
  }

  /** Persone presenti nella stanza: collega le nuove, stacca chi non c'è più. */
  syncPeople(people) {
    this.hushed = new Set(people.filter((p) => p.silenced).map((p) => p.id));
    const present = new Set(people.filter((p) => p.id !== this.myId && p.connected !== false).map((p) => p.id));
    for (const id of [...this.peers.keys()]) if (!present.has(id)) this.removePeer(id);
    if (this.localStream) for (const id of present) this.getPeer(id);
    for (const [id, peer] of this.peers) this.applyGain(id, peer);
  }

  setLocalMute(id, on) {
    this.localMutes[on ? 'add' : 'delete'](id);
    const peer = this.peers.get(id);
    if (peer) this.applyGain(id, peer);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    for (const [id, peer] of this.peers) this.applyGain(id, peer);
  }

  applyGain(id, peer) {
    if (peer.gain) peer.gain.gain.value = this.hushed.has(id) || this.localMutes.has(id) ? 0 : this.volume;
  }

  setPlayerSeatPosition(id, x, y, z) {
    this.seatCoords.set(id, { x, y, z });
    const panner = this.peers.get(id)?.panner;
    if (panner) this.place(panner, x, y, z);
  }

  place(panner, x, y, z) {
    const now = this.soundEngine.ctx?.currentTime ?? 0;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(x, now);
      panner.positionY.setValueAtTime(y, now);
      panner.positionZ.setValueAtTime(z, now);
    } else {
      panner.setPosition(x, y, z);
    }
  }

  updateListenerFromCamera(camera, forward) {
    const ctx = this.soundEngine.ctx;
    if (!ctx || this.peers.size === 0 || !forward) return;
    const l = ctx.listener;
    const { position: pos, up } = camera;
    if (!l.positionX) {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
      return;
    }
    const now = ctx.currentTime;
    for (const [param, value] of [
      ['positionX', pos.x], ['positionY', pos.y], ['positionZ', pos.z],
      ['forwardX', forward.x], ['forwardY', forward.y], ['forwardZ', forward.z],
      ['upX', up.x], ['upY', up.y], ['upZ', up.z]
    ]) l[param].setValueAtTime(value, now);
  }

  meter(source) {
    const analyser = this.soundEngine.ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    return { analyser, data: new Uint8Array(analyser.frequencyBinCount) };
  }

  async enableMicrophone() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'Il browser concede il microfono solo su indirizzi https:// o su localhost. Apri il gioco da un indirizzo sicuro per parlare.' };
    }
    try {
      const ctx = this.soundEngine.ensureContext();
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      this.localMeter = this.meter(ctx.createMediaStreamSource(this.localStream));
      this.enabled = true;
      this.setMuted(false);
      for (const peer of this.peers.values()) this.addTracks(peer.pc);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err?.name === 'NotFoundError'
          ? 'Nessun microfono trovato.'
          : 'Microfono bloccato: consenti l’accesso dalle impostazioni del browser.'
      };
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    for (const track of this.localStream?.getAudioTracks() || []) track.enabled = !this.muted;
    this.net.emit('rtc:mute', { muted: this.muted });
  }

  async toggleMute() {
    if (!this.enabled) return this.enableMicrophone();
    this.setMuted(!this.muted);
    return { ok: true };
  }

  bindEvents() {
    this.net.on('rtc:offer', ({ fromId, sdp }) => this.onDescription(fromId, sdp));
    this.net.on('rtc:answer', ({ fromId, sdp }) => this.onDescription(fromId, sdp));
    this.net.on('rtc:ice', async ({ fromId, candidate }) => {
      const peer = this.peers.get(fromId);
      if (!peer) return;
      if (!peer.pc.remoteDescription) {
        peer.pendingIce.push(candidate);
        return;
      }
      await peer.pc.addIceCandidate(candidate).catch(() => { /* candidato di una proposta scartata */ });
    });
    this.net.on('rtc:peerLeft', ({ peerId }) => this.removePeer(peerId));
  }

  async onDescription(fromId, sdp) {
    if (!fromId || !sdp || fromId === this.myId) return;
    let peer = this.getPeer(fromId);
    if (sdp.type === 'offer' && (peer.makingOffer || peer.pc.signalingState !== 'stable')) {
      if (this.myId < fromId) return;
      // Chi cede riparte da una connessione pulita: annullare la propria proposta sulla stessa
      // connessione, in Chrome, a volte la lascia senza candidati e la voce non parte mai.
      const early = peer.pendingIce;
      this.removePeer(fromId);
      peer = this.getPeer(fromId);
      peer.pendingIce = early;
    }
    const { pc } = peer;
    try {
      await pc.setRemoteDescription(sdp);
      for (const c of peer.pendingIce.splice(0)) await pc.addIceCandidate(c).catch(() => {});
      if (sdp.type === 'offer') {
        await pc.setLocalDescription();
        this.net.emit('rtc:answer', { targetId: fromId, sdp: pc.localDescription.toJSON() });
      }
    } catch (err) {
      console.warn('[voce] collegamento non riuscito:', err);
    }
  }

  addTracks(pc) {
    const track = this.localStream?.getAudioTracks()[0];
    if (track && !pc.getSenders().some((s) => s.track === track)) pc.addTrack(track, this.localStream);
  }

  getPeer(id) {
    const known = this.peers.get(id);
    if (known) return known;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const peer = { pc, makingOffer: false, pendingIce: [], panner: null, gain: null, meter: null, audioEl: null };
    this.peers.set(id, peer);

    pc.onnegotiationneeded = async () => {
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        if (this.peers.get(id) !== peer) return; // nel frattempo ho ceduto
        this.net.emit('rtc:offer', { targetId: id, sdp: pc.localDescription.toJSON() });
      } catch (err) {
        if (this.peers.get(id) !== peer) return;
        console.warn('[voce] proposta non riuscita:', err);
      } finally {
        peer.makingOffer = false;
      }
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate && this.peers.get(id) === peer) this.net.emit('rtc:ice', { targetId: id, candidate: candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') pc.restartIce();
    };
    pc.ontrack = ({ track, streams }) => this.hear(id, peer, streams[0] || new MediaStream([track]));
    this.addTracks(pc);
    return peer;
  }

  hear(id, peer, stream) {
    const ctx = this.soundEngine.ensureContext();
    // Chrome dà audio a WebAudio solo se il flusso è agganciato anche a un elemento audio.
    peer.audioEl = Object.assign(new Audio(), { srcObject: stream, muted: true });
    peer.audioEl.play().catch(() => {});
    const source = ctx.createMediaStreamSource(stream);
    peer.meter = this.meter(source);
    peer.panner = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1.2, maxDistance: 12, rolloffFactor: 1.3 });
    peer.gain = ctx.createGain();
    source.connect(peer.gain).connect(peer.panner).connect(ctx.destination);
    const c = this.seatCoords.get(id) || { x: 0, y: 1.4, z: 0 };
    this.place(peer.panner, c.x, c.y, c.z);
    this.applyGain(id, peer);
  }

  removePeer(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    peer.pc.onnegotiationneeded = null;
    peer.pc.close();
    peer.gain?.disconnect();
    peer.panner?.disconnect();
    if (peer.audioEl) peer.audioEl.srcObject = null;
  }

  dropPeers() {
    for (const id of [...this.peers.keys()]) this.removePeer(id);
  }

  /** Uscita dal tavolo: chiude tutto e spegne davvero il microfono. */
  disconnectAll() {
    this.dropPeers();
    for (const track of this.localStream?.getTracks() || []) track.stop();
    this.localStream = null;
    this.localMeter = null;
    this.enabled = false;
    this.muted = true;
    this.seatCoords.clear();
    this.localMutes.clear();
  }

  getSpeakingLevel(id) {
    const mine = id === this.myId;
    if (mine && (!this.enabled || this.muted)) return 0;
    if (!mine && (this.hushed.has(id) || this.localMutes.has(id))) return 0;
    const meter = mine ? this.localMeter : this.peers.get(id)?.meter;
    if (!meter) return 0;
    meter.analyser.getByteTimeDomainData(meter.data);
    let sum = 0;
    for (const v of meter.data) sum += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.max(0, (Math.sqrt(sum / meter.data.length) - 0.015) * 6.5));
  }
}
