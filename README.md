# Newton-AntiGravity

<p align="center">
  <img src="media/icon.png" alt="Newton-AntiGravity Logo" width="128" />
</p>

<h1 align="center">Newton-AntiGravity</h1>

<p align="center">
  <strong>Unleash Your AI Agents. Zero Interruptions.</strong>
</p>

<p align="center">
  <a href="https://github.com/Jasonzld/Newton-AntiGravity/blob/master/LICENSE">
    <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License" />
  </a>
  <a href="https://github.com/Jasonzld/Newton-AntiGravity/releases">
    <img src="https://img.shields.io/badge/Version-2.0.0-green?style=for-the-badge" alt="Version" />
  </a>
</p>

<p align="center">
  <a href="https://github.com/Jasonzld/Newton-AntiGravity">GitHub</a>
</p>

---

## What is Newton-AntiGravity?

**Newton-AntiGravity** transforms your AI coding experience by eliminating repetitive approval prompts. It automatically accepts file edits, executes terminal commands, and recovers stuck agents—letting your AI work **continuously and autonomously**.

> **100% Free. No Paywalls. All Features Unlocked.**

---

## What's New in v2.0.0

This version includes major architectural improvements and bug fixes:

### Core Improvements

| Category | Enhancement |
|:---|:---|
| **CDP Reconnection** | Exponential backoff reconnection strategy (1s-30s, max 5 attempts) |
| **Parallel Port Scanning** | 10-port concurrent scanning for faster CDP discovery |
| **Health Check** | Automatic connection monitoring every 10 seconds |
| **Memory Leak Fix** | Pending messages cleanup every 30 seconds |
| **Selector Resilience** | Multi-level fallback selectors for UI changes |
| **Button Validation** | Context and size validation to prevent mis-clicks |
| **Race Condition Fix** | WeakSet tracking and debouncing for clicked elements |
| **XSS Prevention** | Replaced innerHTML with safe DOM manipulation |
| **Instance Lock** | Improved lock manager with heartbeat mechanism |
| **Unified Config** | Centralized configuration with environment variable support |

### Environment Variables

| Variable | Default | Description |
|:---|:---|:---|
| `AUTO_ALL_CDP_START_PORT` | 9000 | CDP scan start port |
| `AUTO_ALL_CDP_END_PORT` | 9050 | CDP scan end port |
| `AUTO_ALL_VERBOSE` | false | Enable verbose logging |

---

## Status Bar Modes

The extension lives in your status bar with clear, intuitive icons:

| Icon | Mode | Description |
|:---:|:---|:---|
| `$(zap) OFF` | **Disabled** | Extension is off. Click to enable. |
| `ON` | **Single Tab** | Monitors the active AI agent tab only. |
| `Multi` | **Multi-Tab** | Monitors ALL agent tabs simultaneously. Perfect for Agent Manager mode. |

### How to Use

1. **Click the status bar icon** to cycle through modes: `OFF → ON → Multi → OFF`
2. **Hover over the icon** to see current state and access settings
3. **Click "Open Settings"** in the tooltip to access the dashboard

### When to Use Each Mode

| Mode | Best For |
|:---|:---|
| **ON** | Single agent workflows. Light on resources. |
| **Multi** | Agent Manager with multiple concurrent agents. All tabs monitored in parallel. |

---

## Dashboard

<p align="center">
  <img src="media/dashboard-overview.png" alt="Impact Dashboard" width="700" />
</p>

The sleek **Impact Dashboard** tracks your productivity gains in real-time:
- **Clicks Saved** — Total manual approvals automated
- **Time Saved** — Minutes recovered from interruptions
- **Sessions** — Active AI sessions monitored
- **Blocked** — Dangerous commands prevented

---

## Key Features

