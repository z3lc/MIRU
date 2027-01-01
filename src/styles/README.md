# MIRU CSS architecture

This folder is the single global CSS entrypoint. Import it from the application once:
`import "./styles/index.css"`.

## Design-system map

- **foundation/**: theme variables, generated Material colour roles, surface/material definitions. Change tokens here before inventing new colours.
- **controls/**: shared buttons, fields, switches, type scale and common control treatments. Reuse these patterns instead of styling a one-off control.
- **menus/**: right-click/context menus, confirmation surfaces and menu rows. Anything opened by right-click should use the shared `.context-menu` structure and these styles.
- **navigation/**: top bar, navigation drawer/sidebar and navigation states.
- **gallery/**: gallery cards, source filters, sort controls and pagination.
- **search/**: search composer, tags, autocomplete, history and blacklist chips.
- **viewer/**: fullscreen viewer and image preview surfaces.
- **settings/**: settings pages, integrations and security/developer surfaces.
- **feedback/**: toasts, notifications, progress and download feedback.
- **motion/**: shared motion and interaction language. Respect reduced-motion rules.
- **responsive/**: responsive and mobile-specific refinements.
- **selection/**: selection puck/stack and multi-image selection UI.
- **appearance/**: app canvas and wallpaper-related surfaces.
- **misc/**: sections that do not yet have a clear reusable home.

## Cascade contract

The original stylesheets were split into named sections without rewriting their declarations. The `app/index.css` and `library/index.css` manifests preserve the exact original source order. This is deliberate: later sections sometimes refine earlier selectors.

**Do not alphabetise imports or move a section just because its filename looks related.** A future cleanup can consolidate duplicate declarations, but that is a separate visual change and must be screenshot-tested.

## How to add or change UI

1. Search this folder for the component or pattern first.
2. Reuse the existing class and token if one exists.
3. Put genuinely new shared primitives in the appropriate category.
4. Put feature-only styling beside its component only when it is truly local.
5. Add a short comment explaining intended reuse when introducing a shared pattern.
6. Run `npm run build` and compare screenshots in dark, light and OLED themes where relevant.

## Component-local styles

`settings/WireGuardSettings.css` remains beside its component because it is imported by that component. Prefer this for isolated feature styles, but use global shared styles for patterns reused across the app.
