import { commandText } from './avatar-commands.mjs';
import { createNameComparator } from './library-order.mjs';

function afterAddress(text, address) {
  const source = [...text.matchAll(/[\p{L}\p{N}]+/gu)];
  const target = commandText(address).split(' ').filter(Boolean);
  if (
    !target.length ||
    !target.every((word, index) => commandText(source[index]?.[0] || '') === word)
  )
    return null;
  const last = source[target.length - 1];
  return text
    .slice(last.index + last[0].length)
    .replace(/^[\s,.:;!?—–-]+/u, '')
    .trim();
}

// Tools provide their own content and capabilities; this shell owns routing and lifecycle.
export function mountWorkPopup(document, window) {
  if (window.HlasWorkPopup) return window.HlasWorkPopup;
  const el = (id) => document.getElementById(id);
  const dialog = el('cameraPhotoDialog');
  if (!dialog) return;
  const supplementMenu = el('supplementMenu');
  const supplementTrigger = supplementMenu.querySelector('summary');
  const supplementOptions = supplementMenu.querySelector('.supplement-options');
  const t = (text) => window.HlasI18n?.t(text) || text;
  const tools = new Map();
  const shared = {
    'work-attach': 'attach',
    'work-close': 'close',
    'work-copy': 'copy',
    'work-help': 'help',
    'work-undo': 'undo',
  };
  let current = null,
    revision = 0,
    busy = false,
    message = '',
    reading = false;
  const tool = () => tools.get(current);
  const catalog = () =>
    (window.HlasReactions?.library || [])
      .filter(
        (item) =>
          item.enabled &&
          (shared[item.event] || [...tools.values()].some((entry) => entry.events[item.event])),
      )
      .map((definition) => ({
        definition,
        label: window.HlasReactions.label(definition),
        phrases: (definition.phrases[el('communicationLanguage').value] || []).map(
          (phrase) => window.HlasMessageFormat?.format(phrase) ?? phrase,
        ),
      }));
  function applicable(event) {
    if (event === 'work-close' || event === 'work-help') return !!current;
    if (shared[event]) return !!tool()?.[shared[event]];
    return (
      [...tools.values()].some((entry) => entry.events[event]?.open) || !!tool()?.events[event]
    );
  }
  function available(event) {
    if (!applicable(event)) return false;
    const action = shared[event] || tool()?.events[event]?.action;
    if (action === 'attach' && busy) return false;
    return tool()?.available?.(action) !== false;
  }
  function render() {
    for (const [id, entry] of tools) {
      el(entry.panel).hidden = id !== current;
      const option = el('workTool').querySelector(`[value="${id}"]`);
      if (option) option.textContent = t(entry.label);
    }
    el('workTool').value = current || '';
    el('cameraPhotoHeading').textContent = t(tool()?.label || 'Supplement');
    el('workState').textContent = t(tool()?.state?.() || '');
    el('cameraPhotoStatus').textContent = t(message);
    el('workHint').textContent = t(
      'Tool commands require a separate utterance with the assistant address. Copying and adding to a message keep this window open. Nothing is sent automatically.',
    );
    for (const [event, action] of Object.entries(shared)) {
      const button = el('work-' + action);
      button.hidden = !applicable(event);
      button.disabled = !available(event);
    }
    const address = el('assistantAddress')?.value.trim() || '';
    const items = catalog().filter(
      (item) => applicable(item.definition.event) && item.phrases.length,
    );
    const compareCommands = createNameComparator(el('uiLanguage')?.value || 'en');
    items.sort((a, b) => compareCommands(a.label, b.label));
    el('cameraPhotoCommands').textContent = items
      .map((item) => `${item.label}: ${address}, ${item.phrases[0]}`)
      .join(' · ');
    for (const entry of tools.values()) entry.render?.();
    for (const button of document.querySelectorAll('[data-work-open]')) {
      button.disabled = !!window.HlasResources?.active || document.hidden;
      button.setAttribute(
        'aria-expanded',
        String(dialog.open && button.dataset.workOpen === current),
      );
    }
    const select = el('workTool');
    const compare = createNameComparator(window.HlasI18n?.language || 'en');
    const options = [...select.options].sort((a, b) => compare(a.textContent, b.textContent));
    if (options.some((option, index) => select.options[index] !== option)) {
      select.replaceChildren(...options);
      select.value = current || '';
    }
    const buttons = [...supplementOptions.children].sort((a, b) =>
      compare(
        t(tools.get(a.dataset.workOpen)?.label || ''),
        t(tools.get(b.dataset.workOpen)?.label || ''),
      ),
    );
    if (buttons.some((button, index) => supplementOptions.children[index] !== button))
      supplementOptions.replaceChildren(...buttons);
  }
  function changed() {
    window.dispatchEvent(new window.Event('hlas:work-state'));
    window.dispatchEvent(new window.Event('hlas:local-commands-changed'));
  }
  function stopReading() {
    if (reading) window.HlasSpeech?.stopRemark();
    reading = false;
  }
  function close(notify = true) {
    if (!current) return false;
    const previous = tool();
    revision++;
    stopReading();
    current = null;
    previous?.deactivate?.();
    for (const entry of tools.values()) entry.reset?.();
    if (dialog.open) dialog.close();
    message = '';
    render();
    changed();
    if (notify && previous?.closeEvent) window.HlasReactions?.run(previous.closeEvent);
    return true;
  }
  async function open(id, ticket) {
    if (!tools.has(id)) throw Error('The requested tool is unavailable.');
    if (document.hidden || window.HlasResources?.active)
      throw Error('Tools are unavailable while the page is hidden or saving resources.');
    if (current === id) {
      await tool().activate?.(ticket);
      render();
      return true;
    }
    const fresh = !current;
    revision++;
    const openedRevision = revision;
    stopReading();
    const previous = tool();
    previous?.deactivate?.();
    if (previous?.closeEvent) window.HlasReactions?.run(previous.closeEvent);
    if (fresh) for (const entry of tools.values()) entry.reset?.();
    current = id;
    message = '';
    window.HlasDialogs.show(dialog);
    render();
    changed();
    const selected = tool();
    try {
      await selected.activate?.(ticket);
    } catch (error) {
      if (revision === openedRevision && tool() === selected) close();
      throw error;
    }
    render();
    return revision === openedRevision;
  }
  async function execute(event, ticket = {}) {
    if (ticket.valid && !ticket.valid()) return false;
    if (!available(event)) throw Error('This command is unavailable in the current tool or state.');
    message = '';
    if (event === 'work-close') {
      const ending = window.HlasReactions?.definition?.(tool()?.closeEvent);
      if (ending?.enabled) window.HlasStates?.event(ending.id);
      return close(false);
    }
    if (event === 'work-help') {
      el('cameraPhotoCommands').hidden = false;
      render();
      el('cameraPhotoCommands').scrollIntoView?.({ block: 'nearest' });
      return true;
    }
    const owner = [...tools.entries()].find(([, entry]) => entry.events[event]?.open);
    if (owner) return open(owner[0], ticket);
    const entry = tool(),
      action = shared[event] || entry.events[event]?.action;
    const completed = await entry[action](ticket);
    render();
    return completed !== false;
  }
  async function perform(event) {
    try {
      if (tool()?.events[event]?.reactionBefore) {
        if (!available(event))
          throw Error('This command is unavailable in the current tool or state.');
        const expectedRevision = revision;
        const ticket = window.HlasReactions?.run(event);
        if (ticket?.spoken && !(await ticket.spoken)) return;
        if (expectedRevision === revision) await execute(event);
      } else if (await execute(event)) window.HlasReactions?.run(event);
    } catch (error) {
      api.status(error.message || 'The command failed.');
    }
  }
  function match(text, { probe = false } = {}) {
    const normalized = commandText(text);
    const matches = catalog().filter(
      (item) =>
        applicable(item.definition.event) &&
        item.phrases.some((phrase) => commandText(phrase) === normalized),
    );
    if (!matches.length) return false;
    if (!probe) {
      if (matches.length > 1)
        api.status(
          'This phrase is assigned to multiple available commands. Edit the trigger phrases.',
        );
      else void perform(matches[0].definition.event);
    }
    return true;
  }
  const api = {
    register(id, entry) {
      tools.set(id, entry);
      let button = document.querySelector(`[data-work-open="${id}"]`);
      if (!button) {
        button = document
          .getElementById('workToolButtonTemplate')
          .content.firstElementChild.cloneNode(true);
        button.dataset.workOpen = id;
        button.textContent = entry.label;
        supplementOptions.append(button);
      }
      button.addEventListener('click', () => {
        supplementMenu.open = false;
        if (dialog.open && current === id) void perform('work-close');
        else void perform(Object.keys(entry.events).find((event) => entry.events[event].open));
      });
      el('workTool').add(new window.Option(t(entry.label), id));
      const compare = createNameComparator(el('uiLanguage')?.value || 'en');
      const options = [...el('workTool').options].sort((a, b) =>
        compare(a.textContent, b.textContent),
      );
      el('workTool').replaceChildren(...options);
      for (const event of Object.keys(entry.events))
        window.HlasReactions?.registerOperation(event, (ticket) => execute(event, ticket));
      render();
    },
    open,
    close,
    execute,
    perform,
    render,
    catalog,
    discardAudio() {
      revision++;
      changed();
    },
    commandAvailable(event) {
      if (!shared[event] && ![...tools.values()].some((entry) => entry.events[event])) return true;
      return applicable(event);
    },
    status(text) {
      message = text;
      render();
      if (!dialog.open) window.HlasSettings?.notify(text, true);
    },
    read(text) {
      stopReading();
      if (!text.trim()) throw Error('There is no text to read.');
      api.discardAudio();
      reading = true;
      const accepted = window.HlasSpeech?.previewRemark({
        text,
        reaction: true,
        canPlay: () => current === 'dictation',
        onEnd: () => {
          reading = false;
          render();
        },
      });
      if (!accepted) {
        reading = false;
        throw Error('Select an available voice and finish current speech before reading.');
      }
      render();
    },
    routeTranscript(text, expectedRevision = revision) {
      // Never deliver an in-flight segment to a different tool or a reopened session.
      if (expectedRevision !== revision) return true;
      const rest = afterAddress(text, el('assistantAddress').value.trim());
      if (rest !== null && match(rest)) return true;
      if (current !== 'dictation') return false;
      if (rest !== null) {
        const definition = window.HlasReactions?.match(rest, { peek: true });
        if (['actions-stop', 'speech-stop'].includes(definition?.event)) {
          window.HlasReactions.request(definition.event, { definition });
          return true;
        }
      }
      if (!reading) tool().append(text);
      return true;
    },
    get active() {
      return current;
    },
    get revision() {
      return revision;
    },
    get reading() {
      return reading;
    },
    get busy() {
      return busy;
    },
  };
  window.HlasWorkPopup = api;
  for (const [event, action] of Object.entries(shared)) {
    window.HlasReactions?.registerOperation(event, (ticket) => execute(event, ticket));
    el('work-' + action).addEventListener('click', () => void perform(event));
  }
  el('workTool').addEventListener('change', () => {
    const entry = tools.get(el('workTool').value);
    void perform(Object.keys(entry.events).find((event) => entry.events[event].open));
  });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void perform('work-close');
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) close();
  });
  window.addEventListener('hlas:camera-command', (event) => {
    if (!match(event.detail.text, { probe: !!event.detail.probe })) return;
    event.preventDefault();
    event.detail.status = t('Tool command received.');
  });
  window.addEventListener('hlas:animation-vocabulary', (event) => {
    event.detail.phrases.push(...catalog().flatMap((item) => item.phrases));
  });
  window.addEventListener('hlas:chat-state', (event) => {
    busy = !!event.detail.busy;
    render();
  });
  window.addEventListener('hlas:chat-view', (event) => {
    if (event.detail.id && api.conversation && event.detail.id !== api.conversation) close();
    if (event.detail.id) api.conversation = event.detail.id;
  });
  const suspend = () => {
    if (document.hidden || window.HlasResources?.active) close();
    render();
  };
  document.addEventListener('visibilitychange', suspend);
  window.addEventListener('hlas:resource-state', suspend);
  window.addEventListener('pagehide', () => close());
  for (const event of ['hlas:ui-language', 'hlas:communication-language', 'hlas:event-phrases'])
    window.addEventListener(event, render);
  document.addEventListener('pointerdown', (event) => {
    if (!supplementMenu.contains(event.target)) supplementMenu.open = false;
  });
  supplementMenu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && supplementMenu.open) {
      event.preventDefault();
      supplementMenu.open = false;
      supplementTrigger.focus();
    }
  });
  function positionMenu() {
    if (!supplementMenu.open) return;
    const anchor = supplementTrigger.getBoundingClientRect();
    const bounds = supplementOptions.getBoundingClientRect();
    const top =
      anchor.bottom + bounds.height + 8 <= window.innerHeight
        ? anchor.bottom + 4
        : Math.max(8, anchor.top - bounds.height - 4);
    supplementOptions.style.left =
      Math.max(8, Math.min(anchor.left, window.innerWidth - bounds.width - 8)) + 'px';
    supplementOptions.style.top = top + 'px';
  }
  supplementMenu.addEventListener('toggle', () => {
    if (supplementMenu.open) {
      // Use the top layer so the transformed chat cannot shift or clip the menu.
      supplementOptions.showPopover();
      positionMenu();
    } else {
      supplementOptions.hidePopover();
    }
  });
  window.addEventListener('resize', positionMenu);
  document.addEventListener('scroll', positionMenu, true);
  return api;
}
