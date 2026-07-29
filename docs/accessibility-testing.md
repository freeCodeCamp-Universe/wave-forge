# Accessibility Testing

WaveForge uses two automated checks as part of its accessibility workflow:

- `eslint-plugin-jsx-a11y` for static React/JSX accessibility feedback.
- `@axe-core/playwright` for browser-level WCAG A/AA checks in Playwright.

These checks support manual review. They do not replace keyboard testing, screen reader testing, contrast review for canvas-rendered UI, or the checklist in `docs/accessibility-audit-checklist.md`.

## Run JSX Accessibility Linting

```bash
npm run lint:a11y
```

This runs ESLint against JSX/TSX source files with the focused config in `eslint.a11y.config.js`. The recommended `jsx-a11y` rules are enabled as warnings so the team can adopt the checks without immediately bundling broad UI remediation into unrelated work.

Use this check when creating or reviewing:

- icon-only buttons
- custom controls
- forms and validation messages
- menus, dialogs, and popovers
- keyboard handlers
- semantic markup

## Run Browser Accessibility Tests

```bash
npm run test:a11y
```

This runs the Playwright axe test in `e2e/accessibility.spec.ts`. The test opens the main app startup view and compares axe output against the current known baseline. This catches new automated violations while the existing audited issues are fixed incrementally.

When adding more tests, prefer focused scans for stable user-facing states:

- startup dialog
- projects dialog
- timeline
- piano roll
- mixer
- inspector

## Expected Workflow

1. Run `npm run lint:a11y` while developing React UI.
2. Run `npm run test:a11y` before opening a pull request.
3. If axe fails because of a new violation, fix the reported issue before updating the baseline.
4. For canvas-heavy views, pair axe with manual checks for keyboard access, readable labels, focus behavior, and contrast.

## Notes

- Automated tools catch many common issues, but they cannot prove that WaveForge is accessible.
- Canvas-rendered controls still need explicit semantic equivalents or keyboard-operable alternatives.
- Color contrast for timeline, piano roll, meters, and other canvas-drawn UI should be checked visually in both themes.
