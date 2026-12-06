# HTPC Remote

A mobile-first PWA that turns your phone into a unified remote control for a particular home theater setup. A self-hosted server provides one interface to rule your AVR, TV, and HTPC — with no app store, no account, and no cloud dependency.
Works with Denon/Marantz AVRs, Roku/RokuTV devices, HTPCs running Windows/Mac/Linux, and TP-Link Kasa smart-home devices.

---

## Overview

HTPC Remote runs as a local Next.js server on your home network and is accessed from a browser. It provides three swipeable remote panels — one per device — plus one-tap activity presets that orchestrate multi-device scene switches in the correct sequence (TV input → display mode → audio mode → app launch).

Built as a personal development project and fully typed in TypeScript.

---

## Features

### Three dedicated remote panels

**Denon AVR** — Full receiver control over Telnet + HTTP. Volume, mute, input selection, sound mode cycling, and D-pad for navigating the AVR's on-screen menu. Surfaces controls that are usually buried deep in the on-screen menus eg. Dialogue Adjust, Dynamic Volume/EQ. AVR state is polled and kept in sync via a Tanstack/React context with a persistent Telnet connection that auto-reconnects after inactivity.

**Roku** — TV navigation and channel launching over the Roku External Control Protocol (ECP). D-pad, keyboard, media controls, channel quick-launch buttons (fetched from the Roku device), HDMI input switching, and an expandable channel browser showing all installed apps.

**HTPC** — Full HTPC control supporting both Windows (EventGhost) and Linux/macOS (robotjs + ydotool + scripts). D-pad navigation, media keys, volume, keyboard input, app launching (Kodi, Plex, Plexamp, Qobuz, Moonlight), and audio/display mode switching.

Denon main-zone power, mute, input and sound mode refresh through HTTP every 10 seconds, independently of advanced controls. Advanced settings refresh over Telnet every 60 seconds while the receiver is on and are skipped in standby. Failed requests retain the last known state. Power clicks wait for confirmation, prevent repeated toggles while pending, and then refresh the receiver state. Sound-mode cycle buttons keep the receiver's two-press behavior: the first press opens its display; a second press within five seconds changes the mode.

### Responsive remote layout

When the remote area has at least 1730 CSS pixels available, Denon, Roku, and HTPC appear side by side in 550px bordered shells, with 40px dark device-colored headings and independently scrolling controls. This includes fixed 24px gaps and 16px outer gutters, independent of the root font size. Below that width, the interface returns directly to one remote with tabs and swipe navigation; the selected remote survives resizing, including selection triggered by Roku HDMI controls. QR and lights remain in the top bar in either layout.

On desktop, the 48px app bar aligns its QR icon and adjacent **HTPC Remote** title with the first visible remote shell, even on extra-wide layouts. The conditional Lights shortcut remains at the top right. Compact mode puts the QR icon, three adjacent remote tabs, and optional Lights shortcut in one 3.5rem top row (56px at the default root font size), with no title or extra brand row. The selected tab uses its device primary color and grows from 50px to the shared row height over 500ms, anchored to the row bottom so controls stay in place. The accent-bordered compact shell fills the available remote area and sits flush below the tabs. Its top-left corner remains rounded beneath the QR icon; its top-right corner is square where tabs reach that edge and rounded when the Lights shortcut occupies that space. Bottom corners remain rounded; the selected tab masks the top seam for a continuous folio silhouette. The row and selected tab scale together with the root font size, preserving the flush seam. Compact frames slide in from the available remote area’s edge; control content stays centered at up to 548px, preserving its existing width inside the border. Compact mode has no outer top or bottom gutter; the shell and app bar reach both available-area edges at every compact width. Desktop keeps a 16px gutter and 40px device headings. Bottom controls retain 36px of padding plus the device safe-area inset.

In demo mode, the desktop simulator occupies a 480px sidebar, so all three remotes require a 2210px viewport while that sidebar is visible. Powered-off overlays stay inside their own remote, and power controls remain accessible. Short viewports scroll each remote's controls below its heading.

### Scene presets

One button simultaneously switches the Roku to the right HDMI input, changes the HTPC display resolution, sets the audio output mode, sends the appropriate Denon sound mode command, and launches the target app — all in the correct order, with delays tuned so each device has time to settle before the next step. Supported presets:

