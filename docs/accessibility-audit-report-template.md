# WaveForge Accessibility Audit Report Template

Copy this template into the relevant issue, PR, or release note. The audit target is WCAG 2.2 Level A/AA.

## Summary

- Audit date:
- Auditor:
- Feature or release:
- Commit or branch:
- Scope:
- Out of scope:
- Overall result: Pass / Pass with follow-ups / Blocked / Fail

## Tested Environment

- Browser and version:
- Operating system:
- Input methods:
  - Keyboard:
  - Mouse or trackpad:
  - Touch:
- Screen reader:
- Browser zoom levels:
- Themes:
  - Light:
  - Dark:
- Motion preference:
  - Default motion:
  - Reduced motion:

## User Flows Audited

Mark each audited flow.

- [ ] Startup dialog
- [ ] New Project
- [ ] Open Project
- [ ] Projects dialog
- [ ] Save
- [ ] Save As
- [ ] Project Settings
- [ ] Timeline
- [ ] Piano Roll
- [ ] Drum Editor
- [ ] Mixer
- [ ] Inspector
- [ ] Transport
- [ ] Recording
- [ ] Audio import
- [ ] Audio export
- [ ] MIDI export
- [ ] Recovery dialog
- [ ] Help dialog
- [ ] About dialog
- [ ] Keyboard Shortcuts dialog
- [ ] Notifications and status messages
- [ ] Context menus and popovers

## WCAG 2.2 A/AA Checklist Results

Use `Pass`, `Fail`, `Not applicable`, or `Needs follow-up`.

| Area | Result | Notes |
| --- | --- | --- |
| Semantic HTML and landmarks |  |  |
| Page title and `lang` |  |  |
| Image alt text and decorative icons |  |  |
| Icon-only control names |  |  |
| Links |  |  |
| Forms and validation |  |  |
| Skip links |  |  |
| Keyboard access |  |  |
| Focus indicators |  |  |
| Dialogs and modals |  |  |
| Menus, popovers, and context menus |  |  |
| Live regions and status messages |  |  |
| Color contrast |  |  |
| Pointer target size |  |  |
| Zoom and reflow |  |  |
| Reduced motion |  |  |
| Disabled controls |  |  |
| Keyboard shortcuts |  |  |
| Canvas editing surfaces |  |  |

## Findings

### Finding 1: Short Title

- Severity: Blocker / High / Medium / Low
- WCAG reference:
- Affected users:
- Affected area:
- Reproduction steps:
  1. 
  2. 
  3. 
- Expected result:
- Actual result:
- Evidence:
  - Screenshot:
  - Console output:
  - Screen reader output:
  - Test failure:
- Suggested fix:
- Owner:
- Status: Open / Fixed / Deferred
- Follow-up issue:

### Finding 2: Short Title

- Severity:
- WCAG reference:
- Affected users:
- Affected area:
- Reproduction steps:
- Expected result:
- Actual result:
- Evidence:
- Suggested fix:
- Owner:
- Status:
- Follow-up issue:

## Keyboard Audit Notes

Record the path tested and whether focus order was predictable.

Example:

```text
Startup dialog -> Project name input -> Create New Project -> Timeline tab -> Track row -> Transport Play.
Result: Pass. Focus remained visible and order matched the visual workflow.
```

Notes:

- 

## Screen Reader Notes

Record what was announced for the most important controls and state changes.

Example:

```text
Theme toggle announced as "Switch to dark theme, switch, off." After activation, the theme changed immediately.
```

Notes:

- 

## Color Contrast Notes

Document tools and samples checked.

- Tool used:
- Theme:
- Text/background pairs checked:
- Non-text UI checked:
- Canvas colors checked:
- Failures:

## Zoom And Reflow Notes

- 200% zoom result:
- Narrow viewport result:
- Dialog overflow result:
- Workspace scrolling result:
- Failures:

## Reduced Motion Notes

- System setting used:
- Animations checked:
- Result:
- Failures:

## Regression Tests Added Or Updated

- Unit tests:
- Component tests:
- Playwright tests:
- Manual-only coverage:
- Known test gaps:

## Fix Verification

Complete this section after fixes land.

- Fix branch or commit:
- Tests run:
- Manual verification:
- Remaining risk:
- Final status: Pass / Follow-up required

## Sign-Off

- Auditor:
- Engineer:
- Designer, if applicable:
- Product owner, if applicable:
- Date:
