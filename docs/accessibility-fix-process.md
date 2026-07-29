# WaveForge Accessibility Fix Process

Use this process when an accessibility audit, bug report, or review comment identifies an issue. The goal is to fix WCAG 2.2 Level A/AA problems without regressing WaveForge's DAW workflows.

## 1. Confirm The Issue

Start by reproducing the issue with the same input method the user reported.

- Keyboard-only issue: reproduce with Tab, Shift+Tab, Enter, Space, Escape, and arrow keys.
- Screen reader issue: reproduce with VoiceOver, NVDA, or the reported assistive technology.
- Contrast issue: test both light and dark themes.
- Motion issue: test with `prefers-reduced-motion: reduce`.
- Reflow issue: test at 200% zoom and narrow responsive widths.
- Canvas issue: test the visual behavior and the keyboard/menu/inspector alternative.

Record:

- Affected component or flow.
- Expected behavior.
- Actual behavior.
- WCAG 2.2 A/AA success criterion, when known.
- Whether the problem blocks a core workflow.

## 2. Classify Severity

Use the highest applicable severity.

### Blocker

The user cannot complete a core workflow.

Examples:

- Keyboard users cannot close a modal.
- Screen reader users cannot identify the focused control.
- Save, open, export, or recovery is inaccessible.

### High

The workflow is possible but unreliable, confusing, or requires unusual workarounds.

Examples:

- Focus order jumps unpredictably in the Projects dialog.
- A canvas-only editing action has no keyboard or menu alternative.
- Validation errors are visible but not announced.

### Medium

The issue creates friction but has a reasonable workaround.

Examples:

- Icon-only button has a vague label.
- Focus indicator is visible in dark mode but weak in light mode.
- Shortcut is documented but not grouped with related commands.

### Low

The issue is minor, cosmetic, or limited to uncommon content.

Examples:

- Tooltip copy is clearer visually than programmatically.
- A decorative icon is exposed but does not block the flow.

## 3. Prefer Native HTML

Before adding ARIA, check whether native HTML solves the issue.

Good:

```tsx
<button type="button" onClick={saveProject}>Save</button>
```

Bad:

```tsx
<div role="button" tabIndex={0} onClick={saveProject}>Save</div>
```

Use ARIA when WaveForge needs a custom widget, such as:

- Menus.
- Dialogs.
- Tab lists.
- Sliders or DAW controls.
- Canvas-backed editing surfaces.
- Live status messages.

Do not use ARIA to hide broken semantics. If an element is a button, make it a button.

## 4. Fix Names, Roles, And States

Every interactive control needs:

- Role: usually native from the element.
- Name: visible text, `aria-label`, or `aria-labelledby`.
- State: `aria-expanded`, `aria-pressed`, `aria-selected`, `aria-checked`, `aria-invalid`, or `disabled` when applicable.
- Value: for sliders, meters, spin buttons, and numeric controls.

Good:

```tsx
<button
  type="button"
  aria-expanded={isOpen}
  aria-controls="mixer-send-menu"
>
  Add send
</button>
```

Bad:

```tsx
<button type="button">
  <Plus />
</button>
```

## 5. Fix Keyboard Behavior

Keyboard fixes must preserve existing WaveForge shortcuts.

Check:

- The control is reachable.
- The focus order matches the visual workflow.
- Enter and Space activate buttons.
- Escape closes dismissible menus, dialogs, and popovers.
- Arrow keys operate sliders, menus, tab lists, and grids only where expected.
- Shortcuts do not run while users type in inputs, textareas, selects, or editable fields.
- No handler calls `preventDefault()` unless the app is intentionally replacing the browser action.

Good:

```ts
if (isEditableTransportShortcutTarget(event.target)) return
if (event.key !== 's' || !(event.metaKey || event.ctrlKey)) return

event.preventDefault()
void handleSave()
```

Bad:

```ts
window.addEventListener('keydown', (event) => {
  event.preventDefault()
  handleShortcut(event.key)
})
```

## 6. Fix Focus Management

For dialogs and popovers:

- Move focus into the dialog when it opens.
- Keep focus inside modal dialogs.
- Return focus to the trigger when it closes.
- Make Escape behavior predictable.
- Ensure focus is not hidden behind overlays or sticky UI.

For custom workspaces:

- Keep visible focus on selected tracks, mixer strips, piano roll controls, and timeline controls.
- Do not rely on canvas drawings as the only focus indicator.

Good:

```tsx
<div role="dialog" aria-modal="true" aria-labelledby="export-title">
  <h2 id="export-title">Export Project JSON</h2>
  <button type="button" ref={cancelButtonRef}>Cancel</button>
</div>
```

Bad:

```tsx
<div className="modal">
  <h2>Export</h2>
</div>
```

## 7. Fix Forms And Validation

For every form change:

- Add a label.
- Connect help text and errors with `aria-describedby`.
- Set `aria-invalid` when invalid.
- Keep the error message specific and actionable.
- Move focus only when it helps the user recover.
- Avoid asking users to re-enter data the app already has.

Good:

```tsx
<label htmlFor="save-as-name">Project name</label>
<input
  id="save-as-name"
  aria-invalid={Boolean(error)}
  aria-describedby={error ? 'save-as-name-error' : undefined}
/>
{error ? <p id="save-as-name-error">{error}</p> : null}
```

Bad:

```tsx
<input placeholder="Name" className={error ? 'bad' : ''} />
```

## 8. Fix Visual Contrast And Theme Issues

WaveForge supports light and dark themes. Fix contrast with semantic tokens, not one-off colors.

Check:

- Text contrast.
- Icon contrast.
- Borders and selected states.
- Focus ring contrast.
- Disabled control contrast.
- Canvas colors for Timeline, Piano Roll, Mixer meters, and automation.

Good:

```css
.warning {
  color: var(--wf-warning-text);
  border-color: var(--wf-warning-border);
}
```

Bad:

```css
.warning {
  color: #f1be32;
}
```

When fixing canvas contrast:

- Resolve colors from CSS variables.
- Redraw when `data-theme` changes.
- Test playhead, grid, clips, notes, automation points, and selection in both themes.

## 9. Fix Pointer And Touch Issues

For pointer target problems:

- Increase the actual button size, not just the icon size.
- Preserve enough spacing between adjacent controls.
- Add a non-drag alternative for drag-only actions when possible.
- Do not make tiny controls rely on precision pointer input.

Good:

```css
.transport-btn {
  min-width: 2rem;
  min-height: 2rem;
}
```

Bad:

```css
.transport-btn {
  width: 16px;
  height: 16px;
}
```

## 10. Fix Motion And Timing Issues

Respect reduced motion.

Good:

```css
@media (prefers-reduced-motion: reduce) {
  .theme-toggle__thumb {
    transition: none;
  }
}
```

Bad:

```css
.panel {
  animation: slide-in 250ms ease;
}
```

For timed UI:

- Do not require fast reactions.
- Let users dismiss or pause non-essential overlays.
- Avoid live region spam during playback and metering.

## 11. Add Tests

Match tests to risk.

For component fixes:

- Test accessible name, role, state, and keyboard behavior with Testing Library.
- Test absence of inaccessible controls when removing or hiding features.
- Test validation messages and `aria-invalid`.

For app-level workflows:

- Add or update App tests for menus, dialogs, shortcuts, and status messages.
- Add Playwright coverage when the issue depends on layout, focus visibility, contrast, or responsive behavior.

Useful assertions:

```tsx
expect(screen.getByRole('button', { name: 'Close Projects' })).toBeInTheDocument()
expect(screen.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toHaveAttribute(
  'aria-modal',
  'true'
)
expect(button).toHaveFocus()
```

Avoid brittle assertions:

```tsx
expect(container.querySelector('.some-class')).not.toBeNull()
```

## 12. Verify Manually

Before closing the issue:

- Re-run the original reproduction.
- Test keyboard-only operation.
- Test at least one screen reader path when names, roles, dialogs, or live regions changed.
- Test both themes for visual fixes.
- Test 200% zoom for layout fixes.
- Test reduced motion for animation fixes.
- Confirm no unrelated workflow regressed.

For WaveForge, also smoke-test:

- Startup dialog.
- File menu.
- Timeline.
- Piano Roll.
- Mixer.
- Inspector.
- Transport.
- Relevant modal or popover.

## 13. Document The Result

Use `docs/accessibility-audit-report-template.md` for audits and larger fixes.

In the PR or issue, include:

- The WCAG criterion or accessibility principle addressed.
- The affected user group.
- The fix summary.
- Tests run.
- Manual verification performed.
- Any known follow-up.

Example:

```text
Fixed keyboard access for the Projects action menu. Menu items now expose menuitem roles,
Escape closes the menu, and focus returns to the trigger. Added App.open test coverage for
keyboard activation and manual VoiceOver smoke-tested the menu.
```

## 14. Do Not Paper Over Issues

Avoid these shortcuts:

- Do not add `aria-hidden="true"` to hide a broken control from screen readers while it remains visible.
- Do not add `tabIndex={0}` to static text.
- Do not remove focus outlines without a stronger replacement.
- Do not rely on `title` as the only accessible name.
- Do not fix contrast with hardcoded one-off colors.
- Do not trap focus in a non-modal popover.
- Do not make a canvas interaction pointer-only unless there is an accessible alternative.
