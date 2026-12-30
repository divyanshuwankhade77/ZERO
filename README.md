![Zero: Remember every command? You don't have to. Your desktop mentor.](docs/banner.png)

# Zero

[![Build](https://github.com/divyanshuwankhade77/ZERO/actions/workflows/build.yml/badge.svg)](https://github.com/divyanshuwankhade77/ZERO/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff5b2e)](LICENSE)

Zero is a floating AI assistant for your desktop. It helps beginners understand **Linux commands, Windows, networking and cybersecurity basics**, one simple step at a time.

🌐 **Website:** [divyanshuwankhade77.github.io/ZERO](https://divyanshuwankhade77.github.io/ZERO/)

## Download

| Your system | File |
|---|---|
| **Windows 10 / 11** | [Zero-Setup-1.0.2.exe](https://github.com/divyanshuwankhade77/ZERO/releases/download/v1.0.2/Zero-Setup-1.0.2.exe) |
| **Kali, Ubuntu, Debian** | [zero_1.0.2_amd64.deb](https://github.com/divyanshuwankhade77/ZERO/releases/download/v1.0.2/zero_1.0.2_amd64.deb) |
| **Other Linux** | [zero-1.0.2-linux-x64.tar.gz](https://github.com/divyanshuwankhade77/ZERO/releases/download/v1.0.2/zero-1.0.2-linux-x64.tar.gz) |

All files are for 64-bit Intel/AMD computers. [How to install](#install)

![Zero explaining which program uses port 8080](docs/screenshot.png)

## What it does

- **Explains step by step.** Every step, numbered, with its command, what it does and what you should see. Risky steps get a red warning.
- **Reads your errors.** Paste an error and Zero tells you what it means and what to check.
- **Learns any GitHub repo.** Add different public repos and ask about them.
- **Floats on your screen.** The mini chat stays above your other apps.
- **Works offline or online.** Use a free AI on your own computer, or a [free Groq key](#recommended-groq-free-and-fast) online.

## What it solves

- You don't have to remember every command.
- You don't have to guess whether a command is safe: Zero warns you about risky ones.
- You don't have to search for the right steps: Zero finds out which system you use and answers for it.

**Zero never runs commands for you.** You read them, copy them and decide.

## Add GitHub repos

Want to use a tool from GitHub but don't understand its page?

1. Click **+** next to **Saved repos**, or paste a GitHub link into the chat.
2. Ask in plain words: *"What does this do?"* or *"How do I install it?"*
3. Add as many different repos as you like. Mention one by name in any chat and Zero uses it.

Zero also checks whether an install command really belongs to that project, and warns you if it doesn't. Only public repos work.

## Mini chat

Click **Mini chat** at the top. Drag the little mascot anywhere, click it to ask something, and press Esc to shrink it again.

The mini chat and the main window always show the same chat. Click the list button in the mini chat to see all your saved chats and open any of them.

Press **Ctrl + Alt + Z** anywhere to open or close the mini chat. The first time, Zero opens the full window so you can set up an AI. After that it starts as the mini chat. You can change both in **Settings**.

![The mini chat: the floating mascot and its small chat window](docs/mini-chat.png)

## Dark mode

Click the moon in the bottom left corner, or choose Light, Dark or Same as system in Settings.

![Zero in dark mode](docs/screenshot-dark.png)

## Install

### Windows

1. Open `Zero-Setup-1.0.2.exe` and follow the steps. Keep about 1 GB free on your C: drive.
2. If you see "Windows protected your PC", check that you downloaded the file from this page, then click **More info > Run anyway**. This appears because the installer isn't signed.

### Kali, Ubuntu, Debian

Open a terminal in the folder with the download:

```bash
sudo apt install ./zero_1.0.2_amd64.deb
```

Then open **Zero** from the app menu, or type `zero` (without sudo). To remove it: `sudo apt remove zero-mentor`

### Other Linux

```bash
tar -xzf zero-1.0.2-linux-x64.tar.gz
./zero-1.0.2-linux-x64/start-zero.sh
```

### Choose an AI

Zero needs an AI to answer.

#### Recommended: Groq (free and fast)

The easiest way to start. Nothing big to download, and it works well on slower computers.

1. Open [console.groq.com/keys](https://console.groq.com/keys), sign in, and create an API key.
2. In Zero, open **Settings** and choose **Groq**.
3. Paste your key. Zero then loads the list of models.
4. Pick a model and click **Save & test**.

The free plan has a limit per minute and per day. Your questions are sent to Groq, so don't paste passwords or private data. Keep your key secret: never share it or put it on GitHub.

**Prefer to stay offline?** Use Ollama instead. It's free too, and your chats never leave your computer.

#### All choices

| Service | Cost | Key |
|---|---|---|
| **Groq (recommended)** | Free plan with limits, very fast | [Get a key](https://console.groq.com/keys) |
| [Ollama](https://ollama.com/download) (best for offline), LM Studio, Jan, llama.cpp | Free, works offline | Not needed |
| Google Gemini | Free plan; Google uses free-plan messages to improve its products | [Get a key](https://aistudio.google.com/apikey) |
| OpenRouter | Some free models, daily limit | [Get a key](https://openrouter.ai/settings/keys) |
| Other | Depends on the service | Any OpenAI-compatible API |

For Ollama, install it and run `ollama pull llama3.2` (about 2 GB). It needs around 8 GB of memory. Then click **Refresh** in Zero's Settings. Free plans were checked in December 2026 and can change.

## Supported systems

| System | How each new version is checked |
|---|---|
| Windows | Built, installed and started automatically |
| Ubuntu 22.04 and 24.04 | Installed and started automatically |
| Debian 12 and 13, Kali | Installed and started automatically in a container |
| Fedora, Arch and others (`.tar.gz`) | **Not tested.** It may work |
| macOS, ARM computers | Not supported |

The automatic checks open both windows and test system detection, saving and dark mode. They don't ask an AI real questions. Results are on the [Actions page](https://github.com/divyanshuwankhade77/ZERO/actions).

## Privacy and safety

- Chats stay on your computer. With an online AI, your messages go to that service.
- In **Settings**, you can export all your chats to one file or delete them all.
- API keys are encrypted by your system and never shown again. On Linux without a keyring, Zero forgets them when you close it.
- AI can be wrong. Read a command before you run it, and only test systems you own or have permission to test.

Your data is in `%APPDATA%\Zero` on Windows and `~/.config/Zero` on Linux. More in [SECURITY.md](SECURITY.md).

## For developers

Built with Electron, React, TypeScript and Tailwind CSS. You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/divyanshuwankhade77/ZERO.git
cd ZERO
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Start Zero while you work on it |
| `npm test` | Run the tests |
| `npm run typecheck` | Check the types |
| `npm run dist` | Build the Windows installer (on Windows) |
| `npm run dist:linux` | Build the Linux packages (on Windows or Linux) |

### Project structure

```
ZERO/
├─ .github/workflows/   automatic builds, checks and releases
├─ docs/                pictures for this page
├─ resources/           app icon
├─ src/
│  ├─ main/             windows, AI services, GitHub repos, settings, saved chats
│  ├─ preload/          the small, safe bridge between the app and its window
│  ├─ renderer/         what you see: main window, mini chat, styles
│  └─ shared/           types and command safety rules used by both sides
├─ tests/               automated tests
└─ tools/               Linux packaging, start-up check, small dependency fixes
```

### Versions

Zero uses [Semantic Versioning](https://semver.org). Changes are in [CHANGELOG.md](CHANGELOG.md). To make a new version:

1. Change the version with `npm version <new version> --no-git-tag-version`.
2. Update the download links above and add the version to `CHANGELOG.md`. `npm test` checks both.
3. Commit, then push a tag such as `v1.0.2`. GitHub builds and tests everything and prepares a **draft** release.
4. Look it over and press **Publish**.

## License

[MIT](LICENSE) © 2026 Divyanshu Wankhade
