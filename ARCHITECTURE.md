# Architecture Guide — Liar's Bar 3D Multiplayer Demo

This document gives any developer or AI assistant an immediate technical map of the repository.

## Tech Stack
- **Backend / Authoritative Game Server**: Node.js (ESM) + Express + Socket.IO (`server/`)
- **Frontend / 3D Engine**: Three.js + Vite + Vanilla ES Modules (`client/`)
- **3D Spatial Voice Chat**: WebRTC Peer-to-Peer Mesh + Web Audio API `PannerNode` (HRTF) + real-time RMS jaw lip-sync (`client/src/voiceChat.js`)
- **Procedural Audio**: Web Audio API synthesizer (`client/src/soundEngine.js`)
- **3D Asset Pipeline**: Blender 4.5 LTS headless generator (`blender/generate_assets.py`) exporting `.blend` sources + `.glb` runtime meshes to `client/public/models/`

## Directory Map
- `shared/constants.js` — Shared card types (`ACE`, `KING`, `QUEEN`, `JOKER`, `DEVIL`), game phases, 4 character definitions (`scubby`, `foxy`, `bristle`, `toar`), and 4 circular table seat coordinates.
- `server/gameEngine.js` — Authoritative `GameRoom` state machine: deck shuffling, 1–3 card plays, Devil's Deck solo-trap rule, mandatory last-holder `LIAR!` call, secret 6-chamber Russian Roulette, spectator mode, and Bot AI turn/look loops.
- `server/botAI.js` — Psychological Bot AI decision logic (card counting, bluffing profiles, Devil card baiting, table chat taunts).
- `server/index.js` — Express static server (`dist/`), `/api/server-info` LAN discovery, Socket.IO room/game/look/chat handlers, and WebRTC signaling relay.
- `server/test_engine.js` — Automated unit tests for standard Liar's Deck, Devil Card trap, and last-player-must-call-LIAR edge cases.
- `client/src/pubScene.js` — Three.js Noir pub environment: swaying pendant lamp + custom GLSL volumetric light cone, PMREM metallic reflections, InstancedMesh background props, soft smoke sprites, first-person seated camera + head-look broadcast, 3D interactive card fan, first-person hands & revolver, selective UnrealBloomPass, dolly-zoom, quality presets, and live FPS counter.
- `client/src/characterBuilder.js` — Stylized 3D anthropomorphic animal character rigs with real-time networked Look-At head-tracking, elastic neck stretch, blinking eyes, glowing cigarettes, lip-sync jaw, revolver roulette animation, and ragdoll-like death slump. Supports loading custom `.glb` props/models via `GLTFLoader`.
- `client/src/cardTextures.js` — Procedural high-res Canvas textures: distressed card fronts/backs, felt/wood Albedo + Normal + Roughness maps, soft smoke clouds, fake ambient-occlusion contact shadows, and framed noir pub posters.
- `client/src/main.js` — Socket.IO client state synchronization, Lobby & Solo vs 3 Bots UI, synced clickable HUD card tray, and keyboard shortcuts.
- `blender/generate_assets.py` — Headless Blender 4.5 script to generate editable `.blend` files and optimized `.glb` props.

## Key Socket.IO Events
- **Room**: `room:create`, `room:createSolo`, `room:join`, `room:leave`, `room:addBot`, `room:removeBot`, `room:selectCharacter`, `room:toggleDevilMode`, `room:start`, `room:rematch`, `room:returnLobby`, `room:state`
- **Gameplay**: `game:playCards`, `game:callLiar`, `game:roundStart`, `game:cardsPlayed`, `game:liarCalled`, `game:roulette`, `game:matchOver`
- **Presence & Voice**: `player:look` (volatile 20Hz yaw/pitch), `chat:send`, `chat:message`, `rtc:ready`, `rtc:peerReady`, `rtc:offer`, `rtc:answer`, `rtc:ice`, `rtc:mute`

## Performance Targets (MacBook Pro 16" Intel + AMD Radeon Pro)
- Target: **50–60 FPS** via single shadow-casting spotlight (`1024×1024`), `InstancedMesh` background props, fake volumetric shader cone, static baked contact shadows, selective Bloom toggle, and adaptive `devicePixelRatio` presets (`Alta 1.5x` / `60 FPS 1.25x` / `Turbo 1.0x`).
