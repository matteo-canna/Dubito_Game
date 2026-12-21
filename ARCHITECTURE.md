# Architecture Guide — Liar's Bar 3D Multiplayer Demo

This document gives any developer or AI assistant an immediate technical map of the repository.

## Tech Stack
- **Backend / Authoritative Game Server**: Node.js (ESM) + Express + Socket.IO (`server/`)
- **Frontend / 3D Engine**: Three.js + Vite + Vanilla ES Modules (`client/`)
- **3D Spatial Voice Chat**: WebRTC Peer-to-Peer Mesh + Web Audio API `PannerNode` (HRTF) + real-time RMS jaw lip-sync (`client/src/voiceChat.js`)
- **Procedural Audio**: Web Audio API synthesizer (`client/src/soundEngine.js`)
- **3D Asset Pipeline**: Blender 4.5 LTS headless generator (`blender/generate_assets.py`) exporting 9 `.blend` sources + `.glb` runtime meshes to `client/public/models/` (`scubby`, `foxy`, `bristle`, `toar`, `revolver`, `whiskey_glass`, `whiskey_bottle`, `ashtray`, `cage_lamp`).

## Directory Map
- `shared/constants.js` — Shared card types (`ACE`, `KING`, `QUEEN`, `JOKER`, `DEVIL`), game phases, 4 character definitions (`scubby`, `foxy`, `bristle`, `toar`), and 4 circular table seat coordinates.
- `server/gameEngine.js` — Authoritative `GameRoom` state machine: deck shuffling, 1–3 card plays, Devil's Deck solo-trap rule, mandatory last-holder `LIAR!` call, secret 6-chamber Russian Roulette, spectator mode, and Bot AI turn/look loops.
- `server/botAI.js` — Psychological Bot AI decision logic (card counting, bluffing profiles, Devil card baiting, table chat taunts).
- `server/index.js` — Express static server (`dist/`), `/api/server-info` LAN discovery, Socket.IO room/game/look/chat handlers, and WebRTC signaling relay.
- `server/test_engine.js` — Automated unit tests for standard Liar's Deck, Devil Card trap, and last-player-must-call-LIAR edge cases.
- `client/src/pubScene.js` — Underground Noir pub environment: weathered exposed brick walls + ceiling timber beams, venetian-blind windows with cool streetlight shafts, padded leather poker table with 24 instanced brass tacks & scattered poker chips, Blender 4.5 wire-cage swaying pendant lamp + GLSL volumetric cone, PMREM metallic reflections, living bartender & shadowy background patrons, dartboard, jukebox, smudged antique mirror, soft smoke sprites, first-person hands & breathing, selective UnrealBloomPass + custom NoirGradeShader (35mm film grain + teal/orange split-tone + chromatic burst), dolly-zoom, quality presets, and live FPS counter.
- `client/src/characterBuilder.js` — Modular Blender 4.5 organic character loader (`TorsoMesh`/`HeadMesh`/`JawMesh`) with real-time networked Look-At head-tracking, independent darting pupil tracking, blinking eyelids, elastic neck stretch, 2-segment articulated arms, real 3D fanned cards held in each opponent's left hand, glowing cigarettes with smoke wisps, lip-sync jaw, table-to-temple revolver roulette animation, and death slump.
- `client/src/cardTextures.js` — Procedural high-res Canvas PBR maps: distressed card fronts/backs, felt/wood/brick/leather Albedo + Normal + Roughness maps, dartboard, foggy antique mirror, soft smoke clouds, fake AO contact shadows, and noir pub posters.
- `client/src/main.js` — Socket.IO client state synchronization, Lobby + QR Code invite tab + in-game QR modal, mobile `?room=XXXX` quick-join flow, Solo vs 3 Bots UI, synced clickable HUD card tray, and keyboard shortcuts.
- `blender/generate_assets.py` — Headless Blender 4.5 script to generate editable `.blend` files and optimized `.glb` characters & props.
- `render.yaml` — One-click Render.com free deployment blueprint.

## Key Socket.IO Events
- **Room**: `room:create`, `room:createSolo`, `room:join`, `room:leave`, `room:addBot`, `room:removeBot`, `room:selectCharacter`, `room:toggleDevilMode`, `room:start`, `room:rematch`, `room:returnLobby`, `room:state`
- **Gameplay**: `game:playCards`, `game:callLiar`, `game:roundStart`, `game:cardsPlayed`, `game:liarCalled`, `game:roulette`, `game:matchOver`
- **Presence & Voice**: `player:look` (volatile 20Hz yaw/pitch), `chat:send`, `chat:message`, `rtc:ready`, `rtc:peerReady`, `rtc:offer`, `rtc:answer`, `rtc:ice`, `rtc:mute`

## Performance Targets (MacBook Pro 16" Intel + AMD Radeon Pro)
- Target: **50–60 FPS** via single shadow-casting spotlight (`1024×1024`), `InstancedMesh` background props, fake volumetric shader cone, static baked contact shadows, selective Bloom toggle, and adaptive `devicePixelRatio` presets (`Alta 1.5x` / `60 FPS 1.25x` / `Turbo 1.0x`).
