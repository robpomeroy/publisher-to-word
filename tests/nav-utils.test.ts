import { describe, it, expect, vi } from 'vitest';
import { parseHTML } from 'linkedom';
import {
  isCurrent,
  measureNavFits,
  applyNavLayout,
  computeSubmenuFallbackPosition,
  shouldHandleArrowNav,
  handleArrowNavKey,
} from '../src/utils/nav';

describe('Navigation Utilities (src/utils/nav.ts)', () => {
  describe('isCurrent', () => {
    it('matches root route correctly', () => {
      expect(isCurrent('/', '/')).toBe(true);
      expect(isCurrent('/lessons', '/')).toBe(false);
    });

    it('matches exact subpath', () => {
      expect(isCurrent('/start-here', '/start-here')).toBe(true);
      expect(isCurrent('/lessons', '/lessons')).toBe(true);
    });

    it('matches nested child routes with slash boundary', () => {
      expect(isCurrent('/lessons/01-how-text-flows', '/lessons')).toBe(true);
      expect(isCurrent('/lessons/01-how-text-flows/subpage', '/lessons')).toBe(true);
    });

    it('does not match sibling routes with common string prefix', () => {
      expect(isCurrent('/lessons-archived', '/lessons')).toBe(false);
      expect(isCurrent('/start-here-v2', '/start-here')).toBe(false);
    });
  });

  describe('measureNavFits', () => {
    it('restores is-wide to true when contents fit inline', () => {
      const { document } = parseHTML('<header class="site-header"><div class="header-inner"></div></header>');
      const header = document.querySelector('header') as unknown as HTMLElement;
      const inner = document.querySelector('.header-inner') as unknown as HTMLElement;

      // Mock clientWidth >= scrollWidth
      Object.defineProperty(inner, 'clientWidth', { value: 800, configurable: true });
      Object.defineProperty(inner, 'scrollWidth', { value: 500, configurable: true });

      const fits = measureNavFits(header, inner);
      expect(fits).toBe(true);
      expect(header.classList.contains('is-measuring')).toBe(false);
      expect(header.classList.contains('is-wide')).toBe(true);
      expect(header.classList.contains('is-narrow')).toBe(false);
    });

    it('removes is-wide when contents do not fit inline (prevents stuck is-wide regression)', () => {
      const { document } = parseHTML('<header class="site-header is-wide"><div class="header-inner"></div></header>');
      const header = document.querySelector('header') as unknown as HTMLElement;
      const inner = document.querySelector('.header-inner') as unknown as HTMLElement;

      // Mock scrollWidth > clientWidth (narrow viewport)
      Object.defineProperty(inner, 'clientWidth', { value: 400, configurable: true });
      Object.defineProperty(inner, 'scrollWidth', { value: 600, configurable: true });

      const fits = measureNavFits(header, inner);
      expect(fits).toBe(false);
      expect(header.classList.contains('is-measuring')).toBe(false);
      expect(header.classList.contains('is-wide')).toBe(false);
      expect(header.classList.contains('is-narrow')).toBe(true);
    });
  });

  describe('applyNavLayout', () => {
    it('sets is-wide and removes popover attribute when fitting inline', () => {
      const { document } = parseHTML(`
        <header class="site-header">
          <button class="menu-button" aria-expanded="true">Menu</button>
          <ul id="site-menu" popover="auto"></ul>
        </header>
      `);
      const header = document.querySelector('header') as unknown as HTMLElement;
      const menu = document.querySelector('#site-menu') as unknown as HTMLElement;
      const menuBtn = document.querySelector('.menu-button') as unknown as HTMLElement;

      const hidePopover = vi.fn();
      menu.hidePopover = hidePopover;
      menu.matches = (sel: string) => sel === ':popover-open';

      applyNavLayout({ header, menu, menuBtn }, true);

      expect(header.classList.contains('is-wide')).toBe(true);
      expect(header.classList.contains('is-narrow')).toBe(false);
      expect(menu.hasAttribute('popover')).toBe(false);
      expect(menuBtn.hasAttribute('aria-expanded')).toBe(false);
      expect(hidePopover).toHaveBeenCalled();
    });

    it('safely catches errors if hidePopover throws or if menuBtn is omitted', () => {
      const { document } = parseHTML(`
        <header class="site-header">
          <ul id="site-menu" popover="auto"></ul>
        </header>
      `);
      const header = document.querySelector('header') as unknown as HTMLElement;
      const menu = document.querySelector('#site-menu') as unknown as HTMLElement;

      menu.hidePopover = () => {
        throw new Error('Already closed');
      };
      menu.matches = () => true;

      expect(() => applyNavLayout({ header, menu }, true)).not.toThrow();
      expect(header.classList.contains('is-wide')).toBe(true);
      expect(header.classList.contains('is-narrow')).toBe(false);
      expect(menu.hasAttribute('popover')).toBe(false);
    });

    it('sets popover="auto" and removes is-wide on narrow viewports', () => {
      const { document } = parseHTML(`
        <header class="site-header is-wide">
          <ul id="site-menu"></ul>
        </header>
      `);
      const header = document.querySelector('header') as unknown as HTMLElement;
      const menu = document.querySelector('#site-menu') as unknown as HTMLElement;

      applyNavLayout({ header, menu }, false);

      expect(header.classList.contains('is-wide')).toBe(false);
      expect(header.classList.contains('is-narrow')).toBe(true);
      expect(menu.getAttribute('popover')).toBe('auto');
    });

    it('synchronises submenu attributes between wide popover and narrow disclosure states', () => {
      const { document } = parseHTML(`
        <header class="site-header">
          <ul id="site-menu"></ul>
          <button id="lessons-trigger" aria-expanded="true">Lessons</button>
          <ul id="lessons-submenu"></ul>
        </header>
      `);
      const header = document.querySelector('header') as unknown as HTMLElement;
      const menu = document.querySelector('#site-menu') as unknown as HTMLElement;
      const submenu = document.querySelector('#lessons-submenu') as unknown as HTMLElement;
      const submenuTrigger = document.querySelector('#lessons-trigger') as unknown as HTMLElement;

      const hideSubmenuPopover = vi.fn();
      submenu.hidePopover = hideSubmenuPopover;
      submenu.matches = (sel: string) => sel === ':popover-open';

      // 1. Switch to wide layout
      applyNavLayout({ header, menu, submenu, submenuTrigger }, true);
      expect(header.classList.contains('is-wide')).toBe(true);
      expect(header.classList.contains('is-narrow')).toBe(false);
      expect(submenu.getAttribute('popover')).toBe('auto');
      expect(submenu.hidden).toBe(false);
      expect(submenuTrigger.getAttribute('aria-expanded')).toBe('false');

      // 2. Switch to narrow layout
      applyNavLayout({ header, menu, submenu, submenuTrigger }, false);
      expect(header.classList.contains('is-wide')).toBe(false);
      expect(header.classList.contains('is-narrow')).toBe(true);
      expect(submenu.hasAttribute('popover')).toBe(false);
      expect(submenu.hidden).toBe(true);
      expect(submenuTrigger.getAttribute('aria-expanded')).toBe('false');
      expect(hideSubmenuPopover).toHaveBeenCalled();
    });
  });

  describe('computeSubmenuFallbackPosition', () => {
    it('places submenu below trigger with default spacing when it fits', () => {
      const triggerRect = { top: 20, bottom: 60, left: 200, right: 300 };
      const submenuRect = { width: 180, height: 120 };
      const viewport = { innerWidth: 1024, innerHeight: 768 };

      const coords = computeSubmenuFallbackPosition(triggerRect, submenuRect, viewport);
      expect(coords.top).toBe(68); // 60 + 8
      expect(coords.left).toBe(200);
    });

    it('flips submenu above trigger when it would overflow bottom edge and fits above', () => {
      const triggerRect = { top: 680, bottom: 720, left: 200, right: 300 };
      const submenuRect = { width: 180, height: 100 };
      const viewport = { innerWidth: 1024, innerHeight: 768 };

      // 720 + 8 + 100 = 828 > 768
      const coords = computeSubmenuFallbackPosition(triggerRect, submenuRect, viewport);
      expect(coords.top).toBe(572); // 680 - 100 - 8
      expect(coords.left).toBe(200);
    });

    it('clamps left coordinate when submenu would overflow right viewport edge', () => {
      const triggerRect = { top: 20, bottom: 60, left: 900, right: 980 };
      const submenuRect = { width: 200, height: 100 };
      const viewport = { innerWidth: 1000, innerHeight: 768 };

      // 900 + 200 = 1100 > 1000
      const coords = computeSubmenuFallbackPosition(triggerRect, submenuRect, viewport);
      expect(coords.top).toBe(68);
      expect(coords.left).toBe(784); // 1000 - 200 - 16
    });
  });

  describe('shouldHandleArrowNav', () => {
    it('allows normal arrow navigation when no modifiers or form inputs are focused', () => {
      const event = { defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
      expect(shouldHandleArrowNav(event, null)).toBe(true);
      expect(shouldHandleArrowNav(event, { tagName: 'DIV' })).toBe(true);
      expect(shouldHandleArrowNav(event, { tagName: 'BODY' })).toBe(true);
    });

    it('blocks arrow navigation when modifier keys are held', () => {
      expect(shouldHandleArrowNav({ defaultPrevented: false, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false }, null)).toBe(false);
      expect(shouldHandleArrowNav({ defaultPrevented: false, altKey: false, ctrlKey: true, metaKey: false, shiftKey: false }, null)).toBe(false);
      expect(shouldHandleArrowNav({ defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: true, shiftKey: false }, null)).toBe(false);
      expect(shouldHandleArrowNav({ defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: true }, null)).toBe(false);
    });

    it('blocks arrow navigation when inside interactive inputs or buttons', () => {
      const event = { defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
      expect(shouldHandleArrowNav(event, { tagName: 'INPUT' })).toBe(false);
      expect(shouldHandleArrowNav(event, { tagName: 'TEXTAREA' })).toBe(false);
      expect(shouldHandleArrowNav(event, { tagName: 'SELECT' })).toBe(false);
      expect(shouldHandleArrowNav(event, { tagName: 'BUTTON' })).toBe(false);
      expect(shouldHandleArrowNav(event, { isContentEditable: true })).toBe(false);
      expect(shouldHandleArrowNav(event, { getAttribute: (attr: string) => attr === 'role' ? 'slider' : null })).toBe(false);
      expect(shouldHandleArrowNav(event, { getAttribute: (attr: string) => attr === 'role' ? 'tab' : null })).toBe(false);
    });

    it('blocks arrow navigation when focus is inside a pagefind-modal or modal is open', () => {
      const event = { defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
      expect(shouldHandleArrowNav(event, { closest: (selector: string) => selector === 'pagefind-modal' ? {} : null })).toBe(false);

      const originalDoc = globalThis.document;
      try {
        (globalThis as unknown as { document: { querySelector: (sel: string) => unknown } }).document = {
          querySelector: (sel: string) => sel === 'pagefind-modal[open]' ? {} : null,
        };
        expect(shouldHandleArrowNav(event, { tagName: 'DIV' })).toBe(false);
      } finally {
        (globalThis as unknown as { document: typeof originalDoc }).document = originalDoc;
      }
    });
  });

  describe('handleArrowNavKey', () => {
    it('calls navigate with prevUrl on ArrowLeft', () => {
      const navigate = vi.fn();
      const event = {
        key: 'ArrowLeft',
        defaultPrevented: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        target: null,
      } as unknown as KeyboardEvent;

      const handled = handleArrowNavKey(event, {
        prevUrl: '/lessons/01-how-text-flows',
        nextUrl: '/lessons/03-finding-the-controls',
        navigate,
      });

      expect(handled).toBe(true);
      expect(navigate).toHaveBeenCalledWith('/lessons/01-how-text-flows');
    });

    it('calls navigate with nextUrl on ArrowRight', () => {
      const navigate = vi.fn();
      const event = {
        key: 'ArrowRight',
        defaultPrevented: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        target: null,
      } as unknown as KeyboardEvent;

      const handled = handleArrowNavKey(event, {
        prevUrl: '/lessons/01-how-text-flows',
        nextUrl: '/lessons/03-finding-the-controls',
        navigate,
      });

      expect(handled).toBe(true);
      expect(navigate).toHaveBeenCalledWith('/lessons/03-finding-the-controls');
    });

    it('ignores other keys like ArrowUp, ArrowDown, Space', () => {
      const navigate = vi.fn();
      const event = {
        key: 'ArrowDown',
        defaultPrevented: false,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        target: null,
      } as unknown as KeyboardEvent;

      const handled = handleArrowNavKey(event, {
        prevUrl: '/lessons/01-how-text-flows',
        nextUrl: '/lessons/03-finding-the-controls',
        navigate,
      });

      expect(handled).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });
  });
});
