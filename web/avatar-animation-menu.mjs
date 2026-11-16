import { gestureDuration, animationDurationLabel } from './avatar-gestures.mjs';

export function setupAnimationMenu(document) {
  const trigger = document.getElementById('avatarAnimationMenuButton');
  const menu = document.getElementById('avatarAnimationMenu'),
    window = document.defaultView;
  for (const [id, kind] of Object.entries({
    avatarWave: 'wave',
    avatarNod: 'nod',
    avatarShake: 'shake',
    avatarThink: 'think',
    avatarExplain: 'explain',
    avatarShrug: 'shrug',
    avatarExplainBoth: 'explainBoth',
    avatarBow: 'bow',
    avatarWelcome: 'welcome',
    avatarAmused: 'amused',
    avatarCurious: 'curious',
    avatarTest: 'test',
  })) {
    const node = document.getElementById(id);
    node.dataset.animationLabel = node.dataset.animationLabel || node.textContent;
    node.textContent = `${node.dataset.animationLabel} (${animationDurationLabel(kind === 'test' ? 6.8 : gestureDuration(kind))})`;
    const row = document.createElement('div');
    row.className = 'animation-menu-row';
    row.setAttribute('role', 'presentation');
    node.before(row);
    row.append(node);
    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'animation-download';
    download.disabled = true;
    download.setAttribute('role', 'menuitem');
    download.tabIndex = -1;
    download.dataset.exportAnimation = kind === 'wave' ? 'wake' : kind;
    const label = 'Download VRMA: ' + node.dataset.animationLabel;
    download.title = label;
    download.setAttribute('aria-label', label);
    download.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/></svg>';
    download.onclick = () =>
      window.dispatchEvent(
        new window.CustomEvent('hlas:export-animation', {
          detail: { kind: download.dataset.exportAnimation, label: node.dataset.animationLabel },
        }),
      );
    row.append(download);
  }
  const items = () => [...menu.querySelectorAll('button:not(:disabled)')];
  function close(focus = false) {
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (focus) trigger.focus();
  }
  function open(last = false) {
    if (trigger.disabled) return;
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    const rect = trigger.getBoundingClientRect();
    const boundary = trigger.closest('dialog')?.getBoundingClientRect() || {
      top: 0,
      bottom: window.innerHeight,
    };
    const below = boundary.bottom - rect.bottom - 14,
      above = rect.top - boundary.top - 14;
    const upwards = below < 200 && above > below;
    menu.style.top = upwards ? 'auto' : 'calc(100% + 6px)';
    menu.style.bottom = upwards ? 'calc(100% + 6px)' : 'auto';
    menu.style.maxHeight = Math.max(80, Math.min(360, upwards ? above : below)) + 'px';
    const available = items();
    (last ? available.at(-1) : available[0])?.focus();
  }
  trigger.addEventListener('click', () => (menu.hidden ? open() : close(true)));
  trigger.addEventListener('keydown', (event) => {
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      open(event.key === 'ArrowUp');
    }
  });
  menu.addEventListener('click', (event) => {
    if (event.target.closest('button:not(:disabled)')) close(true);
  });
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const available = items(),
      current = available.indexOf(document.activeElement);
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const index =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? available.length - 1
            : (current + (event.key === 'ArrowDown' ? 1 : -1) + available.length) %
              available.length;
      available[index]?.focus();
    }
    if (event.key === 'Tab') close();
  });
  document.addEventListener('click', (event) => {
    if (!trigger.parentElement.contains(event.target)) close();
  });
  document.addEventListener('focusin', (event) => {
    if (!trigger.parentElement.contains(event.target)) close();
  });
  trigger.closest('dialog')?.addEventListener('close', () => close());
  window.addEventListener('resize', () => close());
}
