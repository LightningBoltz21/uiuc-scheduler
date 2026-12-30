import React from 'react';
import { faCopy } from '@fortawesome/free-solid-svg-icons';
import { act, fireEvent, render, screen } from '@testing-library/react';

import Select, { DropdownMenu } from '.';

const onChange = jest.fn();
const onRename = jest.fn();

/** Presses a key wherever the focus is now */
function press(key: string): void {
  fireEvent.keyDown(document.activeElement ?? document.body, { key });
}

function renderTerms(): HTMLElement {
  render(
    <>
      <Select
        current="a"
        onChange={onChange}
        options={['a', 'b', 'c'].map((id) => ({
          id,
          label: `Term ${id}`,
          actions: [{ type: 'edit', icon: faCopy, id, onCommit: onRename }],
        }))}
      />
      <button type="button">Next</button>
    </>
  );
  const trigger = screen.getByRole('button', { name: 'Term a' });
  trigger.focus();
  return trigger;
}

const isOpen = (): boolean => screen.queryByText('Term c') !== null;

describe('Select', () => {
  it.each(['Enter', ' ', 'ArrowDown'])(
    'opens with "%s", and lets the arrow keys choose an option',
    (key) => {
      const trigger = renderTerms();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      press(key);
      expect(trigger.getAttribute('aria-expanded')).toBe('true');

      press('ArrowDown');
      press('ArrowDown');
      press('ArrowDown');
      press('ArrowUp');
      expect(document.activeElement?.textContent).toBe('Term b');
      press('Enter');
      expect(onChange.mock.calls).toEqual([['b']]);
      expect(isOpen()).toBe(false);
      expect(document.activeElement).toBe(trigger);
    }
  );

  it('closes with Escape without choosing', () => {
    const trigger = renderTerms();
    press('Enter');
    press('Escape');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes when the focus leaves it', () => {
    renderTerms();
    press('Enter');
    act(() => screen.getByText('Next').focus());
    expect(isOpen()).toBe(false);
  });

  it('keeps the arrow keys and space for the text while renaming', () => {
    onRename.mockReturnValue(true);
    renderTerms();
    press('Enter');
    fireEvent.click(document.getElementById('a') as Element);
    const input = document.activeElement as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'New name' } });
    press(' ');
    press('ArrowDown');
    expect(document.activeElement).toBe(input);
    press('Enter');
    expect(onRename).toHaveBeenCalledWith('New name', 'a');
    expect(isOpen()).toBe(false);
  });
});

describe('DropdownMenu', () => {
  const onCopy = jest.fn();
  const renderExport = (disabled: boolean): HTMLElement => {
    render(
      <DropdownMenu
        label="Export"
        disabled={disabled}
        items={[{ label: 'Copy CRNs', onClick: onCopy }]}
      >
        <svg />
      </DropdownMenu>
    );
    return screen.getByRole('button', { name: 'Export' });
  };

  it('works with the keyboard', () => {
    renderExport(false).focus();
    press(' ');
    expect(document.activeElement?.textContent).toBe('Copy CRNs');
    press(' ');
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Copy CRNs')).toBeNull();
  });

  it('is skipped when there is nothing to export', () => {
    const trigger = renderExport(true);
    expect(trigger.tabIndex).toBe(-1);
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(screen.queryByText('Copy CRNs')).toBeNull();
  });
});
