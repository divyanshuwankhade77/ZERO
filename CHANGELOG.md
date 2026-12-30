# Changelog

Versions follow [Semantic Versioning](https://semver.org): the first number changes for big changes that break something, the second for new features, the third for fixes.

## [1.0.2] - 2026-12-30

### New

- Settings are arranged into clear sections
- Press Ctrl + Alt + Z anywhere to open or close the mini chat. You can turn this off in Settings
- After the first start, Zero opens as the mini chat. The first start still shows the full window, to set up an AI
- Export all your chats to one file, or delete them all, from Settings
- Settings shows the version and a support email, and a link to check for updates
- Zero now has a website: https://divyanshuwankhade77.github.io/ZERO/

### Changed

- Red warnings are softer and easier on the eyes, but still clear

## [1.0.1] - 2026-12-28

### New

- The mini chat has a list of all your saved chats. Open any old chat and keep going, or start a new one
- The mini chat and the main window always show the same chat. Open a chat, or start a new one, in either window and the other follows
- Answers now give every step at once, numbered Step 1, Step 2 and so on, each with its command, what it does and what you will see
- Errors are fixed step by step too: check the cause, fix it, then check that it works
- Warnings before risky steps are now bright red, so they can't be missed

### Fixed

- A reply sent in one window now shows in the other window too
- Reopening the mini chat brings back the chat you were on
- When both windows add to the same chat, every message is kept, in order
- While one window is answering, the other shows it and waits, so two questions can't clash

### Security

- Updated Electron to 45.8.2, which includes the latest Chromium security fixes

## [1.0.0] - 2026-12-15

The first official release, for Windows and Linux.

### What you get

- Step-by-step help for Linux, Windows, networking and cybersecurity basics
- Works offline with Ollama, LM Studio, Jan or llama.cpp, or online with Groq, Google Gemini, OpenRouter and others
- Add different GitHub repos and ask about them in plain words
- Floating mini chat
- Light and dark mode
- Finds out which system you use by itself
- Warnings before risky commands

### Fixed

- A damaged chat file is kept as a copy instead of being overwritten
- A README or pasted text made to freeze the app no longer can
- Compressed downloads can't grow past the size limit
- The window always appears, even if the first load is slow or fails
- The Linux package sets up its sandbox correctly on systems that limit it for normal users
