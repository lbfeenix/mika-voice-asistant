import { createNameComparator, sortLibraryItems } from './library-order.mjs';
import { confirmDeletion } from './confirm-deletion.mjs';
import { ReactionRunner } from './reaction-runner.mjs';
import { afterCommandPrefix, AnimationCommands, commandText } from './avatar-commands.mjs';
import { AnimationClicks } from './avatar-clicks.mjs';

export const SYSTEM_EVENTS = {
  'work-attach': 'Tools - add to message',
  'work-close': 'Tools - close window',
  'work-copy': 'Tools - copy',
  'work-help': 'Tools - commands',
  'work-undo': 'Tools - undo last change',
  'dictation-open': 'Dictation - open',
  'dictation-close': 'Dictation - close',
  'dictation-new': 'Dictation - new',
  'dictation-pause': 'Dictation - pause',
  'dictation-read': 'Dictation - read',
  'dictation-resume': 'Dictation - resume',
  'photo-retake': 'Photo - retake',

  'development-draft': 'Development - draft task',
  'codex-limit': 'Codex - usage limit warning',
  'elevenlabs-limit': 'ElevenLabs - credit warning',
  'development-start': 'Development - start task',
  'recording-warning': 'Recording - approaching limit',
  'recording-limit': 'Recording - time limit reached',
  'photo-open': 'Photo - open camera',
  'photo-capture': 'Photo - take',
  'photo-cancel': 'Photo - cancel',
  'person-present': 'Camera - person present',
  'person-absent': 'Camera - person absent',
  'actions-stop': 'Actions - stop',
  'conversation-new': 'Conversation - start new',
  'daily-briefing': 'Daily briefing',
  wake: 'Conversation - greet',
  stop: 'Conversation - say goodbye',
  'question-input-completed': 'Question - voice input completed',
  thinking: 'Response - wait',
  speaking: 'Response - speak',
  'speech-stop': 'Response - stop speaking',
  repeat: 'Response - repeat',
  idle: 'Activity - idle',
  'music-start': 'Music - start listening',
  'music-stop': 'Music - stop listening',
  'dance-start': 'Dance - start',
  'dance-stop': 'Dance - stop',
  'music-dance': 'Dance - animations to music',
  'playback-artist': 'Playback - play by artist',
  'playback-next': 'Playback - next track',
  'playback-pause': 'Playback - pause',
  'playback-play': 'Playback - play or resume',
  'playback-previous': 'Playback - previous track',
  'playback-stop': 'Playback - stop',
  'knowledge-changed': 'Knowledge - changed',
  'visual-knowledge': 'Visualization - knowledge',
  'visual-world-next': 'Visualization - next place',
  'visual-world-context': 'Visualization - current place',
  'visual-zoom-in': 'Visualization - zoom in',
  'visual-zoom-out': 'Visualization - zoom out',
  'visual-world': 'Visualization - world map',
  'visual-topics': 'Visualization - topics',
  'visual-memory': 'Visualization - memories',
  'visual-projects': 'Visualization - projects',
  'visual-close': 'Visualization - close',
  'reminder-created': 'Reminder - created',
  'reminder-cancelled': 'Reminder - cancelled',
  'reminder-fired': 'Reminder - due',
  error: 'Request - error',
  rejection: 'Request - rejected',
};
const PHRASE_FIELDS = {
  wake: 'wakePhrase',
  stop: 'stopPhrase',
  'music-start': 'musicStartPhrase',
  'music-stop': 'musicStopPhrase',
  'dance-start': 'musicDanceStartPhrase',
  'dance-stop': 'musicDanceStopPhrase',
};
const emptyEvent = (id) => ({
  id,
  event: 'custom',
  name: '',
  enabled: true,
  modelCallable: true,
  modelDescription: '',
  animations: [],
  selection: 'random',
  phrases: { cs: [], en: [] },
  text: { cs: [], en: [] },
  vocalReaction: '',
  timing: 'together',
  cooldown: 0,
  clickParts: [],
});

