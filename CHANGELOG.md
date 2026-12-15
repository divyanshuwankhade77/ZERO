# Changelog

Versions follow [Semantic Versioning](https://semver.org): the first number changes for big changes that break something, the second for new features, the third for fixes.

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