- **Game (4K60 / 1440p120)** — Moonlight GameStream at the target resolution
- **Watch Kodi / Plex** — 4K60 HDR, bitstream audio or Atmos
- **Plexamp** — Stereo (Pure Direct), Stereo with sub, Dolby Upmix, or 5.1 Surround
- **Qobuz** — Stereo (Pure Direct), Stereo with sub, or Dolby Upmix

The Plexamp 5.1 preset recalls Quick Select 3. For the next two minutes the server watches the HTPC input for multichannel PCM and uses the Music button sequence to select Dolby Surround. The Denon remote also uses this sequence for manual Dolby Surround and Neural:X selection. Each press is followed by a receiver mode check.

### Phone keyboard input

The HTPC and Roku remotes include an on-screen keyboard that types directly into the focused device. As well as typing to the HTPC, this is particularly useful on Roku for entering streaming service credentials, search queries, or any text field without hunting through an on-screen keyboard with a D-pad. Characters are sent keystroke-by-keystroke via the appropriate backend (Roku ECP, robotjs, or ydotool), so the input lands exactly where focus is — no extra steps.

### Platform support

| Feature | `WINDOWS` | `LINUX_WAYLAND` | `LINUX_X11` | `MACOS` |
|---|---|---|---|---|
| D-pad / media keys / keyboard | ✅ | ✅ | ✅ | ✅ |
| Scene presets | ✅ | ✅ | — | — |
| App launching | ✅ | ✅ | — | — |
| Display / audio mode switching | ✅ | ✅ | — | — |
| AirMouse | ✅ | — | ✅ | ✅ |
| Remote host via linux/htpc-agent | — | ✅ | — | — |

`LINUX_X11` and `MACOS` support keystroke and mouse control only — features that depend on shell scripts (`htpc-res`, `htpc-audio`, `htpc-launch`) are hidden in the UI. These platforms work only when Next.js runs on the HTPC itself (`HOST_IP` = `HTPC_IP`).

**Mac specifically has no standalone-HTPC control path** — there is no agent equivalent for macOS. If `HTPC_PLATFORM=MACOS` and the server is on a different machine, the HTPC panel will display an error rather than non-functional controls.

For `LINUX_X11` running remotely, the panel shows a warning banner and falls back to keystroke-only control via ydotool through the `linux/htpc-agent`.

### AirMouse *(Windows / Mac / Linux X11 only)*

Uses the phone's gyroscope (Web Relative Orientation Sensor API) to control the mouse cursor on the HTPC via robotjs. Orientation deltas are streamed over a Socket.io connection and translated into absolute screen coordinates. Left and right click buttons are exposed while the mode is active, as well as a calibration button which initiates a two-point calibration step (top-left / bottom-right corners from seated position). A screen wake lock keeps the phone display on during use.

> **Note:** The app must be served over https with a valid SSL certificate to use the AirMouse.

