# Snake4 — static multiplayer snake arena

A browser-only multiplayer prototype. It uses HTML, CSS, vanilla JavaScript, MQTT.js from jsDelivr, and public MQTT brokers over secure WebSockets. There is no backend, Node.js, build step, or WebRTC.

## Deploy to GitHub Pages

1. Sign in to GitHub and create a new repository (for example, `snake4`).
2. Upload **all five files** from this folder to the repository root:
   - `index.html`
   - `style.css`
   - `game.js`
   - `network.js`
   - `README.md`
3. Open the repository's **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select branch **main** and folder **/ (root)**, then Save.
6. Wait for GitHub Pages to finish deploying.
7. Open `https://USERNAME.github.io/REPO/` (replace `USERNAME` and `REPO` with your GitHub username and repository name).

## Test multiplayer

1. Open the published URL in two or more browser tabs, or on multiple devices.
2. In the first tab, enter a player name and select **Create Room**.
3. Share the four-digit room code displayed in the lobby.
4. In each other tab/device, enter a name and that code, then select **Join Room**.
5. The host selects **Start Game**. Move with the mouse or touch joystick; hold Space, click, or the BOOST button to boost.
6. For a useful test, use separate devices and networks as well as multiple tabs.

## Important limitations

- The room creator's browser is the authoritative simulation host. The host must remain open and connected; if it leaves, guests are returned to the home screen.
- MQTT brokers listed in `network.js` are public community brokers. They can be rate-limited, unavailable, observed by third parties, or changed without notice. Do not use this prototype for private data or security-sensitive play.
- Browser-only MQTT over public brokers is best-effort. Some networks block MQTT WebSockets, and latency/loss can vary.
- This is a small static prototype, not a hardened production game. Room codes are short and are not authentication. Anyone who knows a code may attempt to join.
- GitHub Pages serves the files; it does not run the game simulation or store player data.

## Implemented rules and code map

| Requested rule | Implementation |
|---|---|
| Circular arena and visible border | `ARENA`, `render()` |
| Camera follows snake and zooms out as it grows | `render()` camera smoothing and `desired` zoom |
| Minimap | `drawMini()` |
| Mouse, touch joystick, keyboard steering | pointer handlers, `moveStick()`, keyboard handlers |
| Boost by Space, mouse click, or button | keyboard/pointer handlers and `boostBtn` |
| Constant movement | `hostStep()` always advances live snakes |
| Limited turn rate | `angleDiff()` and clamped angle change in `hostStep()` |
| Fixed orb population and respawn | `ORB_TARGET` and orb refill in `hostStep()` |
| Eating grows and scores | orb collection loop in `hostStep()` |
| Boost speeds up, shrinks, drops orbs | `hostStep()` boost branch |
| Boost disabled at minimum length | `s.boost = s.boost && s.len > 17` in `hostStep()` |
| Other snake body collision kills | `checkBodyHit()` |
| Own-body collision is nonfatal | own-body collision is intentionally not checked |
| Head-to-head rule | both snakes die within 24 world units in `hostStep()` |
| Arena border kills | arena radius check in `hostStep()` |
| Death drops orbs along body; no automatic killer points | `killSnake()` and `dropSnake()` |
| Score/length and leaderboard | `updateLeaderboard()` |
| Game Over and final score | `showGameOver()` and `receiveState()` |
| Respawn at safe spawn | `findSafeSpawn()` and `respawn()` |
| Rounded segmented body, eyes, glow, boost effect, grid | `drawSnake()`, orb drawing, `boostFx`, `render()` |
| Canvas rendering | `render()` on `requestAnimationFrame()` |
| Guest interpolation | **Simplified:** guests render the most recent host snapshot; this prototype does not yet implement time-buffered interpolation. |
| Render only objects in camera view | **Partial:** the arena and all orbs/snakes are currently traversed; off-screen culling is not yet implemented. |
| Up to five human players, no bots | host admission check in `setupNetListeners()`; no AI entities are created |
| Room creation and retained presence | `connectRoom()` and `presence` topic |
| Broker fallback | `SnakeNet.connect()` in `network.js` |
| MQTT Last Will and heartbeat timeout | `network.js` LWT; host heartbeat in `game.js`; guest expiry in `hostStep()` |
| 20 Hz host snapshots and guest input | `TICK=50`; `sendInput()` throttling/keepalive |
| Host authoritative simulation | `hostStep()` runs only when `role==="host"` |
| English/Persian UI | `I18N` and `setLang()` |

## Known prototype gaps

This version prioritizes a deployable static foundation. It does **not** yet provide reliable duplicate-code detection across all brokers, precise retained-presence validation in every broker edge case, a full room-full rejection handshake, true guest snapshot interpolation, camera-view culling, or complete guest respawn handling. Public brokers may also deliver retained messages inconsistently. These are limitations to address before calling it production-ready.
