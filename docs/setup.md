# MIRU Setup Guide

## Quick Start

### Minimum Requirements

- **Rust** 1.92+ (stable edition)
- **Node.js** 20.19+ or 22.12+
- **npm** 10.x+
- **Tauri prerequisites** for Linux:
  - `libwebkit2gtk-4.1-0`
  - `libwebkit2gtk-4.1-dev`
  - `libgtk-3-dev`
  - `libayatana-appindicator3-dev`
  - `libappindicator-gtk3-dev`

### Installation (Linux)

```bash
# Install Rust (if not already installed)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# Add to your shell's PATH (e.g., ~/.bashrc or ~/.zprofile)
source $HOME/.cargo/env

# Install Node.js via package manager
# Debian/Ubuntu: sudo apt install nodejs npm
# Or use nvm for version management

# Clone the repository
git clone https://github.com/z3lc/MIRU.git
cd MIRU

# Install project dependencies
npm ci

# Run development mode
npm run tauri dev
```

### Build Production App

```bash
# Build frontend first
npm run build

# Build Tauri app with Rust backend
npm run tauri build

# Output location: src-tauri/target/release/bundle/
# Contains: deb, rpm, pacman packages for Linux
```

## Platform-Specific Notes

### Linux

MIRU currently targets Linux x86_64. The packaging system produces:
- **deb**: Ubuntu/Debian compatible
- **rpm**: Fedora/RHEL/CentOS compatible  
- **pacman**: Arch Linux compatible

### Docker Support

You can build MIRU in a Docker container with Rust and Node.js pre-installed. See the repository's CI configuration for example `Dockerfile` patterns.

## Troubleshooting Build Issues

### Common Errors

1. **"cargo: error while looking at package spec file location"**
   - Missing system dependencies like `webkit2gtk-4.1`
   - Solution: Install Tauri prerequisites for your distribution

2. **"node_modules missing"**
   - Run `npm ci` (not `npm install`) in the project root

3. **"Tauri dev failed to start"**
   - Check if Aether binary exists at `src-tauri/binaries/aether`
   - Verify all Tauri system libraries are installed

4. **Rust version incompatible**
   - Ensure you have Rust stable 1.92+
   - Run `rustup update` to refresh toolchain

### Development Tips

- Keep dev server running for hot reload
- Console output shows both frontend and backend logs
- Check terminal for Tauri command errors when building

## Verify Installation

Run these commands to confirm everything is set up:

```bash
# Check Node.js version
node --version  # Should be 20.19+ or 22.12+

# Check npm version
npm --version   # Should be 10.x+

# Check Rust version
rustc --version  # Should show rustc 1.92+

# Navigate to project and verify dependencies
cd MIRU
npm ci           # Install frontend deps

# Start development server
npm run tauri dev
```

If the app starts without errors, your setup is complete!

## License

MIRU is distributed under the [PolyForm Noncommercial License 1.0.0](LICENSE). See `src-tauri/Cargo.toml` and package.json for full license information.

## Credits

Made with &lt;3 by Zel (z3lc)

For more information, see the main README.md or visit the GitHub repository: https://github.com/z3lc/MIRU
