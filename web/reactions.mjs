import { sortLibraryItems } from './library-order.mjs';
import { confirmDeletion } from './confirm-deletion.mjs';
import { ReactionRunner } from './reaction-runner.mjs';
import { AnimationCommands } from './avatar-commands.mjs';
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

  'codex-limit': 'Codex - usage limit warning',
  'recording-warning': 'Recording - approaching limit',
  'recording-limit': 'Recording - time limit reached',
  'photo-open': 'Photo - open camera',
  'photo-capture': 'Photo - take',
  'photo-cancel': 'Photo - cancel',
  'person-present': 'Camera - person present',
  'person-absent': 'Camera - person absent',
  'actions-stop': 'Actions - stop',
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
  'memory-save': 'Memory - save',
  'memory-forget': 'Memory - forget',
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
            window.HlasWorkPopup?.commandAvailable(item.event) !== false &&
            ![
              'memory-save',
              'memory-forget',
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
              'memory-save',
              'memory-forget',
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
    async setCodexLimitText(text, code) {
      await api.flush();
      return save(() => {
        const next = structuredClone(library),
          item = next.find((entry) => entry.event === 'codex-limit');
        if (!item) throw Error('The Codex warning event is unavailable.');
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
            (item.modelCallable ?? item.event === 'custom') &&
            item.phrases[language()].length &&
            (item.event === 'custom' ||
              ['memory-save', 'memory-forget'].includes(item.event) ||
              operations.has(item.event)),
        )
        .map((item) => item.id),
    async execute(id, valid) {
      const item = library.find((item) => item.id === id && item.enabled);
      if (
        !item ||
        !api.availableIds().includes(id) ||
        ['memory-save', 'memory-forget'].includes(item.event)
      )
        throw Error('The requested local event is no longer available.');
      if (!valid())
        throw Object.assign(Error('The local action was interrupted.'), { kind: 'rejection' });
      if (item.event === 'stop') window.dispatchEvent(new window.CustomEvent('hlas:speech-stop'));
      const operation = operations.get(item.event);
      const completed = Promise.resolve(true);
      const result = operation
        ? await operation({ valid, done: completed, spoken: completed, modelAction: true })
        : true;
      if (!valid())
        throw Object.assign(Error('The local action was interrupted.'), { kind: 'rejection' });
      if (result === false)
        throw Object.assign(Error('The request was declined.'), { kind: 'rejection' });
      return true;
    },
    match: (text, provided) => commands.match(text, provided),
    click: (part) => clicks.match(part),
    definition: (event) => library.find((item) => item.event === event),
    label,
    cancel: () => runner.cancel(),
    get preservingMusic() {
      return stoppingActions;
    },
    get library() {
      return library;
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
      : api.definition(event.detail.event || 'memory-save');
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
      definition: { ...definition, text: { cs: [], en: [], [code]: response } },
    });
    event.detail.processed = ticket.spoken;
  };
  window.addEventListener('hlas:memory-saved', completed);
  window.addEventListener('hlas:local-event-completed', completed);
  window.addEventListener('hlas:ui-language', () => {
    const list = el('reminderItems');
    if (list)
      for (const button of list.querySelectorAll('button')) button.textContent = t('Remove');
  });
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
    for (const node of el('reactionItems').querySelectorAll(
      '[data-field^="phrases-"], [data-field^="text-"]',
    )) {
      node.parentElement.hidden = !node.dataset.field.endsWith('-' + language());
    }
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
      kinds = new Map();
    for (const group of window.HlasVocalLibrary?.groups?.() || []) {
      kinds.set(group.id, group.labels[language] || group.labels.en || group.labels.cs || group.id);
    }
    for (const clip of window.HlasVocalReactions?.clips?.() || []) {
      if (clip.kind && !kinds.has(clip.kind))
        kinds.set(
          clip.kind,
          clip.labels[language] || clip.labels.en || clip.labels.cs || clip.kind,
        );
    }
    editor.vocal.replaceChildren(new window.Option(t('No saved sound'), ''));
    if (selected && !kinds.has(selected))
      editor.vocal.add(
        new window.Option(t('Unavailable saved sound') + ' · ' + selected, selected),
      );
    const groups = window.HlasVocalLibrary?.groups?.() || [];
    const sounds = [...kinds].map(([id, name]) => ({
      id,
      name,
      builtin: groups.find((group) => group.id === id)?.builtin,
    }));
    for (const sound of sortLibraryItems(sounds, language))
      editor.vocal.add(new window.Option(sound.name, sound.id));
    editor.vocal.value = selected;
  }
  for (const name of ['hlas:vocal-reactions', 'hlas:vocal-library', 'hlas:ui-language'])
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
    editor.motion.replaceChildren();
    const choices = [
      ...catalog,
      ...missing.map((id) => ({ id, name: t('Unavailable animation') + ' · ' + id })),
    ];
    for (const item of sortLibraryItems(choices, el('uiLanguage')?.value || 'en')) {
      const row = document.createElement('label'),
        input = document.createElement('input');
      row.className = 'checkbox';
      input.type = 'checkbox';
      input.value = item.id;
      input.checked = ids.includes(item.id);
      input.dataset.animation = item.id;
      const name = document.createElement('span');
      name.dataset.i18nIgnore = '';
      name.textContent = (input.checked ? `${ids.indexOf(item.id) + 1}. ` : '') + item.name;
      row.append(input, name);
      editor.motion.append(row);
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
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'text-button';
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
          row.append(button);
        }
    }
    const meta = editor.motion.closest('details')?.querySelector('summary small');
    if (meta)
      meta.textContent =
        t(editor.item.event === 'custom' ? 'Custom event' : 'System event') +
        ' · ' +
        t(editor.item.enabled ? 'Enabled' : 'Disabled') +
        ' · ' +
        editor.item.animations
          .map((id) => animations().find((item) => item.id === id)?.name || id)
          .join(', ');
    if (!catalog.length && !missing.length) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = t('No animations are available yet.');
      editor.motion.append(hint);
    }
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
  function render(openId = null, replaceId = null) {
    const existing = new Map(
        [...el('reactionItems').children].map((row) => [row.dataset.eventId, row]),
      ),
      previous = new Map(editors),
      nodes = [];
    editors.clear();
    const missing = Object.keys(SYSTEM_EVENTS)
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
    for (const item of sortLibraryItems(
      [...(newEntry ? [newEntry] : []), ...library, ...missing],
      el('uiLanguage')?.value || 'en',
      label,
      (item) => item.event !== 'custom',
    )) {
      if (existing.has(item.id) && item.id !== replaceId) {
        const row = existing.get(item.id),
          editor = previous.get(item.id);
        editor.item = item;
        row.querySelector('summary span').textContent = label(item);
        editors.set(item.id, editor);
        if (item.id === openId) row.querySelector('details').open = true;
        nodes.push(row);
        continue;
      }
      const row = document.createElement('div');
      row.className = 'vrma-item event-item';
      row.dataset.eventId = item.id;
      const detail = document.createElement('details');
      detail.className = 'event-rules';
      detail.name = 'event-definitions';
      detail.open = item.id === openId;
      const summary = document.createElement('summary'),
        title = document.createElement('span'),
        hint = document.createElement('small');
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
      summary.append(title, hint);
      detail.append(summary);
      const heading = document.createElement('div');
      heading.className = 'vrma-item-heading';
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'vrma-icon';
      preview.textContent = '▶';
      preview.title = t('Try reaction');
      preview.setAttribute('aria-label', t('Try reaction') + ' · ' + label(item));
      heading.append(preview);
      const field = (text, node) => {
        const label = document.createElement('label');
        label.textContent = t(text);
        label.append(node);
        detail.append(label);
        return node;
      };
      const select = (text, choices, value) => {
        const node = document.createElement('select');
        for (const [id, label] of choices) node.add(new window.Option(t(label), id));
        node.value = value;
        return field(text, node);
      };
      const enabled = field('Enable reaction', document.createElement('input'));
      enabled.type = 'checkbox';
      enabled.checked = item.enabled;
      enabled.parentElement.className = 'checkbox';
      enabled.parentElement.prepend(enabled);
      const system = select(
        'System function',
        [
          ...Object.entries(SYSTEM_EVENTS).sort((a, b) =>
            t(a[1]).localeCompare(t(b[1]), el('uiLanguage')?.value || 'en'),
          ),
          ['custom', 'Custom event'],
        ],
        item.event,
      );
      system.dataset.field = 'event';
      for (const option of system.options)
        if (
          option.value !== item.event &&
          library.some((other) => other.event === option.value && option.value !== 'custom')
        )
          option.disabled = true;
      const name = field('Event name', document.createElement('input'));
      name.value = item.event === 'custom' ? item.name : label(item);
      name.maxLength = 160;
      name.parentElement.hidden = item.event !== 'custom';
      name.dataset.field = 'name';
      const modelCallable = field(
        'Allow model to trigger this event',
        document.createElement('input'),
      );
      modelCallable.type = 'checkbox';
      modelCallable.checked = item.modelCallable ?? item.event === 'custom';
      modelCallable.dataset.field = 'modelCallable';
      modelCallable.parentElement.className = 'checkbox';
      modelCallable.parentElement.prepend(modelCallable);
      const modelDescription = field(
        'Event meaning for the model',
        document.createElement('input'),
      );
      modelDescription.value = item.modelDescription ?? '';
      modelDescription.maxLength = 1000;
      modelDescription.dataset.field = 'modelDescription';
      system.onchange = () => {
        name.parentElement.hidden = system.value !== 'custom';
        name.value =
          system.value === 'custom' ? item.name || t('New event') : t(SYSTEM_EVENTS[system.value]);
        reminderHint.hidden = system.value !== 'reminder-fired';
        const template = window.HlasSettings.defaults?.eventReactions?.find(
          (item) => item.event === system.value,
        );
        modelCallable.checked = template?.modelCallable ?? system.value === 'custom';
        modelDescription.value = template?.modelDescription ?? '';
      };
      const motion = document.createElement('fieldset');
      motion.className = 'event-animations';
      detail.append(motion);
      const legend = document.createElement('p');
      legend.className = 'hint';
      legend.textContent = t(
        'Choose animations for this event. Ordered playback follows the selection numbers; use the arrows to change it.',
      );
      detail.insertBefore(legend, motion);
      const selection = select(
        'Animation selection',
        [
          ['random', 'Choose one at random'],
          ['sequence', 'Play all in order'],
        ],
        item.selection,
      );
      selection.dataset.field = 'selection';
      const phrases = {},
        texts = {};
      for (const [code, label] of [
        ['cs', 'Czech'],
        ['en', 'English'],
      ]) {
        phrases[code] = field(
          `Trigger phrases (${label}) · one per line`,
          document.createElement('textarea'),
        );
        phrases[code].value = item.phrases[code].join('\n');
        phrases[code].rows = 2;
        phrases[code].maxLength = 20019;
        phrases[code].dataset.field = 'phrases-' + code;
        phrases[code].dataset.i18nIgnore = '';
        phrases[code].parentElement.hidden = code !== language();
        window.HlasMessageFormat?.bindEditor(phrases[code]);
      }
      for (const [code, label] of [
        ['cs', 'Czech'],
        ['en', 'English'],
      ]) {
        texts[code] = field(
          `Responses (${label}) · one variant per line`,
          document.createElement('textarea'),
        );
        texts[code].value = item.text[code].join('\n');
        texts[code].rows = 2;
        texts[code].maxLength = 40039;
        texts[code].dataset.field = 'text-' + code;
        texts[code].dataset.i18nIgnore = '';
        texts[code].parentElement.hidden = code !== language();
        window.HlasMessageFormat?.bindEditor(texts[code]);
      }
      const reminderHint = document.createElement('p');
      reminderHint.className = 'hint';
      reminderHint.textContent = t(
        'For a due reminder, insert {reminder} where its text should appear.',
      );
      detail.append(reminderHint);
      reminderHint.hidden = item.event !== 'reminder-fired';
      const vocal = field('Saved vocal reaction', document.createElement('select'));
      vocal.dataset.field = 'vocalReaction';
      vocal.dataset.i18nIgnore = '';
      const vocalHint = document.createElement('p');
      vocalHint.className = 'hint';
      vocalHint.textContent = t(
        'The saved sound plays before response text. Uses the current voice; unavailable sounds are skipped.',
      );
      detail.append(vocalHint);
      const timing = select(
        'Timing',
        [
          ['together', 'Audio and movement together'],
          ['before', 'Audio before movement'],
        ],
        item.timing,
      );
      timing.dataset.field = 'timing';
      const cooldown = field('Minimum repeat interval (seconds)', document.createElement('input'));
      cooldown.type = 'number';
      cooldown.min = 0;
      cooldown.max = 3600;
      cooldown.step = 1;
      cooldown.value = item.cooldown;
      cooldown.dataset.field = 'cooldown';
      const playbackRow = document.createElement('div');
      playbackRow.className = 'appearance-grid animation-timing';
      detail.insertBefore(playbackRow, selection.parentElement);
      playbackRow.append(selection.parentElement, timing.parentElement, cooldown.parentElement);
      const parts = document.createElement('fieldset');
      parts.className = 'event-animations';
      parts.dataset.field = 'clickParts';
      const partsLegend = document.createElement('legend');
      partsLegend.textContent = t('Double-click areas');
      parts.append(partsLegend);
      detail.append(parts);
      for (const [id, label] of [
        ['any', 'Anywhere on avatar'],
        ['outside', 'Outside avatar'],
        ['head', 'Head'],
        ['hair', 'Hair'],
        ['face', 'Face'],
        ['torso', 'Torso'],
        ['chest', 'Chest'],
        ['abdomen', 'Abdomen'],
        ['back', 'Back'],
        ['buttocks', 'Buttocks'],
        ['tail', 'Tail'],
        ['leftArm', 'Left arm'],
        ['rightArm', 'Right arm'],
        ['leftLeg', 'Left leg'],
        ['rightLeg', 'Right leg'],
      ]) {
        const row = document.createElement('label'),
          input = document.createElement('input'),
          name = document.createElement('span');
        row.className = 'checkbox';
        input.type = 'checkbox';
        input.value = id;
        input.checked = item.clickParts.includes(id);
        name.textContent = t(label);
        row.append(input, name);
        parts.append(row);
      }
      const choicesRow = document.createElement('div');
      choicesRow.className = 'appearance-grid';
      detail.insertBefore(choicesRow, legend);
      const motionColumn = document.createElement('div'),
        partsColumn = document.createElement('div');
      choicesRow.append(motionColumn, partsColumn);
      motionColumn.append(legend, motion);
      partsColumn.append(parts);
      const memoryHint = document.createElement('p');
      memoryHint.className = 'hint';
      memoryHint.textContent = t(
        'Memory commands require a fact to save or forget. Speech and animation start only after a successful change.',
      );
      detail.append(memoryHint);
      const updateMemoryFields = () => {
        const memory = ['memory-save', 'memory-forget'].includes(system.value);
        partsColumn.hidden = memory;
        memoryHint.hidden = !memory;
      };
      system.addEventListener('change', updateMemoryFields);
      updateMemoryFields();
      const editor = { item, motion, vocal, animationOrder: [...item.animations] };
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
          modelCallable: modelCallable.checked,
          modelDescription: modelDescription.value.trim(),
          animations: selectedAnimations(editor),
          selection: selection.value,
          phrases: { cs: variants(phrases.cs, 20, 1000), en: variants(phrases.en, 20, 1000) },
          text: { cs: variants(texts.cs, 40, 1000), en: variants(texts.en, 40, 1000) },
          vocalReaction: vocal.value,
          timing: timing.value,
          cooldown: Number(cooldown.value),
          clickParts: ['memory-save', 'memory-forget'].includes(system.value)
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
      if (item.event === 'custom') {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'vrma-icon';
        remove.title = t('Delete reaction');
        remove.setAttribute('aria-label', t('Delete reaction') + ' · ' + label(item));
        remove.dataset.removeReaction = item.id;
        remove.innerHTML =
          '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
        remove.onclick = async () => {
          if (!(await confirmDeletion(document, 'Delete reaction?', name.value))) return;
          window.clearTimeout(editor.timer);
          if (newEntry?.id === item.id) {
            newEntry = null;
            render();
            return;
          }
          await save(() => library.filter((other) => other.id !== item.id));
        };
        heading.append(remove);
      }
      row.append(detail, heading);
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
