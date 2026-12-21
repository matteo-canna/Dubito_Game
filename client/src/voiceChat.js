// WebRTC Mesh + Web Audio API 3D Spatial PannerNode Voice Chat + RMS Lip-Sync

const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

export class SpatialVoiceChat {
  constructor(socket, soundEngine) {
    this.socket = socket;
    this.soundEngine = soundEngine;
    this.localStream = null;
    this.localAnalyser = null;
    this.localData = null;
    this.enabled = false;
    this.muted = true;
    this.peers = new Map(); // peerId -> { pc, panner, analyser, data, audioEl, seatPos }
    this.seatCoords = new Map(); // playerId -> { x, y, z }
    this.myId = null;

    this.bindSocketEvents();
  }

  setMyId(id) {
    this.myId = id;
  }

  setPlayerSeatPosition(playerId, x, y, z) {
    this.seatCoords.set(playerId, { x, y, z });
    const peer = this.peers.get(playerId);
    if (peer?.panner) {
      this.applyPannerPos(peer.panner, x, y, z);
    }
  }

  applyPannerPos(panner, x, y, z) {
    const ctx = this.soundEngine.ctx;
    if (!ctx) return;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(x, ctx.currentTime);
      panner.positionY.setValueAtTime(y, ctx.currentTime);
      panner.positionZ.setValueAtTime(z, ctx.currentTime);
    } else if (panner.setPosition) {
      panner.setPosition(x, y, z);
    }
  }

  updateListenerFromCamera(camera, forward) {
    const ctx = this.soundEngine.ctx;
    if (!ctx || !this.enabled || !forward) return;
    const listener = ctx.listener;
    const pos = camera.position;
    const up = camera.up;

    if (listener.positionX) {
      const t = ctx.currentTime;
      listener.positionX.setValueAtTime(pos.x, t);
      listener.positionY.setValueAtTime(pos.y, t);
      listener.positionZ.setValueAtTime(pos.z, t);
      listener.forwardX.setValueAtTime(forward.x, t);
      listener.forwardY.setValueAtTime(forward.y, t);
      listener.forwardZ.setValueAtTime(forward.z, t);
      listener.upX.setValueAtTime(up.x, t);
      listener.upY.setValueAtTime(up.y, t);
      listener.upZ.setValueAtTime(up.z, t);
    } else if (listener.setPosition) {
      listener.setPosition(pos.x, pos.y, pos.z);
      listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  async enableMicrophone() {
    this.soundEngine.ensureContext();
    if (!navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'Microfono non disponibile (usa localhost o HTTPS).' };
    }

    try {
      if (!this.localStream) {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          },
          video: false
        });
        const ctx = this.soundEngine.ensureContext();
        const src = ctx.createMediaStreamSource(this.localStream);
        this.localAnalyser = ctx.createAnalyser();
        this.localAnalyser.fftSize = 256;
        this.localData = new Uint8Array(this.localAnalyser.frequencyBinCount);
        src.connect(this.localAnalyser);
      }

      this.enabled = true;
      this.setMuted(false);

      // Add tracks to any existing peer connections or notify room
      for (const [peerId, peer] of this.peers.entries()) {
        const senders = peer.pc.getSenders();
        for (const track of this.localStream.getAudioTracks()) {
          if (!senders.some((s) => s.track === track)) {
            peer.pc.addTrack(track, this.localStream);
          }
        }
        await this.sendOffer(peerId, peer.pc);
      }

      this.socket.emit('rtc:ready');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: 'Permesso microfono negato o non trovato.' };
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
    this.socket.emit('rtc:mute', { muted: this.muted });
  }

  toggleMute() {
    if (!this.enabled) {
      return this.enableMicrophone();
    }
    this.setMuted(!this.muted);
    return Promise.resolve({ ok: true, muted: this.muted });
  }

  bindSocketEvents() {
    this.socket.on('rtc:peerReady', async ({ peerId }) => {
      if (!peerId || peerId === this.myId) return;
      const peer = this.getOrCreatePeer(peerId);
      // Tie-breaker so both sides don't send offers simultaneously
      if (this.myId && this.myId < peerId) {
        await this.sendOffer(peerId, peer.pc);
      }
    });

    this.socket.on('rtc:offer', async ({ fromId, sdp }) => {
      if (!fromId || !sdp) return;
      const peer = this.getOrCreatePeer(fromId);
      try {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        this.socket.emit('rtc:answer', { targetId: fromId, sdp: peer.pc.localDescription });
      } catch (e) {
        console.warn('[Voice] Offer handling failed:', e);
      }
    });

    this.socket.on('rtc:answer', async ({ fromId, sdp }) => {
      const peer = this.peers.get(fromId);
      if (!peer) return;
      try {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      } catch (e) {
        console.warn('[Voice] Answer handling failed:', e);
      }
    });

    this.socket.on('rtc:ice', async ({ fromId, candidate }) => {
      const peer = this.peers.get(fromId);
      if (!peer || !candidate) return;
      try {
        await peer.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        // ignore stale candidates
      }
    });

    this.socket.on('rtc:peerLeft', ({ peerId }) => {
      this.removePeer(peerId);
    });
  }

  getOrCreatePeer(peerId) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);

    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry = { pc, panner: null, analyser: null, data: null, audioEl: null };
    this.peers.set(peerId, entry);

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.socket.emit('rtc:ice', { targetId: peerId, candidate: e.candidate });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream) return;
      const ctx = this.soundEngine.ensureContext();

      // Chrome/WebKit requires an unmuted audio element sink or MediaStreamSource attached to WebAudio
      const audioEl = new Audio();
      audioEl.srcObject = stream;
      audioEl.muted = true;
      audioEl.play().catch(() => {});
      entry.audioEl = audioEl;

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const data = new Uint8Array(analyser.frequencyBinCount);

      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.2;
      panner.maxDistance = 12;
      panner.rolloffFactor = 1.3;

      const coords = this.seatCoords.get(peerId) || { x: 0, y: 1.4, z: 0 };
      this.applyPannerPos(panner, coords.x, coords.y, coords.z);

      source.connect(analyser);
      analyser.connect(panner);
      panner.connect(ctx.destination);

      entry.analyser = analyser;
      entry.data = data;
      entry.panner = panner;
    };

    return entry;
  }

  async sendOffer(peerId, pc) {
    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      this.socket.emit('rtc:offer', { targetId: peerId, sdp: pc.localDescription });
    } catch (e) {
      console.warn('[Voice] Offer creation failed:', e);
    }
  }

  removePeer(peerId) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    try {
      peer.pc.close();
      if (peer.panner) peer.panner.disconnect();
      if (peer.audioEl) peer.audioEl.srcObject = null;
    } catch {}
    this.peers.delete(peerId);
  }

  disconnectAll() {
    for (const id of [...this.peers.keys()]) {
      this.removePeer(id);
    }
  }

  getSpeakingLevel(playerId) {
    let analyser = null;
    let data = null;

    if (playerId === this.myId) {
      if (!this.enabled || this.muted) return 0;
      analyser = this.localAnalyser;
      data = this.localData;
    } else {
      const peer = this.peers.get(playerId);
      analyser = peer?.analyser;
      data = peer?.data;
    }

    if (!analyser || !data) return 0;
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / data.length);
    return Math.min(1, Math.max(0, (rms - 0.015) * 6.5));
  }
}