export function mountReactions(document, window) {
  const cloneTemplate = (id) =>
    document.getElementById(id).content.firstElementChild.cloneNode(true);
  const el = (id) => document.getElementById(id);
  if (!el('reactionItems')) return;
  let library = structuredClone(window.HlasSettings.get('eventReactions')),
    saving = false,
    newEntry = null,
    saveQueue = Promise.resolve();
  const t = (text) => window.HlasI18n?.t(text) || text,
    language = () => el('communicationLanguage').value;
  const format = (text, arguments_) => window.HlasMessageFormat?.format(text, arguments_) ?? text;
  const label = (item) => (item.event === 'custom' ? item.name : t(SYSTEM_EVENTS[item.event]));
  const animations = () => window.HlasAvatarReactions?.items() || [];
  const status = (text, error = false) => {
    el('reactionStatus').textContent = text;
    el('reactionStatus').classList.toggle('error', error);
  };
  const bridgeAction = (motion, valid, options = {}) =>
    window.HlasAvatarReactions?.playList(motion, valid, options);
  let stoppingActions = false;
  const stop = () => window.HlasAvatarReactions?.stop({ preserveMusic: stoppingActions });
  const runner = new ReactionRunner({
    items: () => library,
    language,
    format,
    onEvent: (id) => window.HlasStates?.event(id),
    speech: () => window.HlasSpeech,
    onState: (busy) =>
      window.dispatchEvent(new window.CustomEvent('hlas:reaction-state', { detail: { busy } })),
    onError: (error) =>
      window.HlasSettings.notify(error.message || 'The reaction could not be played.', true),
  });
  const commands = new AnimationCommands({
    items: () =>
      library
        .filter(
          (item) =>
            item.enabled &&
            (!item.event.startsWith('visual-') || operations.has(item.event)) &&
            window.HlasWorkspace?.commandAvailable?.(item.event) !== false &&
            window.HlasWorkPopup?.commandAvailable(item.event) !== false &&
            ![
              'daily-briefing',
              'development-draft',
              'development-start',
              'knowledge-changed',
              'playback-artist',
              'reminder-created',
              'reminder-cancelled',
              'reminder-fired',
            ].includes(item.event),
        )
        .map((item) => ({
          ...item,
          rules: { commands: item.phrases[language()].map((text) => format(text)) },
        })),
  });
  const clicks = new AnimationClicks({
    items: () =>
      library
        .filter(
          (item) =>
            item.enabled &&
            ![
              'daily-briefing',
              'development-draft',
              'development-start',
              'knowledge-changed',
              'reminder-created',
              'reminder-cancelled',
              'reminder-fired',
            ].includes(item.event),
        )
        .map((item) => ({
          ...item,
          rules: { clickEnabled: !!item.clickParts.length, clickParts: item.clickParts },
        })),
  });
  function options(event, provided = {}) {
    const definition = provided.definition || library.find((item) => item.event === event);
    let override = {};
    if (
      el('avatarStage')?.dataset.avatarRenderer === 'jarvis' &&
      definition?.event === 'custom' &&
      definition.animations?.length
    ) {
      const lines = (key) =>
        (window.HlasSettings.get(key) ?? '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
      override = {
        literalText: false,
        definition: {
          ...definition,
          text: {
            cs: lines('jarvisMotionRepliesCs'),
            en: lines('jarvisMotionRepliesEn'),
          },
          vocalReaction: '',
        },
      };
    }
    return {
      action: (motion, valid) =>
        bridgeAction(motion, valid, {
          automatic: provided.automatic,
          origin: provided.origin || event,
        }),
      failureAction: (motion, valid) => bridgeAction(motion, valid, { origin: 'failure' }),
      stop,
      ...(event === 'elevenlabs-limit' ? { localSpeech: true } : {}),
      ...provided,
      ...override,
    };
  }
  const operations = new Map();
  operations.set('speech-stop', () => window.HlasSpeech.stopAnswer());
  operations.set('repeat', (ticket) => window.HlasSpeech.repeatLastAnswer(ticket));
  for (const kind of ['wake', 'stop'])
    operations.set(kind, () =>
      window.dispatchEvent(
        new window.CustomEvent('hlas:system-operation', { cancelable: true, detail: { kind } }),
      ),
    );
  for (const kind of ['reminder-created', 'reminder-cancelled', 'reminder-fired'])
    operations.set(kind, () => true);
  const api = {
    setCodexLimitText: (text, code) => api.setLimitText('codex-limit', text, code),
    async setLimitText(event, text, code) {
      await api.flush();
      return save(() => {
        const next = structuredClone(library),
          item = next.find((entry) => entry.event === event);
        if (!item) throw Error('The limit warning event is unavailable.');
        item.text[code] = text ? [text] : [];
        return next;
      });
    },
    async flush() {
      for (const editor of editors.values()) {
        if (editor.timer != null) editor.schedule(true);
      }
      const saved = await saveQueue;
      if (saved === false) throw Error('Save valid reactions before generating languages.');
      if (newEntry) throw Error('Save valid reactions before generating languages.');
      if (saving) throw Error('Wait for the reactions to finish saving.');
    },
    registerOperation(event, operation) {
      operations.set(event, operation);
      return () => {
        if (operations.get(event) === operation) operations.delete(event);
      };
    },
    run: (event, provided) => runner.run(event, options(event, provided)),
    request: (event, provided = {}) => {
      if (event === 'conversation-new') return window.HlasChat?.startNewConversation();
      if (event === 'speech-stop') {
        window.HlasSpeech.stopAnswer();
        return runner.run(event, options(event, provided));
      }
      if (event === 'actions-stop') {
        stoppingActions = true;
        try {
          window.dispatchEvent(new window.CustomEvent('hlas:voice-queue-clear'));
          window.dispatchEvent(new window.CustomEvent('hlas:speech-stop'));
          window.dispatchEvent(
            new window.CustomEvent('hlas:interrupt', {
              detail: { preserveMusic: true, stopActions: true },
            }),
          );
          stop();
        } finally {
          stoppingActions = false;
        }
        return runner.run(event, options(event, provided));
      }
      return runner.request(
        event,
        options(event, { operation: operations.get(event), ...provided }),
      );
    },
    availableIds: () =>
      library
        .filter(
          (item) =>
            item.enabled &&
            window.HlasWorkPopup?.commandAvailable(item.event) !== false &&
            window.HlasWorkspace?.commandAvailable?.(item.event) !== false &&
            (item.modelCallable ?? item.event === 'custom') &&
            item.phrases[language()].length &&
            (item.event === 'custom' || operations.has(item.event)),
        )
        .map((item) => item.id),
    async execute(id, valid, parameters = {}) {
      const item = library.find((item) => item.id === id && item.enabled);
      if (!item || !api.availableIds().includes(id))
        throw Error('The requested local event is no longer available.');
      if (!valid())
        throw Object.assign(Error('The local action was interrupted.'), { kind: 'rejection' });
      if (item.event === 'stop') window.dispatchEvent(new window.CustomEvent('hlas:speech-stop'));
      const operation = operations.get(item.event);
      const completed = Promise.resolve(true);
      const result = operation
        ? await operation({
            valid,
            done: completed,
            spoken: completed,
            modelAction: true,
            ...parameters,
          })
        : true;
      if (!valid())
        throw Object.assign(Error('The local action was interrupted.'), { kind: 'rejection' });
      if (result === false)
        throw Object.assign(Error('The request was declined.'), { kind: 'rejection' });
      return true;
    },
    match: (text, provided) => commands.match(text, provided),
    matchSpokenVariant(text) {
      if (language() !== 'cs') return null;
      const variant = commands.matchWithoutCzechPronouns(text);
      return variant && !commands.match(text, { peek: true }) ? variant : null;
    },
    matchArtist(text) {
      const definition = api.definition('playback-artist');
      if (!definition?.enabled) return null;
      const phrases = definition.phrases[language()].map((phrase) => format(phrase));
      const name = phrases
        .map((phrase) => afterCommandPrefix(text, phrase))
        .filter(Boolean)
        .sort((left, right) => left.length - right.length)[0];
      return name && commandText(name) ? { definition, name } : null;
    },
    click: (part) => clicks.match(part),
    definition: (event) => library.find((item) => item.event === event),
    openEditor({ id, event }, opener) {
      const editor = id
        ? editors.get(id)
        : [...editors.values()].find(({ item }) => item.event === event);
      if (!editor) return;
      window.HlasConversationView.openSettings(opener, 'reactionSettings');
      editor.detail.open = true;
      const summary = editor.detail.querySelector('summary');
      summary.focus({ preventScroll: true });
      summary.scrollIntoView?.({ block: 'start' });
    },
    matchesBriefing(text) {
      const item = api.definition('daily-briefing');
      if (!item?.enabled) return false;
      const phrase = commandText(text);
      const address = ['mika', 'miko', el('assistantName').value, el('assistantAddress').value]
        .map(commandText)
        .filter(Boolean)
        .sort((left, right) => right.length - left.length)
        .find((value) => phrase.startsWith(value + ' '));
      const command = address ? phrase.slice(address.length + 1) : phrase;
      return item.phrases[language()].some((value) => command === commandText(format(value)));
    },
    label,
    cancel: () => runner.cancel(),
    get preservingMusic() {
      return stoppingActions;
    },
    get library() {
      return library;
    },
    get settingsItems() {
      return [...library, ...missingSystemItems()];
    },
    get activeEvent() {
      return runner.current?.event || runner.motionState?.event || null;
    },
    get busy() {
      return runner.busy;
    },
    get revision() {
      return runner.generation;
    },
    animationItems(items, event) {
      const definitions = library.filter(
        (item) => item.enabled && (event ? item.event === event : true),
      );
      return items.map((item) => {
        const assigned = definitions.filter((definition) =>
          definition.animations.includes(item.id),
        );
        const definition = assigned.find((definition) => definition.event === event);
        return {
          ...item,
          rules: {
            ...item.rules,
            commands: [],
            commandsByLanguage: { cs: [], en: [] },
            clickEnabled: false,
            clickParts: [],
            events: assigned.map((definition) => definition.event),
            idleEnabled: assigned.some((definition) => definition.event === 'idle'),
            danceEnabled: assigned.some((definition) => definition.event === 'music-dance'),
            cooldown: definition?.cooldown ?? 0,
          },
        };
      });
    },
  };
  window.HlasReactions = api;
  window.addEventListener('hlas:recording-event', (event) => {
    const recordingId = event.detail.id;
    const duringCapture = !!window.HlasListener?.capturePlaybackAllowed;
    api.run(event.detail.event, {
      duringCapture,
      silent: !duringCapture && (event.detail.recording || !!window.HlasListener?.occupied),
      valid: () => !recordingId || window.HlasListener?.recordingId === recordingId,
    });
  });
  el('recordingPlaybackMode')?.addEventListener('change', () => {
    if (['recording-warning', 'recording-limit'].includes(api.activeEvent)) api.cancel();
  });
  window.addEventListener('hlas:recording-state', ({ detail }) => {
    if (api.activeEvent === 'recording-warning' && !detail.active) api.cancel();
  });
  const completed = (event) => {
    const definition = event.detail.id
      ? library.find((item) => item.id === event.detail.id && item.event === event.detail.event)
      : api.definition(event.detail.event);
    if (!definition?.enabled) return;
    const text = event.detail.text || '';
    const code = language(),
      variants = definition.text[code] || [];
    const response =
      event.detail.event === 'reminder-fired' && text
        ? variants.length
          ? variants.map((value) =>
              value.includes('{reminder}')
                ? format(value, { reminder: text })
                : `${text}. ${format(value)}`,
            )
          : [text]
        : text
          ? [text]
          : variants.map((value) => format(value));
    const ticket = api.run(definition.event, {
      requireSpeech: event.detail.event === 'reminder-fired',
      literalText: true,
      definition: {
        ...definition,
        ...(definition.event === 'knowledge-changed' && text ? { cooldown: 0 } : {}),
        text: { cs: [], en: [], [code]: response },
      },
    });
    event.detail.processed = ticket.spoken;
  };
  window.addEventListener('hlas:knowledge-changed', completed);
  window.addEventListener('hlas:local-event-completed', completed);
  for (const name of [
    'hlas:interrupt',
    'hlas:stop-all',
    'hlas:conversation-changing',
    'hlas:listener-stop',
    'hlas:microphone-start',
    'hlas:reaction-cancel',
    'hlas:speech-stop',
    'hlas:before-animation-play',
    'hlas:question-submitting',
    'hlas:transcript',
  ])
    window.addEventListener(name, api.cancel);
  // Microphone activity is unconfirmed; accepted questions and commands cancel reactions above.
  window.addEventListener('hlas:speech-state', (event) => {
    if (event.detail.busy && !event.detail.reaction && api.activeEvent === 'idle') api.cancel();
  });
  window.addEventListener('hlas:manual-audio-state', (event) => {
    if (event.detail.busy) api.cancel();
  });
  function syncPhrases() {
    for (const [event, field] of Object.entries(PHRASE_FIELDS)) {
      const item = api.definition(event);
      el(field).value = item?.enabled
        ? [...new Set(item.phrases[language()].map((text) => format(text)))].join('\n')
        : '';
    }
    window.dispatchEvent(new window.Event('hlas:local-commands-changed'));
    window.dispatchEvent(new window.Event('hlas:event-phrases'));
  }
  window.addEventListener('hlas:communication-language', () => {
    api.cancel();
    syncPhrases();
    updateEditorLanguage();
  });
  for (const id of [
    'assistantGender',
    'profileGender',
    'assistantName',
    'profileName',
    'profileDisplayName',
  ])
    el(id)?.addEventListener('change', () => {
      api.cancel();
      syncPhrases();
    });
  const editors = new Map();
  function updateEditorLanguage() {
    for (const editor of editors.values()) editor.updateFields();
  }
  window.addEventListener('hlas:texts-updated', () => {
    library = structuredClone(window.HlasSettings.get('eventReactions'));
    for (const editor of editors.values()) window.clearTimeout(editor.timer);
    editors.clear();
    el('reactionItems').replaceChildren();
    api.cancel();
    syncPhrases();
    render();
  });
  function refreshVocal(editor, selected = editor.vocal.value) {
    const language = el('uiLanguage')?.value || 'en',
      sounds = (window.HlasVocalLibrary?.groups?.() || []).map(({ id, labels, builtin }) => ({
        id,
        name: labels[language] || labels.en || labels.cs || id,
        builtin,
      }));
    editor.vocal.replaceChildren(new window.Option(t('No saved sound'), ''));
    if (selected && !sounds.some((sound) => sound.id === selected))
      editor.vocal.add(
        new window.Option(t('Unavailable saved sound') + ' · ' + selected, selected),
      );
    for (const sound of sortLibraryItems(sounds, language))
      editor.vocal.add(new window.Option(sound.name, sound.id));
    editor.vocal.value = selected;
  }
  for (const name of ['hlas:vocal-library', 'hlas:ui-language'])
    window.addEventListener(name, () => {
      for (const editor of editors.values()) refreshVocal(editor);
    });
  function selectedAnimations(editor) {
    const checked = [...editor.motion.querySelectorAll('input:checked')].map((node) => node.value);
    return [
      ...editor.animationOrder.filter((id) => checked.includes(id)),
      ...checked.filter((id) => !editor.animationOrder.includes(id)),
    ];
  }
  function refreshAnimations(editor) {
    const ids = editor.animationOrder;
    const catalog = animations(),
      missing = ids.filter((id) => !catalog.some((item) => item.id === id));
    const rows = [];
    const choices = [
      ...catalog,
      ...missing.map((id) => ({ id, name: t('Unavailable animation') + ' · ' + id })),
    ];
    for (const item of sortLibraryItems(choices, el('uiLanguage')?.value || 'en')) {
      const row = cloneTemplate('reactionAnimationChoiceTemplate');
      const input = row.querySelector('input');
      input.value = item.id;
      input.checked = ids.includes(item.id);
      input.dataset.animation = item.id;
      const name = row.querySelector('[data-name]');
      name.textContent = (input.checked ? `${ids.indexOf(item.id) + 1}. ` : '') + item.name;
      rows.push(row);
      input.onchange = () => {
        editor.animationOrder = input.checked
          ? [...ids, item.id]
          : ids.filter((id) => id !== item.id);
        refreshAnimations(editor);
        editor.schedule?.(true);
      };
      if (input.checked)
        for (const [symbol, direction, title] of [
          ['↑', -1, 'Move animation up'],
          ['↓', 1, 'Move animation down'],
        ]) {
          const button = row.querySelector('[data-move="' + direction + '"]');
          button.textContent = symbol;
          button.title = t(title);
          button.setAttribute('aria-label', t(title) + ' · ' + item.name);
          const index = ids.indexOf(item.id);
          button.disabled = direction < 0 ? index === 0 : index === ids.length - 1;
          button.onclick = () => {
            const other = index + direction;
            if (other < 0 || other >= ids.length) return;
            [ids[index], ids[other]] = [ids[other], ids[index]];
            refreshAnimations(editor);
            editor.schedule?.(true);
          };
        }
      else row.querySelectorAll('[data-move]').forEach((button) => button.remove());
    }
    editor.motion.replaceChildren(...rows);
    editor.empty.hidden = rows.length > 0;
    const meta = editor.meta;
    if (meta)
      meta.textContent =
        t(editor.item.event === 'custom' ? 'Custom event' : 'System event') +
        ' · ' +
        t(editor.item.enabled ? 'Enabled' : 'Disabled') +
        ' · ' +
        editor.item.animations
          .map((id) => animations().find((item) => item.id === id)?.name || id)
          .join(', ');
  }
  const variants = (node, count, max) => {
    if (!node.checkValidity()) throw Error(node.validationMessage);
    const lines = node.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (
      lines.length > count ||
      lines.some((line) => line.length > max || /[\x00-\x1f]/u.test(line))
    )
      throw Error('The event contains too many or overly long lines.');
    return lines;
  };
  function save(build) {
    const pending = saveQueue.then(async () => {
      saving = true;
      api.cancel();
      try {
        const next = build();
        if (!next) return false;
        library = await window.HlasSettings.saveEventReactions(next);
        if (newEntry && library.some((item) => item.id === newEntry.id)) newEntry = null;
        syncPhrases();
        window.dispatchEvent(new window.Event('hlas:animation-rules'));
        window.dispatchEvent(new window.Event('hlas:reactions-saved'));
        status('Reactions saved.');
        render();
        return true;
      } catch (error) {
        status(error.message, true);
        return false;
      } finally {
        saving = false;
      }
    });
    saveQueue = pending;
    return pending;
  }
  function updateRemoveButton(button, item) {
    button.disabled = item.event !== 'custom';
    button.title = t('Delete reaction');
    button.setAttribute('aria-label', button.title + ' · ' + label(item));
  }
  function missingSystemItems() {
    return Object.keys(SYSTEM_EVENTS)
      .filter((event) => !library.some((item) => item.event === event))
      .map((event) => {
        let id = event;
        while (library.some((item) => item.id === id)) id = 'system-' + id;
        const template = window.HlasSettings.defaults?.eventReactions?.find(
          (item) => item.event === event,
        );
        return {
          ...emptyEvent(id),
          event,
          enabled: false,
          modelCallable: template?.modelCallable ?? false,
          modelDescription: template?.modelDescription ?? '',
        };
      });
  }
  function render(openId = null, replaceId = null) {
    const existing = new Map(
        [...el('reactionItems').children].map((row) => [row.dataset.eventId, row]),
      ),
      previous = new Map(editors),
      nodes = [];
    editors.clear();
    for (const item of sortLibraryItems(
      [...(newEntry ? [newEntry] : []), ...api.settingsItems],
      el('uiLanguage')?.value || 'en',
      label,
      (item) => item.event !== 'custom',
    )) {
      if (existing.has(item.id) && item.id !== replaceId) {
        const row = existing.get(item.id),
          editor = previous.get(item.id);
        editor.item = item;
        editor.title.textContent = label(item);
        updateRemoveButton(editor.remove, item);
        editors.set(item.id, editor);
        if (item.id === openId) editor.detail.open = true;
        nodes.push(row);
        continue;
      }
      const row = cloneTemplate('eventReactionEditorTemplate');
      row.dataset.eventId = item.id;
      const part = (key) => row.querySelector('[data-reaction-part="' + key + '"]');
      const field = (key) => row.querySelector('[data-field="' + key + '"]');
      const detail = part('rules');
      detail.open = item.id === openId;
      const title = part('title');
      const hint = part('meta');
      title.textContent = label(item);
      if (item.event === 'custom') title.dataset.i18nIgnore = '';
      hint.textContent =
        t(item.event === 'custom' ? 'Custom event' : 'System event') +
        ' · ' +
        t(item.enabled ? 'Enabled' : 'Disabled') +
        ' · ' +
        item.animations
          .map((id) => animations().find((animation) => animation.id === id)?.name || id)
          .join(', ');
      hint.dataset.i18nIgnore = '';

      const preview = part('preview');
      preview.title = t('Try reaction');
      preview.setAttribute('aria-label', t('Try reaction') + ' · ' + label(item));
      const enabled = field('enabled');
      enabled.checked = item.enabled;
      const system = field('event');
      const compare = createNameComparator(el('uiLanguage')?.value || 'en');
      const systemChoices = Object.entries(SYSTEM_EVENTS).sort((a, b) => compare(t(a[1]), t(b[1])));
      for (const [id, label] of [...systemChoices, ['custom', 'Custom event']])
        system.add(new window.Option(t(label), id));
      system.value = item.event;
      for (const option of system.options)
        if (
          option.value !== item.event &&
          library.some((other) => other.event === option.value && option.value !== 'custom')
        )
          option.disabled = true;
      const name = field('name');
      const nameRow = part('custom-name');
      name.value = item.event === 'custom' ? item.name : label(item);
      nameRow.hidden = item.event !== 'custom';
      const modelCallable = field('modelCallable');
      modelCallable.checked = item.modelCallable ?? item.event === 'custom';
      const modelDescription = field('modelDescription');
      modelDescription.value = item.modelDescription ?? '';
      const reminderHint = part('reminder-hint');
      reminderHint.hidden = item.event !== 'reminder-fired';
      system.onchange = () => {
        nameRow.hidden = system.value !== 'custom';
        name.value =
          system.value === 'custom' ? item.name || t('New event') : t(SYSTEM_EVENTS[system.value]);
        reminderHint.hidden = system.value !== 'reminder-fired';
        const template = window.HlasSettings.defaults?.eventReactions?.find(
          (item) => item.event === system.value,
        );
        modelCallable.checked = template?.modelCallable ?? system.value === 'custom';
        modelDescription.value = template?.modelDescription ?? '';
      };
      const motion = part('motions');
      const selection = field('selection');
      selection.value = item.selection;
      const phrases = {},
        texts = {};
      for (const code of ['cs', 'en']) {
        phrases[code] = field('phrases-' + code);
        phrases[code].value = item.phrases[code].join('\n');
        part('phrases-' + code).hidden = code !== language();
        window.HlasMessageFormat?.bindEditor(phrases[code]);
        texts[code] = field('text-' + code);
        texts[code].value = item.text[code].join('\n');
        part('text-' + code).hidden = code !== language();
        window.HlasMessageFormat?.bindEditor(texts[code]);
      }
      const vocal = field('vocalReaction');
      const timing = field('timing');
      timing.value = item.timing;
      const cooldown = field('cooldown');
      cooldown.value = item.cooldown;
      const parts = field('clickParts');
      for (const input of parts.querySelectorAll('input[type="checkbox"]'))
        input.checked = item.clickParts.includes(input.value);
      const partsColumn = part('parts');
      const knowledgeHint = part('knowledge-hint');
      const updateFields = () => {
        const knowledge = system.value === 'knowledge-changed';
        const briefing = system.value === 'daily-briefing';
        const artist = system.value === 'playback-artist';
        partsColumn.hidden = knowledge;
        knowledgeHint.hidden = !knowledge;
        part('playback-artist-hint').hidden = !artist;
        modelCallable.disabled = knowledge || artist;
        modelDescription.disabled = knowledge || artist;
        for (const name of [
          'animation-settings',
          'model-callable',
          'model-description',
          'preview',
          'timing',
          'vocal',
          'vocal-hint',
        ])
          part(name).hidden = briefing;
        for (const code of ['cs', 'en']) {
          part('phrases-' + code).hidden = knowledge || code !== language();
          part('text-' + code).hidden = knowledge || briefing || code !== language();
        }
      };
      system.addEventListener('change', updateFields);
      updateFields();
      const editor = {
        item,
        motion,
        vocal,
        title,
        detail,
        meta: hint,
        updateFields,
        empty: part('no-animations'),
        animationOrder: [...item.animations],
      };
      editors.set(item.id, editor);
      refreshAnimations(editor);
      refreshVocal(editor, item.vocalReaction || '');
      const read = () => {
        if (!cooldown.value || !cooldown.checkValidity())
          throw Error('Enter a repeat interval from 0 to 3600 seconds.');
        if (system.value === 'custom' && !name.value.trim())
          throw Error('Enter a name for the custom event.');
        return {
          ...item,
          event: system.value,
          name: system.value === 'custom' ? name.value.trim() : '',
          enabled: enabled.checked,
          modelCallable: system.value !== 'knowledge-changed' && modelCallable.checked,
          modelDescription: modelDescription.value.trim(),
          animations: selectedAnimations(editor),
          selection: selection.value,
          phrases:
            system.value === 'knowledge-changed'
              ? { cs: [], en: [] }
              : { cs: variants(phrases.cs, 20, 1000), en: variants(phrases.en, 20, 1000) },
          text:
            system.value === 'knowledge-changed'
              ? { cs: [], en: [] }
              : { cs: variants(texts.cs, 40, 1000), en: variants(texts.en, 40, 1000) },
          vocalReaction: vocal.value,
          timing: timing.value,
          cooldown: Number(cooldown.value),
          clickParts:
            system.value === 'knowledge-changed'
              ? []
              : [...parts.querySelectorAll('input:checked')].map((input) => input.value),
        };
      };
      preview.onclick = () => {
        try {
          if (window.HlasSpeech?.busy && !runner.busy)
            throw Error('Finish the current speech before trying a reaction.');
          const draft = read();
          api.run(draft.event, { definition: { ...draft, enabled: true }, preview: true });
          status('Trying reaction.');
        } catch (error) {
          status(error.message, true);
        }
      };
      editor.schedule = (immediate = false) => {
        window.clearTimeout(editor.timer);
        const persist = () => {
          editor.timer = null;
          return save(() => {
            if (editors.get(item.id) !== editor) return null;
            const draft = read();
            editor.animationOrder = [...draft.animations];
            return library.some((other) => other.id === item.id)
              ? library.map((other) => (other.id === item.id ? draft : other))
              : [draft, ...library];
          });
        };
        if (immediate) void persist();
        else editor.timer = window.setTimeout(persist, 400);
      };
      detail.addEventListener('input', () => editor.schedule());
      detail.addEventListener('change', () => editor.schedule(true));
      const remove = part('remove');
      editor.remove = remove;
      updateRemoveButton(remove, item);
      remove.dataset.removeReaction = item.id;
      remove.onclick = async () => {
        if (remove.disabled || !(await confirmDeletion(document, 'Delete reaction?', name.value)))
          return;
        window.clearTimeout(editor.timer);
        if (newEntry?.id === item.id) {
          newEntry = null;
          render();
          return;
        }
        await save(() => library.filter((other) => other.id !== item.id));
      };
      nodes.push(row);
    }
    const list = el('reactionItems');
    let cursor = list.firstChild;
    for (const node of nodes) {
      if (node === cursor) cursor = cursor.nextSibling;
      else list.insertBefore(node, cursor);
    }
    const kept = new Set(nodes);
    for (const node of [...list.children]) if (!kept.has(node)) node.remove();
  }
  el('newReaction').onclick = () => {
    if (saving) return;
    if (newEntry) {
      render(newEntry.id);
      return;
    }
    const item = { ...emptyEvent('event-' + window.crypto.randomUUID()), name: t('New event') };
    newEntry = item;
    render(item.id);
    editors.get(item.id).schedule(true);
  };
  for (const event of ['hlas:ready', 'hlas:local-commands-changed'])
    window.addEventListener(event, () => {
      for (const editor of editors.values()) refreshAnimations(editor);
    });
  window.addEventListener('hlas:ui-language', () => {
    for (const editor of editors.values()) {
      const detail = editor.motion.closest('details');
      detail.querySelector('summary span').textContent = label(editor.item);
      const choices = detail.querySelector('[data-field=event]');
      const system = choices.value;
      for (const option of choices.options)
        option.textContent = t(SYSTEM_EVENTS[option.value] || 'Custom event');
      choices.replaceChildren(
        ...sortLibraryItems(
          [...choices.options],
          el('uiLanguage')?.value || 'en',
          (option) => option.textContent,
          (option) => option.value !== 'custom',
        ),
      );
      choices.value = system;
      if (system !== 'custom')
        detail.querySelector('[data-field=name]').value = t(SYSTEM_EVENTS[system]);
      refreshAnimations(editor);
    }
    render();
  });
  window.addEventListener('pagehide', () => {
    for (const editor of editors.values()) if (editor.timer != null) editor.schedule(true);
  });
  window.addEventListener('beforeunload', api.cancel);
  syncPhrases();
  render();
  return api;
}
if (typeof window !== 'undefined') mountReactions(document, window);
