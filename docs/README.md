# MIRU Documentation

Welcome to the MIRU documentation collection! This folder contains comprehensive guides for developers and users of the MIRU application.

## Available Documents

### 📖 For Developers

1. **[architecture.md](./architecture.md)** - Understanding MIRU's structure, technology stack, and component model
2. **[api.md](./api.md)** - Complete API reference with TypeScript types and Rust commands
3. **[contributing.md](./contributing.md)** - Guidelines for contributing code, pull requests, and development workflow
4. **[setup.md](./setup.md)** - Installation instructions, build commands, and troubleshooting

### 🔧 OpenCode Agents

The `.opencode/agents/` folder contains configuration for OpenCode agents:

1. **[general.md](../.opencode/agents/general.md)** - General developer agent capabilities and guidelines
2. **[search.md](../.opencode/agents/search.md)** - Search agent optimized for codebase exploration

### 📘 Main Guide

**[AGENTS.md](../AGENTS.md)** in the repository root serves as the comprehensive development guide covering:
- Application overview
- Architecture diagrams
- State management patterns
- Component hierarchy
- Feature implementations
- Best practices and debugging tips

## Documentation Structure

```
docs/
├── README.md          # This file - documentation index
├── architecture.md    # App structure and technology overview
├── api.md            # Public API and type definitions
├── contributing.md   # Contribution guidelines
└── setup.md          # Installation and build instructions

.opencode/agents/
├── general.md        # General agent capabilities
└── search.md         # Search agent for file exploration
```

## Navigation

- **New Developers**: Start with [architecture.md](./architecture.md) and [contributing.md](./contributing.md)
- **API Users**: See [api.md](./api.md) for type definitions and command references  
- **Build Issues**: Check [setup.md](./setup.md) for troubleshooting
- **OpenCode Setup**: Read [AGENTS.md](../AGENTS.md) and agent files in `.opencode/agents/`

## Quick Links

- Repository: https://github.com/z3lc/MIRU
- Releases: https://github.com/z3lc/MIRU/releases
- AGENTS.md: /home/zel/Documents/Miru/AGENTS.md

## Notes

- All documentation reflects the actual codebase—no assumptions were made
- `ios-release-notes.md` is user data and must not be modified
- The app supports Linux x86_64 with Tauri-based packaging (deb, rpm, pacman)

---

Made with ❤️ for the MIRU community.
