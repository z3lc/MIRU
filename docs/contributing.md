# Contributing to MIRU

## Welcome!

Thank you for your interest in contributing to MIRU! This document will help you get started with development.

## Getting Started

### Prerequisites

1. **Rust** (stable version) - For the Tauri backend
2. **Node.js 20.19+ or 22.12+** - For the React frontend
3. **npm** - Package manager for dependencies
4. **Tauri prerequisites** - See [official docs](https://v2.tauri.app/start/prerequisites/)

### Setup Local Development

```bash
# Clone and enter repository
git clone https://github.com/z3lc/MIRU.git
cd MIRU

# Install frontend dependencies
npm ci

# Start development servers
npm run dev      # Frontend dev server
npm run tauri dev  # Tauri app with hot reload
```

## Code Style Guidelines

### Frontend (TypeScript/React)

1. **Component Naming**: PascalCase (`Gallery`, `ImageViewer`)
2. **File Organization**: 
   - `/components/` for UI components
   - `/hooks/` for custom React hooks  
   - `/features/` for feature-specific modules
   - `/lib/` for utility functions

3. **Hooks Pattern**:
```typescript
export function useFeatureName(initialState: Type) {
  const [state, setState] = useState(initialState);
  
  // Add logic here
  
  return { state, setState, ...otherReturnValues };
}
```

4. **Props**: All components should accept props via TypeScript interface or type annotation

5. **Imports**: Sort imports (React, types, utilities) at top of file

### Backend (Rust)

1. **Command Naming**: Snake_case with underscores (`search_boorus`, `warp_status`)
2. **Error Handling**: Use `anyhow` or define custom error types
3. **Type Definitions**: Structs with serde derives for JSON serialization

### CSS/Styling

1. **Variables**: Define in `:root` and override with class selectors
2. **Naming**: Use kebab-case (`--glass-blur`, `--accent-color`)
3. **Organization**: Related variables grouped together

## Development Workflow

### Adding a New Feature

1. **Determine Where It Belongs**
   - UI component → `/src/components/`
   - State logic → `/src/hooks/`
   - Backend functionality → `/src-tauri/src/`

2. **Create Types First**
   Add TypeScript types before implementing logic

3. **Implement the Feature**
   - Frontend: Use hooks and state management
   - Backend: Register Tauri commands in `lib.rs`

4. **Test Manually**
   Run with `npm run tauri dev` and test thoroughly

5. **Document Changes**
   Update README or relevant docs if needed

### Adding a Booru Source

1. Create an entry in `/src/booru.ts`:
```typescript
export const SOURCES = [
  "Danbooru",      // Existing
  "YourNewSource", // New addition
];
```

2. Implement the source logic in Rust backend (check existing implementations)

3. Add to sources settings panel UI

4. Test with actual searches

### Adding Settings Options

1. Update `src/types/settings.ts`:
   - Add new field to `Settings` type
   
2. Update `/src/lib/settings.ts`:
   - Add default value to `DEFAULT_SETTINGS`
   
3. Create or update the settings panel component
   - Location: `/src/settings/`

## Testing

### Manual Testing Checklist

- [ ] Search works on all enabled sources
- [ ] Pagination loads correctly
- [ ] Images load from cache and direct URLs
- [ ] WARP toggles without crashing
- [ ] PhotoPrism auth works (if implemented)
- [ ] Downloads save correctly to disk
- [ ] Settings persist after app restart

### Common Bugs to Watch For

1. **Duplicate Posts**: Ensure `postKey()` is used for deduplication
2. **WARP State**: Always check `warpConnected` before searches
3. **Cache Invalidation**: Reset when search identity changes
4. **TypeErrors**: Check imported types match usage

## Code Review Process

1. Create a feature branch from main:
   ```bash
   git checkout -b feature/new-feature-name
   ```

2. Make your changes, commit with clear messages

3. Push to GitHub and create a Pull Request

4. PR should include:
   - What the change does
   - Why it's needed
   - Any relevant links or context
   - Screenshots if UI changes

## Areas for Contribution

### High Priority
- **Bug Fixes**: Report issues, implement fixes
- **Documentation**: Improve README and doc files
- **Testing**: Add test cases for critical paths

### Medium Priority
- **New Booru Sources**: Add support for new image boards
- **UI Improvements**: Polish animations, accessibility
- **Performance**: Optimize image loading and caching

### Nice to Have
- **Dark/Light Theme Variants**: New color schemes
- **Language Support**: i18n implementation
- **Mobile Considerations**: PWA enhancements

## Important Notes

⚠️ **DO NOT MODIFY** `ios-release-notes.md` - This contains user data that must remain untouched.

⚠️ **Always Verify**: Check your changes work with actual booru sources before committing.

⚠️ **Type Safety**: Keep TypeScript strict mode enabled; add types for new functionality.

## Resources

- **Main Repository**: https://github.com/z3lc/MIRU
- **GitHub Releases**: https://github.com/z3lc/MIRU/releases
- **Tauri Documentation**: https://tauri.app/v1/guides/
- **React Documentation**: https://react.dev/

## Questions?

Open an issue in the GitHub repository if you have questions about contributing or want to discuss ideas.
