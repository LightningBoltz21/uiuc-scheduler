import React, { useCallback, useEffect, useRef } from 'react';

type HookResult = {
  containerProps: Pick<
    React.HTMLAttributes<HTMLDivElement>,
    'onKeyDown' | 'onBlur'
  > & { ref: React.RefObject<HTMLDivElement> };
  triggerProps: Pick<
    React.HTMLAttributes<HTMLDivElement>,
    'role' | 'tabIndex' | 'aria-expanded'
  > & { ref: React.RefObject<HTMLDivElement> };
};

/**
 * Lets the keyboard control a menu: Enter, space or an arrow key open it,
 * the arrow keys move through its options, Enter chooses one
 * and Escape closes it.
 * Returns props for the trigger, which is the part that says what the menu is
 * for, and for the container around both the trigger and the options.
 */
export default function useMenuKeys(
  opened: boolean,
  setOpened: (next: boolean) => void,
  optionSelector = '.option__button'
): HookResult {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const shouldFocusOption = useRef(false);

  const getOptions = useCallback(
    (): HTMLElement[] =>
      Array.from(
        containerRef.current?.querySelectorAll<HTMLElement>(optionSelector) ??
          []
      ),
    [optionSelector]
  );

  useEffect(() => {
    if (opened && shouldFocusOption.current) getOptions()[0]?.focus();
    shouldFocusOption.current = false;
  }, [opened, getOptions]);

  const close = (): void => {
    setOpened(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    const target = e.target as HTMLElement;
    // The text box for renaming an option has its own keys
    if (target instanceof HTMLInputElement) return;

    const isArrow = e.key === 'ArrowDown' || e.key === 'ArrowUp';
    if (!opened) {
      if (!isArrow && e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      shouldFocusOption.current = true;
      setOpened(true);
    } else if (isArrow) {
      e.preventDefault();
      const options = getOptions();
      const index = options.indexOf(target) + (e.key === 'ArrowDown' ? 1 : -1);
      options[Math.max(0, Math.min(index, options.length - 1))]?.focus();
    } else if (e.key === 'Escape') {
      // Only close the menu, not also the dialog that it's in
      e.preventDefault();
      close();
    } else if (e.key === 'Enter' || e.key === ' ') {
      // By now, the option itself has already handled this
      if (target === triggerRef.current || getOptions().includes(target)) {
        e.preventDefault();
        close();
      }
    }
  };

  const handleBlur = ({
    currentTarget,
    relatedTarget,
  }: React.FocusEvent<HTMLDivElement>): void => {
    // Close it when the focus moves on to the rest of the page or dialog,
    // but not when an option opens another dialog
    if (!opened || relatedTarget === null) return;
    if (currentTarget.contains(relatedTarget)) return;
    const dialog = currentTarget.closest('[role=dialog]');
    if (relatedTarget.closest('[role=dialog]') === dialog) setOpened(false);
  };

  return {
    containerProps: {
      ref: containerRef,
      onKeyDown: handleKeyDown,
      onBlur: handleBlur,
    },
    triggerProps: {
      ref: triggerRef,
      role: 'button',
      tabIndex: 0,
      'aria-expanded': opened,
    },
  };
}