> **Linux:** AirMouse relies on robotjs, which requires X11/a display server accessible to the Node process. For Wayland, use [KDE Connect](https://kdeconnect.kde.org/) for phone-as-trackpad functionality instead — it integrates natively with KDE Plasma and supports Wayland.

### Progressive Web App

Installable directly from the browser — no app store. The manifest and service worker are generated by `next-pwa`. The UI is optimized for the phone form factor with custom Tailwind viewport height utilities that account for mobile browser chrome, and gesture-based panel switching via swipe detection.

> **Note:** The app must be served over https with a valid SSL certificate to install as PWA.

### Demo mode

Set `NEXT_PUBLIC_DEMO_MODE=true` to run the UI against an in-browser virtual home theater instead of real devices. Demo mode routes normal remote actions through a simulator, renders a desktop-only demo panel with virtual device state and an event log, and disables PWA service-worker generation. Leave `NEXT_PUBLIC_DEMO_MODE` unset for normal LAN deployment.

### Smart home control *(built, partially wired)*

TP-Link Kasa smart plug and light switch control via the `tplink-smarthome-api`. A modal in the PC panel exposes power toggles for configured devices. Light switch dimmer control (with a brightness slider and preset brightness buttons) is implemented but currently commented out pending hardware.

---

## Tech stack

| Layer                   | Technology                                  |
|-------------------------|---------------------------------------------|
| Framework               | Next.js 16 (Pages Router)                   |
| Language                | TypeScript                                  |
| UI                      | Tailwind CSS, HeadlessUI, FontAwesome       |
| PWA                     | next-pwa (Workbox)                          |
| State                   | React Context + TanStack Query              |
| Real-time               | Socket.io (AirMouse orientation streaming)  |
| Denon protocol          | HTTP + Telnet (port 23) via `telnet-stream` |
| Roku protocol           | ECP — HTTP REST over port 8060              |
| PC automation (Windows) | EventGhost HTTP events                      |
| PC automation (Linux)   | robotjs (X11) / ydotool (Wayland)           |
| PC automation (macOS)   | robotjs + libnut (native, vendored)         |
| Smart home              | TP-Link Smarthome API (LAN, no cloud)       |
| Sensors                 | Web Orientation Sensor API                  |

Roku and Denon HTTP commands are proxied directly via Next.js rewrites — no separate API handler or CORS workaround needed. The Denon Telnet connection is managed server-side as a persistent, queued singleton with a 5-minute inactivity timeout and automatic reconnection.

---

## Installation

### Prerequisites

- Node.js 18+
- The server must be on the same local network as all controlled devices
- RokuTV (or Roku stick? untested, but same ECP protocol, HDMI CEC should handle TV power control)
- Denon or Marantz AVR (Tested on Denon AVR-X2300W. AFAIK newer models still support the same telnet protocol)
- HTPC running Windows/Mac/Linux (EventGhost or robotjs + ydotool + scripts) SEE INSTALL NOTES
- TP-Link Kasa smart plugs (Tapo unfortunately seems to be cloud only . . .)

```bash
git clone https://github.com/yourname/htpc-remote
cd htpc-remote
npm install
```

Create a `.env.local` file:

```env
NEXT_PUBLIC_HOST_IP=192.168.1.xxx            # IP of the machine running Next.js (for QR code / Caddy config)
NEXT_PUBLIC_HTPC_PLATFORM=LINUX_WAYLAND      # WINDOWS | LINUX_WAYLAND | LINUX_X11 | MACOS (legacy PC maps to WINDOWS) — the HTPC's OS, not the host's
NEXT_PUBLIC_HTPC_IP=192.168.1.xxx            # HTPC IP — routes commands to the agent when host ≠ HTPC
NEXT_PUBLIC_LINUX_HTPC_AGENT_PORT=3001       # linux/htpc-agent port (must be NEXT_PUBLIC for AirMouse client)
NEXT_PUBLIC_DENON_IP=192.168.1.xxx           # Denon/Marantz AVR IP
NEXT_PUBLIC_ROKU_IP=192.168.1.xxx            # Roku device IP
NEXT_PUBLIC_GAMESTREAM_IP=192.168.1.xxx      # GameStream PC IP (Windows/EventGhost only)
NEXT_PUBLIC_TPLINK_DEVICES=[{"id":"basement","label":"Basement","ip":"192.168.1.xxx","kind":"dimmer"}]
```

See `.env.example` for complete setup examples covering Linux-as-host, Mac-as-host with remote Linux HTPC, and Windows-as-host configurations.

When `NEXT_PUBLIC_HTPC_IP` matches `NEXT_PUBLIC_HOST_IP`, commands execute locally — this is the same-machine case regardless of OS. When they differ, Linux commands are forwarded to `linux/htpc-agent` on the HTPC. Always set both vars; there's no special case per platform.

```bash
npm run dev
```

Then open `http://<server-ip>:3000` in a mobile browser. A QR code is available in the app for easy phone connection.

---

### Device setup

#### Denon / Marantz AVR

Enable network control via Telnet in the receiver's network settings. The exact menu path varies by model but is typically **Network → Network Control → Always On** (or similar). The receiver must be assigned a static IP or DHCP reservation.

> *Consult your receiver's manual for the specific setting. Most Denon and Marantz AVRs with network connectivity support Telnet control on port 23.*

The app uses Denon Quick-presets (MSQUICK) for sound modes. Save them as follows:
- **MSQUICK1** — Stereo (Pure Direct)
- **MSQUICK2** — Dolby Surround
- **MSQUICK3** — Multi-ch In
- **MSQUICK4** — Dolby Surround (Atmos/DTS-X)

> **Protocol reference:** Denon publishes model-specific command PDFs on their asset server. The command set is largely consistent across the X-series lineup — search for your model at [assets.denon.com](https://assets.denon.com) or use the [AVR-X2300W / X-series compatible protocol sheet (Ver 8.6.0)](https://assets.denon.com/documentmaster/uk/avr1713_avr1613_protocol_v860.pdf) as a reference. Commands cover volume, input selection, sound modes, zone control, and more.

#### Roku

Enable ECP in **Settings → System → Advanced system settings → External control → ECP**. Assign a static IP or DHCP reservation.

> **Protocol reference:** [Roku External Control Protocol (ECP) — official developer docs](https://developer.roku.com/dev/docs/external-control-api). Covers keypress, app launch, media playback, device query, and input switching endpoints — all used over HTTP on port 8060.

#### PC — Linux (Wayland / X11)

See **[linux/README.md](linux/README.md)** for the full Linux setup guide, covering ydotool, shell scripts, EDID override, PipeWire audio, Caddy HTTPS, systemd services, and the `htpc-agent` for remote HTPC control.

#### PC — Windows (EventGhost)

See **[windows/README.md](windows/README.md)** for the Windows setup guide.

#### PC — Linux X11 and macOS (robotjs)

[`@jitsi/robotjs`](https://github.com/jitsi/robotjs) is a native Node addon and installs automatically via `npm install`. It requires X11 or a macOS display server at runtime — it is not compatible with Wayland (ydotool is used there instead). X11 and macOS platforms support keystroke, AirMouse, and mouse control only — display/audio presets and app launching require the Linux shell scripts and are not available on these platforms.

**macOS — Spotlight / Secure Input Mode:** robotjs injects keyboard events via `CGEventPost(kCGSessionEventTap, …)`, which macOS Secure Input Mode (SIM) silently drops. Any SIM-protected field — most notably Spotlight search — receives no input. To work around this, character typing on macOS goes through a vendored pre-compiled binary (`native/libnut-macos.node`, extracted from [`@nut-tree/libnut-darwin`](https://github.com/nicktindall/nut.js) v2.5.2). libnut posts via `CGEventPost(kCGHIDEventTap, …)`, which inserts events at the HID level *before* the SIM filter runs, so keystrokes reach Spotlight correctly. The binary is a NAPI universal build (x86_64 + arm64) and is ABI-stable across Node versions. Special keys, media keys, and mouse control still go through robotjs — only character typing is routed through libnut.

#### TP-Link Kasa smart home

Configure devices with `NEXT_PUBLIC_TPLINK_DEVICES`, a JSON array of objects with `id`, `label`, `ip`, `kind`, and optional `childId`. Supported `kind` values are `plug`, `switch`, and `dimmer`. Leave the variable unset to hide the smart-home UI entirely. Devices must be on the same LAN; all communication happens locally with no cloud dependency.

*TODO: How to find the child IDs for TP-Link smart strips (currently requires a discovery script or the Kasa app's device info). I think i just curled the switch ips with some command and got a device info object back*

---

## Project structure

```
src/
  api-modules/       # Server-side device clients (Denon Telnet, robotjs state, TP-Link)
  components/
    RemotePanels/    # Denon, Roku, PC, SmartHome panels + shared primitives
    Sensors/         # Orientation sensor wrappers
    UI/              # Generic UI components (Dpad, buttons, swipe detector, etc.)
  constants/         # Keystroke enums, device configs, command maps
  context/           # React contexts for Denon and TP-Link state
  hooks/             # usePlatform, useRokuChannelIcon
  native/            # Pre-compiled native binaries (libnut-macos.node)
  pages/
    api/             # Next.js API routes → device backends
  types/             # Shared domain types and API response types
  utilities/         # HTTP client, sensor utilities, misc helpers
```

---

## License

MIT

### Third-party components

`native/libnut-macos.node` is a pre-compiled binary extracted from [`@nut-tree/libnut-darwin`](https://github.com/nicktindall/nut.js) v2.5.2, © nicktindall and contributors. It is distributed under the **Apache License 2.0** — see [`native/LICENSE`](native/LICENSE).
