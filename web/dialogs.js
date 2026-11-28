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
    const dialogs = document.querySelectorAll('dialog[open]');
    const dialog = dialogs[dialogs.length - 1];
    if (!dialog) return;
    event.preventDefault();
    dialog.close();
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
