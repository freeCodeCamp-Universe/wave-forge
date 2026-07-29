# WaveForge Accessibility Audit Checklist

Use this checklist for feature reviews, release audits, and accessibility bug fixes. The target is WCAG 2.2 Level A and AA. WCAG is organized around four principles: content must be perceivable, operable, understandable, and robust. For Level AA conformance, all Level A and Level AA success criteria must be satisfied.

Primary references:

- WCAG 2.2 Recommendation: https://www.w3.org/TR/WCAG22/
- W3C WCAG overview: https://www.w3.org/WAI/standards-guidelines/wcag/
- What's new in WCAG 2.2: https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/

## Audit Setup

- Test with keyboard only: Tab, Shift+Tab, Enter, Space, Escape, arrow keys, Home, End, and documented app shortcuts.
- Test with at least one screen reader path: VoiceOver on macOS or NVDA on Windows.
- Test both light and dark themes.
- Test zoom/reflow at 200% browser zoom and narrow responsive widths.
- Test reduced motion with `prefers-reduced-motion: reduce`.
- Test core DAW flows: startup, new project, open project, save/save as, timeline editing, piano roll editing, mixer controls, inspector controls, dialogs, menus, notifications, and exports.
- Record findings in `docs/accessibility-audit-report-template.md`.

## Semantic HTML

Check:

- Landmarks describe the app structure: header, main workspace, transport, status, complementary inspector.
- Native elements are preferred over custom roles when possible.
- Custom interactive regions expose the right role, name, state, and keyboard behavior.
- Canvas-heavy surfaces provide accessible names, keyboard alternatives, and visible state outside color alone.
- Headings inside dialogs and complex panels describe the current task.

Good:

```tsx
<main className="app-main">
  <section role="region" aria-label="Timeline">
    ...
  </section>
</main>
```

Bad:

```tsx
<div onClick={openProject}>Open</div>
```

Fix:

```tsx
<button type="button" onClick={openProject}>Open</button>
```

## Page Title And Language

Check:

- `index.html` has `lang="en"` or the correct app language.
- The document title identifies the product.
- If route-like views are added later, update the title when the user changes major context.

Good:

```html
<html lang="en">
<title>WaveForge</title>
```

Bad:

```html
<html>
<title>App</title>
```

## Images And Alt Text

Check:

- Informative images have meaningful `alt` text.
- Decorative images, icons, and SVGs have `aria-hidden="true"` when a text label already exists.
- Canvas previews and waveform drawings have an accessible text equivalent when they communicate important status.

Good:

```tsx
<img src="/logo.png" alt="WaveForge" />
<Sun aria-hidden="true" />
```

Bad:

```tsx
<img src="/logo.png" alt="logo" />
<X />
```

## Icon-Only Controls

Check:

- Every icon-only button has an accessible name via visible text, `aria-label`, or `aria-labelledby`.
- Tooltips are not the only source of the accessible name.
- State is exposed with `aria-pressed`, `aria-expanded`, `aria-checked`, or another appropriate state.

Good:

```tsx
<button type="button" aria-label="Close Projects">
  <X aria-hidden="true" />
</button>
```

Bad:

```tsx
<button type="button" title="Close">
  <X />
</button>
```

## Links

Check:

- Use links for navigation to URLs and buttons for actions.
- Link text describes the destination without relying on surrounding text.
- External links indicate that they leave the app when that matters.

Good:

```tsx
<a href="https://example.com/docs">Read export documentation</a>
```

Bad:

```tsx
<a onClick={saveProject}>Save</a>
<a href="/docs">Click here</a>
```

## Forms And Validation

Check:

- Every input, select, textarea, and slider has a programmatic label.
- Required fields use `required` when appropriate.
- Invalid fields set `aria-invalid="true"` and connect error text with `aria-describedby`.
- Error text tells the user how to fix the issue.
- Range controls expose current value, min, max, and units where needed.
- Redundant entry is avoided; do not ask for the same value again if the app already has it.

Good:

```tsx
<label htmlFor="project-name">Project name</label>
<input id="project-name" aria-describedby="project-name-error" aria-invalid={hasError} />
<p id="project-name-error">Enter a project name.</p>
```

Bad:

```tsx
<input placeholder="Project name" />
<p className="error">Bad value</p>
```

