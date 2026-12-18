(() => {
  'use strict';
  const nonEditingInputTypes = new Set([
    'button',
    'checkbox',
    'hidden',
    'image',
    'radio',
    'reset',
    'submit',
  ]);
  const popupSelector = 'dialog[data-popup]';
  const openPopups = new Map();
  const registered = new WeakSet();

  function raise(dialog) {
    const opener = openPopups.get(dialog);
    openPopups.delete(dialog);
    openPopups.set(dialog, opener);
    let layer = 1000;
    for (const popup of openPopups.keys()) popup.style.zIndex = ++layer;
  }

  function setExpanded(dialog, opener, expanded) {
    for (const button of document.querySelectorAll('[data-popup-toggle]')) {
      if (button.getAttribute('aria-controls') === dialog.id)
        button.setAttribute('aria-expanded', String(expanded));
    }
    if (opener?.getAttribute('aria-controls') === dialog.id)
      opener.setAttribute('aria-expanded', String(expanded));
  }

  function show(dialog, opener) {
    const previous = openPopups.get(dialog);
    if (!registered.has(dialog)) {
      registered.add(dialog);
      dialog.addEventListener('close', () => {
        if (dialog.open) return;
        const state = openPopups.get(dialog);
        openPopups.delete(dialog);
        setExpanded(dialog, state, false);
        if (document.activeElement === document.body || dialog.contains(document.activeElement))
          state?.focus({ preventScroll: true });
      });
    }
    if (opener !== previous) setExpanded(dialog, previous, false);
    openPopups.set(dialog, opener);
    raise(dialog);
    if (!dialog.open) dialog.show();
    setExpanded(dialog, opener, true);
  }

  function closeFrom(dialog, button) {
    if (!dialog.open) return false;
    if (!button.hasAttribute('data-popup-toggle') && openPopups.get(dialog) !== button)
      return false;
    dialog.close();
    return true;
  }

  function markOpener(button, dialogId) {
    button.setAttribute('aria-controls', dialogId);
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-haspopup', 'dialog');
  }

  function tabs(tablist, onSelect) {
    const buttons = () => [...tablist.querySelectorAll('[role="tab"]')];
    function select(tab) {
      for (const button of buttons()) {
        const selected = button === tab;
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
        document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
      }
    }
    for (const button of buttons()) {
      function activate(tab) {
        if (tab.getAttribute('aria-selected') === 'true') return;
        select(tab);
        onSelect(tab);
      }
      button.addEventListener('click', () => activate(button));
      button.addEventListener('keydown', (event) => {
        const items = buttons();
        let index = items.indexOf(button);
        if (event.key === 'ArrowRight') index = (index + 1) % items.length;
        else if (event.key === 'ArrowLeft') index = (index + items.length - 1) % items.length;
        else if (event.key === 'Home') index = 0;
        else if (event.key === 'End') index = items.length - 1;
        else return;
        event.preventDefault();
        items[index].focus();
        activate(items[index]);
      });
    }
    return select;
  }

  window.HlasDialogs = { closeFrom, markOpener, show, tabs };

  function raiseFromEvent(event) {
    const dialog = event.target.closest(popupSelector + '[open]');
    if (openPopups.has(dialog)) raise(dialog);
  }
  document.addEventListener('focusin', raiseFromEvent);
  document.addEventListener('pointerdown', raiseFromEvent, true);

  function isEditing(element) {
    if (element?.matches('input:not(:disabled):not([readonly])')) {
      return !nonEditingInputTypes.has(element.type);
    }
    return (
      element?.matches('select:not(:disabled), textarea:not(:disabled):not([readonly])') ||
      element?.isContentEditable
    );
  }

  document.addEventListener('keydown', (event) => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.repeat ||
      isEditing(document.activeElement) ||
      document.querySelector('dialog:modal')
    )
      return;
    const dialog = [...openPopups.keys()].reverse().find((popup) => popup.open);
    if (!dialog) return;
    event.preventDefault();
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  });

  // Let native modal dialogs handle Escape and run their own cancel handlers.
  document.addEventListener(
    'cancel',
    (event) => {
      const active = document.activeElement;
      if (!event.target.matches('dialog') || !event.target.contains(active) || !isEditing(active))
        return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );

  let drag = null;

  function place(dialog, left, top) {
    const rect = dialog.getBoundingClientRect();
    const width = document.documentElement.clientWidth || window.innerWidth;
    const height = document.documentElement.clientHeight || window.innerHeight;
    dialog.style.position = 'fixed';
    dialog.style.left = Math.max(0, Math.min(left, width - rect.width)) + 'px';
    dialog.style.top = Math.max(0, Math.min(top, height - rect.height)) + 'px';
    dialog.style.margin = '0';
    dialog.style.right = 'auto';
    dialog.style.bottom = 'auto';
  }

  function keepVisible(dialog) {
    if (!dialog.open) return;
    const { left, top } = dialog.getBoundingClientRect();
    place(dialog, left, top);
  }

  const movedDialogs = new Set();
  const openings = new MutationObserver((entries) => {
    for (const { target } of entries) keepVisible(target);
  });
  const sizes =
    window.ResizeObserver &&
    new ResizeObserver((entries) => {
      for (const { target } of entries) keepVisible(target);
    });

  function endDrag(event) {
    if (!drag || (event && event.pointerId !== drag.id)) return;
    const { heading, id } = drag;
    drag = null;
    heading.classList.remove('dragging');
    if (heading.hasPointerCapture?.(id)) heading.releasePointerCapture(id);
  }

  document.addEventListener('pointerdown', (event) => {
    if (drag || event.button !== 0) return;
    const heading = event.target.closest('[data-dialog-handle]');
    const dialog = heading?.closest('dialog[open]');
    if (
      !dialog ||
      event.target.closest('a, button, input, label, select, textarea, [contenteditable]')
    )
      return;
    const { left, top } = dialog.getBoundingClientRect();
    drag = { dialog, heading, id: event.pointerId, x: event.clientX, y: event.clientY, left, top };
    heading.setPointerCapture?.(event.pointerId);
    heading.classList.add('dragging');
    event.preventDefault();
  });

  window.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { dialog, left, top, x, y } = drag;
    if (!dialog.open) {
      endDrag();
      return;
    }
    place(dialog, left + event.clientX - x, top + event.clientY - y);
    if (!movedDialogs.has(dialog)) {
      movedDialogs.add(dialog);
      openings.observe(dialog, { attributeFilter: ['open'] });
      sizes?.observe(dialog);
    }
    event.preventDefault();
  });
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  document.addEventListener('lostpointercapture', endDrag);
  document.addEventListener(
    'close',
    (event) => {
      if (event.target === drag?.dialog) endDrag();
    },
    true,
  );
  window.addEventListener('resize', () => {
    endDrag();
    for (const dialog of movedDialogs) keepVisible(dialog);
  });
})();