| Feature | Description |
| :--- | :--- |
| **Auto-Accept File Edits** | Instantly applies AI-suggested code changes without clicking "Accept" |
| **Auto-Execute Commands** | Runs terminal commands automatically—no more "Run" button clicks |
| **Auto-Recover Agents** | Detects and retries when AI agents get stuck or fail |
| **Single & Multi-Tab Modes** | Choose between focused single-tab or parallel multi-tab monitoring |
| **Safety Blocklist** | Prevents dangerous commands like `rm -rf /` from running |
| **Impact Dashboard** | Visual stats on time and clicks saved |
| **Smart Tooltip** | Hover for quick status and one-click settings access |
| **Auto-Recovery** | Detects when CDP is lost and prompts to restore connection |
| **CDP Reconnection** | Automatic reconnection with exponential backoff |
| **Parallel Scanning** | Fast CDP port discovery with concurrent scanning |

---

## Safety First

Automation doesn't mean reckless execution. The built-in **Safety Rules** system blocks dangerous patterns:

```
rm -rf /
rm -rf ~
rm -rf *
format c:
del /f /s /q
rmdir /s /q
:(){ :|:& };:
dd if=
mkfs.
> /dev/sda
chmod -R 777 /
curl | sh
wget | sh
sudo rm -rf
```

Fully customizable—add your own blocked patterns via the dashboard.

---

## Installation

### From VSIX File
```bash
code --install-extension newton-antigravity-2.0.0.vsix
# or for Antigravity IDE
antigravity --install-extension newton-antigravity-2.0.0.vsix
```

### Verify Installation
Look for **`ON`** or **`$(zap) OFF`** in your status bar.

---

## Usage

### Status Bar Controls
- **Left-click**: Cycle through modes (OFF → ON → Multi → OFF)
- **Hover**: See current state + click to open settings

### Command Palette
Press `Ctrl+Shift+P` and search for:

| Command | Description |
| :--- | :--- |
| `Newton-AntiGravity: Toggle ON/OFF` | Enable/disable automation |
| `Newton-AntiGravity: Toggle Multi-Tab Mode` | Switch between Single and Multi mode |
| `Newton-AntiGravity: Settings` | Open the Impact Dashboard |

---

## Supported IDEs

| IDE | Status |
| :--- | :--- |
| **Antigravity** | Fully Tested |
| **VS Code** | Fully Tested |
| **Cursor** | Fully Tested |

---

## Antigravity Manager Compatibility

If you use **Antigravity Manager** to switch between accounts, the extension works seamlessly. For best results, ensure your Manager config (`~/.antigravity_tools/gui_config.json`) includes:

```json
{
  "antigravity_executable": "C:\\Users\\YourUser\\AppData\\Local\\Programs\\Antigravity\\Antigravity.exe",
  "antigravity_args": ["--remote-debugging-port=9000"]
}
```

This ensures Antigravity is always launched with CDP (Chrome DevTools Protocol) enabled, which the extension requires for auto-accepting actions.

> **Note**: If CDP is lost (e.g., Antigravity restarted without the flag), the extension will detect this and automatically attempt reconnection with exponential backoff.

---

## Acknowledgements

### Original Authors

This project is a fork and enhancement of the following projects:

| Project | Author | Contribution |
|:---|:---|:---|
| [AUTO-ALL-AntiGravity](https://github.com/ai-dev-2024/AUTO-ALL-AntiGravity) | **ai-dev-2024** | Original AUTO-ALL implementation |
| [auto-accept-agent](https://github.com/Munkhin/auto-accept-agent) | **MunKhin** | Original auto-accept concept |

### What's Different in Newton-AntiGravity

| Issue in Original | Fix in Newton |
|:---|:---|
| CDP disconnection causes permanent failure | Exponential backoff reconnection (1s-30s) |
| Sequential port scanning is slow | Parallel 10-port concurrent scanning |
| No connection health monitoring | 10-second health check interval |
| Memory leaks in pending messages | 30-second cleanup timer |
| CSS selectors break on UI updates | Multi-level fallback selector strategy |
| Button mis-clicks on wrong elements | Context + size validation |
| Race conditions during rapid clicks | WeakSet tracking + debouncing |
| innerHTML XSS vulnerability | Safe DOM manipulation |
| Unreliable instance locking | Heartbeat-based lock manager |
| Hardcoded configuration values | Centralized config with env var support |

Full credit to the original authors for the foundational work.

---

## License

MIT License — Open and free forever.

<p align="center">
  Made with love for the AI community
</p>
