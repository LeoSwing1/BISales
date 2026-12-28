# BI Sales development standards

## Responsive design

Treat responsive behavior as a requirement for every feature and screen. Design for phones, tablets, and desktops from the start. Use fluid layouts and content-based breakpoints, and ensure navigation, forms, tables, dialogs, charts, and actions remain usable at each width.

- Check at 320, 375, 390, 768, 1024 and large-desktop (1440) CSS pixels. Include portrait and landscape when relevant.
- Prevent page-wide horizontal overflow, overlapping headers, clipped text, and inaccessible actions.
- Provide touch targets of at least 44 CSS pixels for primary mobile actions. Respect safe areas and keyboard navigation.
- Keep role permissions and all essential workflows available on mobile.
- Verify new and changed screens in a browser. Run scripts/check-mobile-ui.py against an isolated local test instance when available, and check relevant employee and manager roles.
- Include responsive checks in release verification. Record any untested device or workflow explicitly.

- Keep the skip-to-content link first in the tab order and keep `#main-content` as its target.
- Support keyboard navigation, visible focus indicators, screen-reader landmarks and reduced motion.

Never store CRM records or credentials in browser storage for layout convenience.