## Skip Links

Check:

- Keyboard users can bypass repeated header/menu content.
- A skip link moves focus to the main DAW workspace.
- The target has `tabIndex={-1}` if it is not normally focusable.

Good:

```tsx
<a className="skip-link" href="#main-workspace">Skip to workspace</a>
<main id="main-workspace" tabIndex={-1}>...</main>
```

Bad:

```tsx
// Keyboard users must tab through every menu item on every page load.
```

## Keyboard Access

Check:

- All interactive controls are reachable and operable without a mouse.
- Tab order follows visual and workflow order.
- Enter and Space activate buttons and selectable rows.
- Arrow keys are used only where users expect composite widgets, sliders, grids, menus, or DAW controls.
- Custom canvas interactions have keyboard equivalents or documented fallback controls.
- Drag-only actions have a pointer-independent alternative.

Good:

```tsx
<div
  role="button"
  tabIndex={0}
  onKeyDown={(event) => {
    if (event.key === 'Enter' || event.key === ' ') selectTrack()
  }}
>
  Track 1
</div>
```

Better when possible:

```tsx
<button type="button" onClick={selectTrack}>Track 1</button>
```

Bad:

```tsx
<div role="button" onClick={selectTrack}>Track 1</div>
```

## Focus Indicators

Check:

- Every focusable element has a visible focus state in light and dark themes.
- Focus is not hidden behind sticky headers, modals, popovers, or overlays.
- Focus remains visible at 200% zoom.
- Custom focus styles use semantic tokens such as `--wf-focus-ring`.
- Do not remove outlines unless a replacement is at least as visible.

Good:

```css
.control:focus-visible {
  outline: 2px solid var(--wf-focus-ring);
  outline-offset: 2px;
}
```

Bad:

```css
.control:focus {
  outline: none;
}
```

## Dialogs And Modals

Check:

- Dialogs use `role="dialog"` or native `<dialog>` and `aria-modal="true"`.
- Dialogs have an accessible name from `aria-labelledby` or `aria-label`.
- Focus moves into the dialog when opened.
- Focus returns to the triggering control when closed.
- Escape closes dismissible dialogs.
- Tab and Shift+Tab do not move focus behind modal dialogs.
- Backdrop clicks do not trigger unrelated underlying controls.
- Confirmation dialogs identify destructive actions clearly.

Good:

```tsx
<div role="dialog" aria-modal="true" aria-labelledby="delete-track-title">
  <h2 id="delete-track-title">Delete track?</h2>
  ...
</div>
```

Bad:

```tsx
<div className="modal">
  <h2>Are you sure?</h2>
</div>
```

## Menus, Popovers, And Context Menus

Check:

- Menus expose `aria-haspopup`, `aria-expanded`, and appropriate menu roles where custom menus are used.
- Menu items are reachable by keyboard.
- Escape closes menus.
- Focus is managed predictably when menus open and close.
- Context menu actions are also available without right-click.
- Disabled menu items use native `disabled` where possible and are not focusable unless there is a clear reason.

Good:

```tsx
<button aria-haspopup="menu" aria-expanded={open}>File</button>
<div role="menu">
  <button role="menuitem">Save</button>
</div>
```

Bad:

```tsx
<div className="menu">
  <span onClick={save}>Save</span>
</div>
```

## Live Regions And Status Messages

Check:

- Save, export, recording, recovery, validation, and error messages are announced.
- Use `role="status"` for non-urgent updates.
- Use `role="alert"` sparingly for urgent errors.
- Do not rapidly spam live regions during playback, meters, or timeline scrubbing.
- Visual-only status bars have a screen-reader equivalent if the state matters.

Good:

```tsx
<div role="status" aria-live="polite">Saved at 10:42 AM</div>
```

Bad:

```tsx
<div className="toast">Failed to export</div>
```

## Color Contrast

Check:

- Normal text has at least 4.5:1 contrast.
- Large text has at least 3:1 contrast.
- Icons, borders, focus indicators, selected states, and control affordances have at least 3:1 contrast against adjacent colors.
- Test light and dark themes.
- Do not rely on color alone for mute, solo, record, selection, warnings, success, or errors.
- Canvas colors must be checked separately because browser tools may not inspect them.

Good:

```css
.error {
  color: var(--wf-destructive-text);
}
```

Bad:

```css
.error {
  color: #ff5555;
}
```

## Pointer Targets

Check:

- Controls meet WCAG 2.2 target size minimum expectations: generally 24 by 24 CSS pixels, except where spacing or equivalent controls satisfy the criterion.
- Mixer, transport, timeline, piano roll, and inspector controls remain usable on touch and small screens.
- Tiny icon buttons have either sufficient size or enough spacing from adjacent targets.
- Drag handles have a non-drag alternative where practical.

Good:

```css
.icon-button {
  min-width: 2rem;
  min-height: 2rem;
}
```

Bad:

```css
.icon-button {
  width: 14px;
  height: 14px;
}
```

## Zoom And Reflow

Check:

- At 200% zoom, content does not require two-dimensional scrolling for normal reading and operation.
- Text does not clip, overlap, or disappear.
- Dialogs remain within the viewport.
- Timeline, Piano Roll, and Mixer can scroll intentionally without trapping the page.
- Header, menus, and transport remain usable in narrow viewports.

Good:

```css
.dialog {
  max-width: min(42rem, calc(100vw - 2rem));
  max-height: calc(100vh - 2rem);
  overflow: auto;
}
```

Bad:

```css
.dialog {
  width: 900px;
  height: 700px;
  overflow: hidden;
}
```

## Reduced Motion

Check:

- Motion-heavy animations respect `prefers-reduced-motion`.
- Essential state changes still communicate without animation.
- Meters, playheads, and waveform previews do not create unnecessary motion outside active playback/recording.

Good:

```css
@media (prefers-reduced-motion: reduce) {
  .panel,
  .thumb {
    animation: none;
    transition: none;
  }
}
```

Bad:

```css
.modal {
  animation: bounce 700ms infinite;
}
```

## Disabled Controls

Check:

- Disabled controls are visually distinct and programmatically disabled.
- Disabled controls do not rely only on opacity.
- If a disabled action needs explanation, provide adjacent help text or a status message.
- Do not attach click handlers to disabled buttons.

Good:

```tsx
<button type="button" disabled={!canExport}>Export WAV</button>
```

Bad:

```tsx
<button className="disabled" onClick={exportWav}>Export WAV</button>
```

## Keyboard Shortcuts

Check:

- Shortcuts are documented in the Keyboard Shortcuts dialog.
- Shortcuts do not fire while the user is typing in inputs, textareas, selects, or editable controls.
- Shortcuts do not block browser or operating-system shortcuts unless the app has a clear equivalent action.
- Single-key shortcuts are easy to discover and can be avoided while editing.
- Shortcut hints and overlays are keyboard accessible and dismissible.
- If a shortcut changes state, that state is also visible and announced when relevant.

Good:

```ts
if (isEditableTransportShortcutTarget(event.target)) return
event.preventDefault()
saveProject()
```

Bad:

```ts
window.addEventListener('keydown', (event) => {
  event.preventDefault()
  runShortcut(event.key)
})
```

## Canvas-Specific Checks

WaveForge uses canvas-like editing surfaces for DAW workflows. Audit them manually.

Check:

- Canvas has a programmatic name.
- Keyboard users can reach equivalent controls for selection, deletion, movement, zoom, and navigation.
- Important visual states also appear in accessible UI outside the canvas when possible.
- Focus, playhead, selection, automation points, and clips remain visible in both themes.
- Redraws update when theme, zoom, scroll, selection, and playback state changes.
- Pointer-only gestures have menu, toolbar, keyboard, or inspector alternatives.

Good:

```tsx
<canvas aria-label="Timeline" tabIndex={0} onKeyDown={handleTimelineKeys} />
```

Bad:

```tsx
<canvas onMouseDown={editTimeline} />
```

## Audit Sign-Off

Before marking an audit complete:

- All blocking WCAG 2.2 A/AA issues have fixes or tracked follow-ups.
- Keyboard-only core workflows have been tested.
- Screen reader smoke testing has been completed for dialogs, menus, forms, and status messages.
- Light and dark theme contrast has been checked.
- Reduced motion and zoom/reflow have been checked.
- The report template is filled out and linked from the issue or PR.
