import React, { useEffect, useRef } from 'react';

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
  setOpened: (next: boolean) => void
): HookResult {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const shouldFocusOption = useRef(false);

  const getOptions = (): HTMLElement[] =>
    Array.from(
      containerRef.current?.querySelectorAll<HTMLElement>('.option__button') ??
        []
    );

  useEffect(() => {
    if (opened && shouldFocusOption.current) getOptions()[0]?.focus();
    shouldFocusOption.current = false;
  }, [opened]);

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
    // Close it when the focus moves on to the rest of the page
    if (!opened || relatedTarget === null) return;
    if (currentTarget.contains(relatedTarget)) return;
    if (relatedTarget.closest('[role=dialog]') === null) setOpened(false);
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
