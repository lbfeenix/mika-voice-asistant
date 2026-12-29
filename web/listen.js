(() => {
  'use strict';
  const el = (id) => document.getElementById(id);
  const t = (text) => window.HlasI18n?.t(text) || text;
  const tuning = () => window.HlasSettings?.speechRecognition || {};
  const recognitionLanguage = () =>
    !el('recognitionLanguage')?.value || el('recognitionLanguage').value === 'communication'
      ? el('communicationLanguage')?.value || 'cs'
      : el('recognitionLanguage').value;
  const renderOutput = (id, render) =>
    window.HlasSettings?.renderOutput ? window.HlasSettings.renderOutput(id, render) : render();
  let enabled = false,
    starting = false,
    stream = null,
    context = null,
    node = null,
    detector = null,
    source = null,
    sink = null;
  let lastAudioFrameAt = 0,
    audioGraphRetried = false,
    resumingContext = null;
  let resourceWanted = false;
  let resourceTransition = Promise.resolve();
  let router = null,
    localPending = false,
    chatBusy = false,
    speechBusy = false,
    lastGate = null,
    lastStartSilence = null,
    waitingForSilence = false,
    capturing = false;
  let controller = null,
    run = 0,
    sequence = 0,
    clock = null,
    cooldownUntil = 0;
  let queuedSegment = null,
    speechWorkRevision,
    finalization = null;
  let referenceAudio = null,
    lastReferenceStatus = '',
    referenceStorageError = false,
    referenceWrite = Promise.resolve();
  const onlineRecognition = () => el('model').value === 'elevenlabs';
  function updateReferenceStatus() {
    if (referenceAudio && referenceAudio.language !== recognitionLanguage()) referenceAudio = null;
    const output = el('recognitionReferenceStatus');
    if (!output) return;
    const text = !tuning().referenceAudio
      ? 'Reference audio is off.'
      : referenceStorageError
        ? referenceAudio
          ? 'Reference audio is ready but could not be saved.'
          : 'Saved reference audio could not be loaded. Say a longer addressed sentence.'
        : referenceAudio
          ? `Reference audio ready: ${referenceAudio.words} words.`
          : 'Reference audio is waiting for a longer addressed sentence.';
    if (text !== lastReferenceStatus) {
      lastReferenceStatus = text;
      output.textContent = text;
    }
  }
  function saveReference(reference, blob, generation) {
    referenceWrite = referenceWrite.then(async () => {
      try {
        const response = await fetch('/api/recognition/reference', {
          method: 'POST',
          headers: {
            'Content-Type': 'audio/wav',
            'X-Local-Token': window.HlasSettings?.csrf || '',
            'X-STT-Reference-Sample': encodeURIComponent(
              JSON.stringify({
                id: reference.id,
                text: reference.text,
                microphone: reference.microphone,
                language: reference.language,
              }),
            ),
          },
          body: blob,
        });
        if (!response.ok) throw new Error('Could not save the recognition reference.');
        if (generation === run && referenceAudio === reference) referenceStorageError = false;
      } catch (error) {
        if (generation === run && referenceAudio === reference) referenceStorageError = true;
        console.warn(error);
      }
      updateReferenceStatus();
    });
    return referenceWrite;
  }
  async function restoreReference(audioContext, microphone, language, generation) {
    if (onlineRecognition() || !tuning().referenceAudio) return;
    await referenceWrite;
    if (generation !== run) return;
    const previous = referenceAudio;
    try {
      const response = await fetch(
        '/api/recognition/reference?' + new URLSearchParams({ microphone, language }),
        {
          headers: { 'X-Local-Token': window.HlasSettings?.csrf || '' },
        },
      );
      if (!response.ok) throw new Error('Could not load the saved recognition reference.');
      const { reference } = await response.json();
      let restored = null;
      if (reference) {
        const data = Uint8Array.from(atob(reference.audio), (char) => char.charCodeAt(0));
        const decoded = await audioContext.decodeAudioData(data.buffer);
        if (
          decoded.numberOfChannels !== 1 ||
          Math.abs(decoded.duration - reference.duration) > 0.01
        )
          throw new Error('Saved reference audio does not match its metadata.');
        restored = {
          id: reference.id,
          text: reference.text,
          words: reference.words,
          blocks: [decoded.getChannelData(0).slice()],
          duration: reference.duration,
          rate: decoded.sampleRate,
          microphone,
          language,
        };
      }
      if (generation === run && referenceAudio === previous && language === recognitionLanguage()) {
        referenceAudio = restored;
        referenceStorageError = false;
      }
    } catch (error) {
      if (generation === run && referenceAudio === previous && language === recognitionLanguage())
        referenceStorageError = true;
      console.warn(error);
    }
    updateReferenceStatus();
  }
  let recordingWarning = false,
    recordingLimit = false,
    recordingSequence = 0;
  let recordingSeconds = 0,
    lastIndicator = '';
  const settings = [
    'assistantAddress',
    'wakePhrase',
    'stopPhrase',
    'listenTimeout',
    'listenSilence',
    'listenStartSilence',
    'listenThreshold',
  ];
  const duplex = () => el('listenWhileSpeaking').checked;
  const interruptEnabled = () => duplex() && el('interruptOnQuestion').checked;
  let remarkBusy = false,
    remarkCooldownUntil = 0;
  const capturePlaybackAllowed = () =>
    enabled &&
    !starting &&
    !!stream &&
    el('recordingPlaybackMode')?.value === 'headphones' &&
    !window.HlasResources?.active;
  const outputBlocked = () =>
    (window.HlasWorkPopup?.active === 'dictation' && speechBusy) ||
    remarkBusy ||
    Date.now() < remarkCooldownUntil ||
    (!duplex() &&
      ((chatBusy && !window.HlasWorkPopup?.active) || speechBusy || Date.now() < cooldownUntil));
  let activityBusy = false,
    lastCommandStatus = '';
  function updateIndicator(alert) {
    const conversationActive = router && router.deadline > (router.pausedAt ?? Date.now());
    const state = starting
      ? 'connecting'
      : !enabled
        ? 'off'
        : outputBlocked()
          ? 'paused'
          : capturing
            ? 'recording'
            : localPending
              ? 'transcribing'
              : conversationActive
                ? 'listening'
                : 'standby';
    const detail = { state, seconds: Math.min(55, Math.floor(recordingSeconds)), limit: 55 };
    if (state === 'standby' && waitingForSilence) detail.waitingForSilence = true;
    if (alert) detail.alert = alert;
    const key = JSON.stringify(detail);
    if (key !== lastIndicator) {
      lastIndicator = key;
      window.dispatchEvent(new CustomEvent('hlas:microphone-state', { detail }));
    }
    window.dispatchEvent(
      new CustomEvent('hlas:recording-state', {
        detail: {
          id: `${run}:${recordingSequence}`,
          active: enabled && capturing && !recordingLimit && !outputBlocked(),
          seconds: recordingSeconds,
          warning: recordingWarning,
          limited: recordingLimit,
        },
      }),
    );
  }
  function updateActivity() {
    const busy = capturing || localPending;
    if (busy !== activityBusy) {
      activityBusy = busy;
      window.dispatchEvent(new CustomEvent('hlas:listener-activity', { detail: { busy } }));
    }
    updateIndicator();
  }
  function status(text, error = false) {
    el('listenStatus').textContent = text;
    el('listenStatus').className = error ? 'error' : '';
    updateActivity();
  }
  function waitingText() {
    const waiting =
      router.deadline > Date.now()
        ? 'Conversation active — speak without an address.'
        : `Waiting for a question beginning with “${router.address}”.`;
    return waiting + (lastCommandStatus ? ' ' + lastCommandStatus : '');
  }
  function reminderPrefix(text) {
    const words = (value) =>
      String(value)
        .toLocaleLowerCase('cs')
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .match(/[\p{L}\p{N}]+/gu) || [];
    const addressed = VoiceRouting.afterPrefix(text, router?.address || '');
    const spoken = words(addressed === null ? text : addressed),
      language = el('communicationLanguage').value;
    return ['reminder-created', 'reminder-cancelled'].some((kind) => {
      const definition = window.HlasReactions?.definition(kind);
      return (definition?.phrases?.[language] || []).some((phrase) => {
        const prefix = words(window.HlasMessageFormat?.format(phrase) ?? phrase);
        return (
          prefix.length > 0 &&
          prefix.length <= spoken.length &&
          prefix.every((word, index) => word === spoken[index])
        );
      });
    });
  }
  function gate() {
    if (!enabled || !node || !router) return;
    const blocked = outputBlocked();
    if (localPending || chatBusy || speechBusy || Date.now() < cooldownUntil || capturing)
      router.pause(Date.now());
    else router.resume(Date.now());
    const conversationActive = router.deadline > (router.pausedAt ?? Date.now());
    const startSilence =
      conversationActive || window.HlasWorkPopup?.active
        ? 0
        : Number(el('listenStartSilence').value);
    if (startSilence !== lastStartSilence) {
      node.port.postMessage({ type: 'start-silence', value: startSilence });
      lastStartSilence = startSilence;
      if (!startSilence) waitingForSilence = false;
    }
    const value = !blocked;
    if (value !== lastGate) {
      node.port.postMessage({ type: 'enable', value });
      lastGate = value;
      waitingForSilence = value && startSilence > 0;
      if (value) idleStatus();
      else {
        capturing = false;
        recordingSeconds = 0;
        queuedSegment = null;
        finalization?.resolve(false);
        finalization = null;
      }
    }
    if (remarkBusy) status('Microphone input is paused during a remark.');
    else if (Date.now() < remarkCooldownUntil) status('Waiting for the remark audio to finish…');
    else if ((chatBusy || speechBusy) && !localPending && !capturing)
      status(
        lastCommandStatus ||
          (duplex()
            ? interruptEnabled()
              ? 'Listening during the reply; an accepted question interrupts the response.'
              : 'Listening during the reply; subsequent answers will be prepared and played in order.'
            : 'The assistant is responding; microphone input is paused.'),
      );
    else if (!localPending && !duplex() && Date.now() < cooldownUntil)
      status("Waiting for the assistant's speech to finish…");
    updateIndicator();
  }
  function idleStatus() {
    if (enabled && !localPending && !outputBlocked()) status(waitingText());
  }
  async function stop(error = null) {
    run++;
    detector?.terminate();
    detector = null;
    el('listenVadWarning').hidden = true;
    enabled = false;
    starting = false;
    controller?.abort();
    controller = null;
    localPending = false;
    capturing = false;
    queuedSegment = null;
    finalization?.resolve(false);
    finalization = null;
    recordingSeconds = 0;
    referenceAudio = null;
    updateReferenceStatus();
    clearInterval(clock);
    clock = null;
    window.HlasJarvis?.detachMicrophone(stream);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    if (context && context.state !== 'closed') await context.close();
    context = node = source = sink = null;
    resumingContext = null;
    lastGate = null;
    lastStartSilence = null;
    router?.reset();
    el('continuousListen').checked = false;
    settings.forEach((id) => (el(id).disabled = false));
    renderOutput('listenLevel', () => {
      el('listenLevel').textContent = 'Voice-mode microphone is off.';
    });
    window.dispatchEvent(new CustomEvent('hlas:listener-stop'));
    status(error || 'Listening is off.', !!error);
    if (error) updateIndicator('error');
  }
  async function encode(blocks, rate) {
    const length = blocks.reduce((sum, b) => sum + b.length, 0),
      merged = new Float32Array(length);
    let offset = 0;
    blocks.forEach((b) => {
      merged.set(b, offset);
      offset += b.length;
    });
    const offline = new OfflineAudioContext(1, Math.ceil((length / rate) * 16000), 16000);
    const buffer = offline.createBuffer(1, length, rate);
    buffer.copyToChannel(merged, 0);
    const source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    const result = await offline.startRendering();
    return { blob: makeWav(result.getChannelData(0)), duration: length / rate };
  }
  async function segment(data) {
    const workRevision = data.workRevision ?? window.HlasWorkPopup?.revision ?? 0;
    if (!enabled || outputBlocked() || lastGate !== true) return;
    if (localPending) {
      queuedSegment = data;
      return;
    }
    const generation = run,
      rate = context.sampleRate;
    const diagnosticInput = {
      microphone: stream.getAudioTracks()[0].label,
      capture: {
        threshold: Number(el('listenThreshold').value),
        silence_ms: Number(el('listenSilence').value),
        voiced_ms: data.voicedMs,
        sample_rate: rate,
        limit: !!data.limit,
      },
      auto_send: el('autoSendSTT').checked,
    };
    let diagnosticId = null,
      outcome = 'stopped',
      routingReason,
      routedText = '';
    capturing = false;
    localPending = true;
    gate();
    const online = onlineRecognition();
    status(online ? 'Transcribing recording with ElevenLabs…' : 'Recognizing speech locally…');
    controller = new AbortController();
    const signal = controller.signal;
    try {
      if (data.voicedMs < (tuning().minVoicedMs ?? 250)) {
        if ((await finalize(data.id)) && enabled && generation === run) status(waitingText());
        return;
      }
      const { blob, duration } = await encode(data.blocks, rate);
      if (!enabled || generation !== run) return;
      updateReferenceStatus();
      let requestBlob = blob,
        reference = null;
      if (
        !online &&
        tuning().referenceAudio &&
        referenceAudio &&
        referenceAudio.rate === rate &&
        duration <= tuning().referenceTargetMaxSeconds &&
        !data.limit
      ) {
        reference = {
          id: referenceAudio.id,
          text: referenceAudio.text,
          target_seconds: duration,
          reference_seconds: referenceAudio.duration,
          gap_seconds: tuning().referenceGapMs / 1000,
        };
        const gap = new Float32Array(Math.round(rate * reference.gap_seconds));
        const combined = await encode([...data.blocks, gap, ...referenceAudio.blocks], rate);
        requestBlob = combined.blob;
      }
      // Input levels and pauses determine segmentation for either provider.
      const query = new URLSearchParams({
        model: el('model').value,
        device: el('device').value,
        vad: String(tuning().automaticVad ?? true),
        automatic: 'true',
        quality: el('sttStrictness').value || 'strict',
        language: recognitionLanguage(),
      });
      const vocabulary = new CustomEvent('hlas:animation-vocabulary', { detail: { phrases: [] } });
      window.dispatchEvent(vocabulary);
      for (const kind of ['reminder-created', 'reminder-cancelled'])
        for (const phrase of window.HlasReactions?.definition(kind)?.phrases?.[
          el('communicationLanguage').value
        ] || [])
          vocabulary.detail.phrases.push(window.HlasMessageFormat?.format(phrase) ?? phrase);
      const phrases = [];
      let hintLength = 0;
      for (const phrase of [
        router.address,
        ...router.wakePhrases,
        ...router.stopPhrases,
        ...vocabulary.detail.phrases,
      ]) {
        if (typeof phrase !== 'string') continue;
        const text = phrase.trim();
        if (!text || text.length > 200 || phrases.includes(text)) continue;
        if (phrases.length >= 40 || hintLength + text.length + 2 > 1000) break;
        phrases.push(text);
        hintLength += text.length + 2;
      }
      const response = await fetch('/api/transcribe?' + query, {
        method: 'POST',
        headers: {
          'Content-Type': 'audio/wav',
          ...(online
            ? { 'X-Local-Token': window.HlasSettings?.csrf || '' }
            : { 'X-STT-Hints': encodeURIComponent(JSON.stringify(phrases)) }),
          ...(reference
            ? { 'X-STT-Reference': encodeURIComponent(JSON.stringify(reference)) }
            : {}),
        },
        body: requestBlob,
        signal,
      });
      const accepted = await response.json();
      if (!response.ok) throw new Error(accepted.error);
      diagnosticId = accepted.diagnostic_id;
      let result;
      while (enabled && generation === run) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        const reply = await fetch('/api/status', { signal });
        if (!reply.ok) throw new Error('The server is not responding.');
        const state = await reply.json();
        if (state.job_id !== accepted.job_id)
          throw new Error('Another tab took over transcription. Use one tab for voice mode.');
        if (state.phase === 'error') throw new Error(state.message);
        if (state.phase === 'done') {
          window.HlasVoiceReadiness?.set('recognition', 'ready');
          result = state.result;
          break;
        }
      }
      diagnosticId ||= result?.question_archive_id;
      if (!enabled || generation !== run || !result) return;
      // The audio thread decides whether speech resumed, including messages
      // still in flight when the HTTP result arrived. Never route stale text.
      if (!(await finalize(data.id))) {
        outcome = 'stale';
        return;
      }
      if (!enabled || generation !== run) return;
      if (outputBlocked()) {
        outcome = 'blocked';
        return;
      }
      const id = `listener-${generation}-${++sequence}`;
      window.dispatchEvent(
        new CustomEvent('hlas:listener-result', {
          detail: { result, blob, duration, id, device: stream.getAudioTracks()[0].label },
        }),
      );
      if (result.rejected) {
        outcome = 'rejected';
        status('Uncertain transcript or non-speech audio — not sent. ' + waitingText());
        return;
      }
      if (!result.text.trim()) {
        outcome = 'empty';
        status(waitingText());
        return;
      }
      if (window.HlasWorkPopup?.routeTranscript(result.text, workRevision)) {
        outcome = 'tool';
        status(waitingText());
        return;
      }
      router.resume(Date.now());
      const stopCommand = new CustomEvent('hlas:actions-command', {
        cancelable: true,
        detail: { text: result.text },
      });
      window.dispatchEvent(stopCommand);
      if (stopCommand.defaultPrevented) {
        outcome = 'actions';
        status(stopCommand.detail.status);
        return;
      }
      const routed = router.route(result.text, Date.now());
      const matchedWake = router.afterWake(result.text) !== null;
      const matchedAddress = VoiceRouting.afterPrefix(result.text, router.address) !== null;
      if (routed.kind === 'question' && !data.limit) {
        const developmentStatus = window.HlasDevelopmentTasks?.voice(
          routed.text,
          matchedAddress || matchedWake,
          VoiceRouting.afterPrefix,
        );
        if (developmentStatus) {
          outcome = 'development';
          routedText = routed.text;
          lastCommandStatus = developmentStatus;
          status(developmentStatus);
          return;
        }
      }
      const wordCount = result.text.match(/[\p{L}\p{N}]+/gu)?.length || 0;
      if (
        !online &&
        tuning().referenceAudio &&
        !result.quality_warning &&
        routed.kind === 'question' &&
        !data.limit &&
        wordCount >= tuning().referenceMinWords &&
        duration <= tuning().referenceMaxSeconds &&
        result.text.length <= 3000
      ) {
        const newReference = {
          id: result.diagnostic_id || id,
          text: result.text,
          words: wordCount,
          blocks: data.blocks,
          duration,
          rate,
          microphone: diagnosticInput.microphone,
          language: query.get('language'),
        };
        referenceAudio = newReference;
        updateReferenceStatus();
        await saveReference(newReference, blob, generation);
        if (!enabled || generation !== run || outputBlocked()) return;
      }
      outcome = routed.kind;
      routedText = routed.text || '';
      const directReminder = routed.kind === 'question' && reminderPrefix(routed.text);
      const dailyBriefing =
        routed.kind === 'question' && window.HlasDailyBriefing?.matches(routed.text);
      if (routed.kind === 'question' && !data.limit) {
        const camera = new CustomEvent('hlas:camera-command', {
          cancelable: true,
          detail: { text: routed.text },
        });
        window.dispatchEvent(camera);
        if (camera.defaultPrevented) {
          outcome = 'camera';
          if (router.deadline > Date.now()) router.deadline = Date.now() + router.timeoutMs;
          lastCommandStatus = camera.detail.status;
          status(lastCommandStatus);
          return;
        }
        const music = new CustomEvent('hlas:music-command', {
          cancelable: true,
          detail: { text: routed.text },
        });
        window.dispatchEvent(music);
        if (music.defaultPrevented) {
          outcome = 'music';
          if (router.deadline > Date.now()) router.deadline = Date.now() + router.timeoutMs;
          lastCommandStatus = music.detail.status;
          status(lastCommandStatus);
          return;
        }
        if (!dailyBriefing) {
          const command = new CustomEvent('hlas:animation-command', {
            cancelable: true,
            detail: {
              text: routed.text,
              allowSimilar: matchedAddress || matchedWake,
            },
          });
          const reactions = window.HlasReactions;
          const variant = directReminder ? null : reactions?.matchSpokenVariant?.(routed.text);
          if (variant) reactions.request(variant.event, { definition: variant });
          else window.dispatchEvent(command);
          if (command.defaultPrevented || variant) {
            outcome = 'animation';
            if (router.deadline > Date.now()) router.deadline = Date.now() + router.timeoutMs;
            lastCommandStatus = variant
              ? `Event: ${reactions.label(variant)}.`
              : command.detail.status || 'Voice command submitted to animation.';
            status(lastCommandStatus);
            return;
          }
        }
      }
      lastCommandStatus = '';
      if (interruptEnabled() && ['wake', 'question', 'stop'].includes(routed.kind)) {
        window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
        window.dispatchEvent(new CustomEvent('hlas:interrupt', { detail: { source: 'listener' } }));
      }
      if (['wake', 'question'].includes(routed.kind) && matchedWake) {
        window.dispatchEvent(
          new CustomEvent('hlas:avatar-cue', {
            detail: { kind: 'wake', silent: routed.kind !== 'wake' },
          }),
        );
      }
      if (routed.kind === 'stop') {
        window.dispatchEvent(new CustomEvent('hlas:voice-queue-clear'));
        window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
        window.dispatchEvent(new CustomEvent('hlas:avatar-cue', { detail: { kind: 'stop' } }));
        status(`Conversation ended. Waiting for a question beginning with “${router.address}”.`);
      } else if (routed.kind === 'wake') status('I hear you. You can speak without an address.');
      else if (routed.kind === 'question') {
        if (data.limit) {
          outcome = 'limit';
          router.reset();
          status(
            'The 55-second limit was reached. The question was not submitted automatically; try a shorter question.',
            true,
          );
          return;
        }
        window.dispatchEvent(
          new CustomEvent('hlas:avatar-cue', { detail: { kind: 'question-input-completed' } }),
        );
        routingReason = matchedWake
          ? 'wake_phrase'
          : matchedAddress
            ? 'address'
            : 'open_conversation';
        window.dispatchEvent(
          new CustomEvent('hlas:transcript', {
            detail: {
              text: routed.text,
              id,
              source: 'listener',
              interrupt: interruptEnabled(),
              forceSend: directReminder || dailyBriefing,
            },
          }),
        );
        status(
          dailyBriefing
            ? t('Daily briefing request sent for processing.')
            : directReminder
              ? t('Reminder command sent for processing.')
              : el('autoSendSTT').checked
                ? 'Voice question queued for sending.'
                : 'The question is ready in the chat. Automatic sending is off.',
        );
      } else
        status(
          `Unaddressed speech was not sent. Waiting for a question beginning with “${router.address}”.`,
        );
    } catch (error) {
      outcome = error.name === 'AbortError' ? 'stopped' : 'error';
      if (generation === run && error.name !== 'AbortError') await stop(error.message);
    } finally {
      if (diagnosticId) {
        fetch('/api/recognition/diagnostics', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Local-Token': window.HlasSettings?.csrf || '',
          },
          body: JSON.stringify({
            id: diagnosticId,
            outcome,
            reason: outcome === 'question' ? routingReason : undefined,
            routed_text: routedText,
            status: el('listenStatus').textContent,
            ...diagnosticInput,
          }),
        })
          .then((response) => {
            if (!response.ok) throw new Error('Could not save recognition routing diagnostics.');
          })
          .catch((error) => console.warn(error));
      }
      if (generation === run) {
        localPending = false;
        controller = null;
        gate();
        const next = queuedSegment;
        queuedSegment = null;
        if (next) segment(next);
        updateActivity();
      }
    }
  }
  function finalize(id) {
    return new Promise((resolve) => {
      finalization = { id, resolve };
      node.port.postMessage({ type: 'finalize', id });
    });
  }
  function detectorFailure(activeNode, reason) {
    if (node !== activeNode || !detector) return;
    console.warn('Speech detection fell back to sound levels.', reason);
    detector.terminate();
    detector = null;
    el('listenVadWarning').hidden = false;
    activeNode.port.postMessage({ type: 'vad-unavailable' });
  }
  function connectDetector(activeNode) {
    detector?.terminate();
    detector = null;
    el('listenVadWarning').hidden = true;
    if (tuning().automaticVad === false) return;

    try {
      const channel = new MessageChannel();
      const worker = new Worker('/speech-detector.js', { type: 'module' });
      detector = worker;
      worker.onerror = (error) => detectorFailure(activeNode, error.message);
      worker.onmessage = ({ data }) => detectorFailure(activeNode, data);
      worker.postMessage(channel.port1, [channel.port1]);
      activeNode.port.postMessage(
        { type: 'vad', port: channel.port2, threshold: tuning().vadThreshold ?? 0.5 },
        [channel.port2],
      );
    } catch (error) {
      console.warn('Speech detection could not start.', error);
      detector?.terminate();
      detector = null;
      el('listenVadWarning').hidden = false;
    }
  }
  function connectSegmenter(generation) {
    const activeNode = new AudioWorkletNode(context, 'voice-segmenter');
    node = activeNode;
    source.connect(node);
    node.connect(sink);
    lastAudioFrameAt = Date.now();
    node.addEventListener?.('processorerror', () => {
      if (node === activeNode && generation === run) lastAudioFrameAt = Date.now() - 5000;
    });
    node.port.onmessage = ({ data }) => {
      if (generation !== run || node !== activeNode) return;
      if (data.type === 'vad-timeout') {
        detectorFailure(activeNode, 'Speech detection exceeded the audio buffer.');
      } else if (data.type === 'level') {
        waitingForSilence = lastStartSilence > 0 && !!data.waitingForSilence;
        lastAudioFrameAt = Date.now();
        audioGraphRetried = false;
        renderOutput('listenLevel', () => {
          el('listenLevel').textContent = `Microphone: ${Math.round(data.db)} dBFS`;
        });
        recordingSeconds = data.recordingSeconds || 0;
        if (
          (capturing || localPending) &&
          recordingSeconds >= 45 &&
          !recordingWarning &&
          !recordingLimit
        ) {
          recordingWarning = true;
          window.dispatchEvent(
            new CustomEvent('hlas:recording-event', {
              detail: {
                event: 'recording-warning',
                recording: true,
                id: `${run}:${recordingSequence}`,
              },
            }),
          );
        }
        updateIndicator();
      } else if (data.type === 'finalized' && finalization?.id === data.id) {
        if (data.valid) recordingSeconds = 0;
        const pending = finalization;
        finalization = null;
        pending.resolve(data.valid);
      } else if (data.type === 'speech-start' && lastGate === true && !outputBlocked()) {
        speechWorkRevision = window.HlasWorkPopup?.revision ?? 0;
        queuedSegment = null;
        if (!data.continuation) {
          recordingSequence++;
          recordingWarning = false;
          recordingLimit = false;
        }
        window.dispatchEvent(
          new CustomEvent('hlas:user-speech-start', {
            detail: { continuation: !!data.continuation },
          }),
        );
        capturing = true;
        router.pause(Date.now());
        status('Speech detected — waiting for a pause…');
      } else if (data.type === 'segment') {
        capturing = false;
        if (data.limit && !recordingLimit) {
          recordingLimit = true;
          window.dispatchEvent(
            new CustomEvent('hlas:recording-event', {
              detail: {
                event: 'recording-limit',
                recording: false,
                id: `${run}:${recordingSequence}`,
              },
            }),
          );
          recordingSeconds = 55;
          updateIndicator('limit');
        }
        segment({ ...data, workRevision: speechWorkRevision });
      }
    };
    node.port.postMessage({
      type: 'configure',
      threshold: Number(el('listenThreshold').value),
      silenceMs: Number(el('listenSilence').value),
      preRollMs: tuning().preRollMs ?? 500,
      startMs: tuning().startMs ?? 160,
      continuationMs: tuning().continuationMs ?? 120,
    });
    connectDetector(activeNode);
    lastGate = null;
    lastStartSilence = null;
  }
  async function resumeAudioContext() {
    if (!enabled || document.hidden || !context || context.state === 'running' || resumingContext)
      return;
    const current = context;
    const generation = run;
    resumingContext = current;
    let timeout;
    try {
      await Promise.race([
        current.resume(),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Microphone audio could not resume.')), 2500);
        }),
      ]);
      if (current.state !== 'running') throw new Error('Microphone audio could not resume.');
      if (context === current) lastAudioFrameAt = Date.now();
    } catch (error) {
      if (enabled && !document.hidden && generation === run && context === current)
        await stop(error.message);
    } finally {
      clearTimeout(timeout);
      if (resumingContext === current) resumingContext = null;
    }
  }
  function monitorMicrophone() {
    if (!enabled || document.hidden || !context || resumingContext) return;
    if (context.state !== 'running') {
      void resumeAudioContext();
      return;
    }
    if (Date.now() - lastAudioFrameAt < 4000) return;
    if (localPending) {
      finalization?.resolve(false);
      finalization = null;
      return;
    }
    if (audioGraphRetried) {
      void stop('Microphone audio stopped unexpectedly. Enable listening again.');
      return;
    }
    audioGraphRetried = true;
    try {
      source.disconnect(node);
      node.disconnect();
      node.port.onmessage = null;
      capturing = false;
      recordingSeconds = 0;
      queuedSegment = null;
      connectSegmenter(run);
      gate();
      idleStatus();
    } catch (error) {
      void stop(error.message);
    }
  }
  function resumeVisibleMicrophone() {
    if (!enabled || document.hidden) return;
    lastAudioFrameAt = Date.now();
    void resumeAudioContext();
  }
  async function start(automatic = false) {
    if (!el('recognitionEnabled').checked) return;
    if (window.HlasResources?.active) {
      resourceWanted = true;
      return;
    }
    if (enabled || starting) return;
    starting = true;
    lastCommandStatus = '';
    const generation = ++run;
    const preparation = window.HlasRecognition?.prepare();
    try {
      await window.HlasSettings?.beforeSend?.();
      if (onlineRecognition()) {
        const phase = await preparation;
        if (phase === 'unavailable')
          throw new Error('Set an ElevenLabs API key in voice settings first.');
        if (phase !== 'ready')
          throw new Error('ElevenLabs speech recognition could not be prepared.');
      }
      if (generation !== run) return;
      router = new VoiceRouting({
        address: el('assistantAddress').value.trim(),
        wake: el('wakePhrase').value.trim(),
        stop: el('stopPhrase').value.trim(),
        timeoutMs: Number(el('listenTimeout').value) * 1000,
      });
      settings.forEach((id) => (el(id).disabled = true));
      window.dispatchEvent(new CustomEvent('hlas:listener-start'));
      window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
      status('Connecting microphone for continuous listening…');
      const id = el('microphone').value;
      const acquired = await (window.HlasHeadset ?? navigator.mediaDevices).getUserMedia({
        audio: {
          deviceId: id ? { exact: id } : undefined,
          channelCount: 1,
          ...(tuning().microphone?.listener || {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: false,
          }),
        },
      });
      if (generation !== run) {
        acquired.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = acquired;
      window.dispatchEvent(new CustomEvent('hlas:microphone-connected'));
      window.dispatchEvent(
        new CustomEvent('hlas:microphone-availability', { detail: { available: true } }),
      );
      stream.getAudioTracks()[0].addEventListener?.('ended', () => {
        if (generation !== run) return;
        window.dispatchEvent(
          new CustomEvent('hlas:microphone-availability', { detail: { available: false } }),
        );
        void stop('The selected microphone is no longer available.');
      });
      context = new AudioContext();
      if (automatic) {
        let timeout;
        try {
          await Promise.race([
            context.resume(),
            new Promise((resolve, reject) => {
              timeout = setTimeout(
                () =>
                  reject(
                    new Error(
                      'Automatic listening could not start. Use the listening button at the top.',
                    ),
                  ),
                2500,
              );
            }),
          ]);
        } finally {
          clearTimeout(timeout);
        }
      } else await context.resume();
      if (generation !== run) return;
      await restoreReference(
        context,
        stream.getAudioTracks()[0].label,
        recognitionLanguage(),
        generation,
      );
      if (generation !== run) return;
      await context.audioWorklet.addModule('/recorder.js');
      if (generation !== run) return;
      source = context.createMediaStreamSource(stream);
      sink = context.createGain();
      sink.gain.value = 0;
      sink.connect(context.destination);
      audioGraphRetried = false;
      connectSegmenter(generation);
      window.HlasJarvis?.attachMicrophone(context, stream);
      enabled = true;
      updateReferenceStatus();
      el('continuousListen').checked = true;
      starting = false;
      gate();
      idleStatus();
      clock = setInterval(() => {
        updateReferenceStatus();
        if (router.expire(Date.now())) idleStatus();
        gate();
        monitorMicrophone();
      }, 250);
    } catch (error) {
      if (generation === run) {
        if (['NotFoundError', 'OverconstrainedError'].includes(error.name))
          window.dispatchEvent(
            new CustomEvent('hlas:microphone-availability', { detail: { available: false } }),
          );
        await stop(
          error.name === 'NotAllowedError'
            ? 'Microphone access was denied. Allow it in your browser and enable listening again.'
            : error.message,
        );
      }
    }
  }
  function stopCommand(event) {
    const address = el('assistantAddress').value.trim();
    const text = VoiceRouting.afterPrefix(event.detail.text || '', address);
    if (!text) return;
    const definition = window.HlasReactions?.match(text, { peek: true });
    if (!['actions-stop', 'speech-stop'].includes(definition?.event)) return;
    event.preventDefault();
    event.detail.status =
      definition.event === 'speech-stop'
        ? 'Speech stopped. The response continues in chat.'
        : 'Actions stopped. Music continues.';
    if (!event.detail.probe) {
      queuedSegment = null;
      window.HlasReactions.request(definition.event, { definition });
    }
  }
  window.addEventListener('hlas:interrupt', (event) => {
    if (event.detail?.stopActions) queuedSegment = null;
  });
  window.addEventListener('hlas:actions-command', stopCommand);
  window.addEventListener('hlas:text-command', (event) => {
    stopCommand(event);
    if (event.defaultPrevented) return;
    const text = event.detail.text?.trim();
    if (!text) return;
    let routing;
    try {
      routing =
        enabled && router
          ? router
          : new VoiceRouting({
              address: el('assistantAddress').value.trim(),
              wake: el('wakePhrase').value.trim(),
              stop: el('stopPhrase').value.trim(),
              timeoutMs: Number(el('listenTimeout').value) * 1000,
            });
    } catch {
      return;
    }
    const wake = routing.afterWake(text),
      ending = routing.afterStop(text);
    if (wake === '' || ending === '') {
      event.preventDefault();
      if (event.detail.probe) return;
      router = routing;
      if (wake === '') {
        router.deadline = Date.now() + router.timeoutMs;
        if (router.pausedAt !== null) router.pausedAt = Date.now();
        window.dispatchEvent(new CustomEvent('hlas:reaction-cancel'));
        window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
        lastCommandStatus = '';
        window.dispatchEvent(new CustomEvent('hlas:avatar-cue', { detail: { kind: 'wake' } }));
        event.detail.status = enabled
          ? 'Conversation started. You can speak without an address.'
          : 'Greeting performed. Voice listening is off.';
      } else {
        router.reset();
        lastCommandStatus = '';
        window.dispatchEvent(new CustomEvent('hlas:voice-queue-clear'));
        window.dispatchEvent(new CustomEvent('hlas:speech-stop'));
        window.dispatchEvent(new CustomEvent('hlas:avatar-cue', { detail: { kind: 'stop' } }));
        event.detail.status = 'Conversation ended.';
      }
      status(event.detail.status);
      gate();
      return;
    }
    const commandText = wake !== null ? wake : VoiceRouting.afterPrefix(text, routing.address);
    if (!commandText) return;
    const camera = new CustomEvent('hlas:camera-command', {
      cancelable: true,
      detail: { text: commandText, probe: !!event.detail.probe },
    });
    window.dispatchEvent(camera);
    if (camera.defaultPrevented) {
      event.preventDefault();
      event.detail.status = camera.detail.status;
      if (!event.detail.probe) {
        lastCommandStatus = camera.detail.status;
        status(lastCommandStatus);
      }
      return;
    }
    const music = new CustomEvent('hlas:music-command', {
      cancelable: true,
      detail: { text: commandText, probe: !!event.detail.probe },
    });
    window.dispatchEvent(music);
    if (music.defaultPrevented) {
      event.preventDefault();
      event.detail.status = music.detail.status;
      if (!event.detail.probe) {
        lastCommandStatus = music.detail.status;
        status(lastCommandStatus);
      }
      return;
    }
    const animation = new CustomEvent('hlas:animation-command', {
      cancelable: true,
      detail: { text: commandText, probe: !!event.detail.probe, allowSimilar: false },
    });
    window.dispatchEvent(animation);
    if (animation.defaultPrevented) {
      event.preventDefault();
      event.detail.status = animation.detail.status || 'Animation command submitted.';
      if (!event.detail.probe) {
        lastCommandStatus = event.detail.status;
        status(lastCommandStatus);
      }
    }
  });
  window.addEventListener('hlas:system-operation', (event) => {
    if (!['wake', 'stop'].includes(event.detail.kind)) return;
    try {
      if (!router)
        router = new VoiceRouting({
          address: el('assistantAddress').value.trim(),
          wake: el('wakePhrase').value.trim(),
          stop: el('stopPhrase').value.trim(),
          timeoutMs: Number(el('listenTimeout').value) * 1000,
        });
      if (event.detail.kind === 'wake') {
        router.deadline = Date.now() + router.timeoutMs;
        if (router.pausedAt !== null) router.pausedAt = Date.now();
        status('Conversation started.');
      } else {
        router.reset();
        window.dispatchEvent(new CustomEvent('hlas:voice-queue-clear'));
        status('Conversation ended.');
      }
      gate();
    } catch (error) {
      event.preventDefault();
      status(error.message, true);
    }
  });
  window.addEventListener('hlas:event-phrases', () => {
    if (!router) return;
    try {
      const previous = router;
      router = new VoiceRouting({
        address: el('assistantAddress').value.trim(),
        wake: el('wakePhrase').value.trim(),
        stop: el('stopPhrase').value.trim(),
        timeoutMs: Number(el('listenTimeout').value) * 1000,
      });
      router.deadline = previous.deadline;
      router.pausedAt = previous.pausedAt;
      gate();
    } catch (error) {
      status(error.message, true);
    }
  });
  let headsetOnly = false;
  window.addEventListener('hlas:headset-microphone', async () => {
    const connected = !!window.HlasHeadset?.microphone;
    if (!enabled && !starting) {
      if (!connected) {
        if (headsetOnly) resourceWanted = false;
        headsetOnly = false;
      } else if (el('recognitionEnabled').checked) {
        headsetOnly = !resourceWanted && !el('autoStartListening').checked;
        await start(true);
      }
      return;
    }
    const resume = connected || !headsetOnly;
    await stop();
    if (resume) await start(true);
    if (!connected) headsetOnly = false;
  });
  window.addEventListener('hlas:communication-language', () => {
    if (enabled || starting) stop();
  });
  el('recognitionLanguage')?.addEventListener?.('change', () => {
    referenceAudio = null;
    referenceStorageError = false;
    updateReferenceStatus();
    if (enabled && context && stream)
      void restoreReference(context, stream.getAudioTracks()[0].label, recognitionLanguage(), run);
  });
  el('continuousListen').checked = false;
  updateIndicator();
  el('continuousListen').onchange = () => {
    headsetOnly = false;
    resourceWanted = false;
    return el('continuousListen').checked ? start() : stop();
  };
  el('recognitionEnabled').addEventListener('change', () => {
    if (el('recognitionEnabled').checked) return;
    resourceWanted = false;
    if (enabled || starting) void stop();
  });
  window.addEventListener('hlas:stop-all', () => {
    headsetOnly = false;
    resourceWanted = false;
  });
  window.addEventListener(
    'hlas:ready',
    () =>
      window.HlasSettings?.ready
        ?.then(() => {
          if (
            el('recognitionEnabled').checked &&
            (el('autoStartListening').checked || window.HlasHeadset?.microphone) &&
            !enabled &&
            !starting
          ) {
            headsetOnly = !el('autoStartListening').checked;
            el('continuousListen').checked = true;
            return start(true);
          }
        })
        .catch((error) => status(error.message, true)),
    { once: true },
  );
  el('listenWhileSpeaking').onchange = () => {
    cooldownUntil = 0;
    gate();
  };
  el('interruptOnQuestion').onchange = () => gate();
  el('recordingPlaybackMode')?.addEventListener?.('change', () => {
    window.HlasSpeech?.stopCaptureReaction();
    gate();
  });
  el('listenThreshold').oninput = () =>
    (el('listenThresholdValue').textContent = `${el('listenThreshold').value} dBFS`);
  window.addEventListener('hlas:chat-state', (event) => {
    chatBusy = event.detail.busy;
    gate();
  });
  window.addEventListener('hlas:work-state', () => {
    queuedSegment = null;
    finalization?.resolve(false);
    finalization = null;
    capturing = false;
    recordingSeconds = 0;
    if (node) {
      // Reset the current audio segment before routing speech to another tool.
      node.port.postMessage({ type: 'enable', value: false });
      lastGate = false;
      gate();
    }
  });
  window.addEventListener('hlas:speech-state', (event) => {
    const duringCapture = event.detail.duringCapture && capturePlaybackAllowed();
    if (remarkBusy && !event.detail.remark)
      remarkCooldownUntil = Date.now() + Math.max(650, tuning().outputCooldownMs ?? 650);
    remarkBusy = !!event.detail.remark && !duringCapture;
    if (speechBusy && (!event.detail.busy || duringCapture))
      cooldownUntil = Date.now() + (tuning().outputCooldownMs ?? 650);
    speechBusy = event.detail.busy && !duringCapture;
    gate();
  });
  document.addEventListener?.('visibilitychange', resumeVisibleMicrophone);
  window.addEventListener('focus', resumeVisibleMicrophone);
  window.addEventListener('beforeunload', () => {
    controller?.abort();
    stream?.getTracks().forEach((track) => track.stop());
  });
  window.HlasListener = {
    get capturePlaybackAllowed() {
      return capturePlaybackAllowed();
    },
    get recordingId() {
      return `${run}:${recordingSequence}`;
    },
    get capturing() {
      return starting || capturing || localPending;
    },
    get conversationActive() {
      return !!(router && router.deadline > (router.pausedAt ?? Date.now()));
    },
    get occupied() {
      return (
        starting ||
        capturing ||
        localPending ||
        !!(
          router &&
          Number.isFinite(router.timeoutMs) &&
          router.deadline > (router.pausedAt ?? Date.now())
        )
      );
    },
  };
  window.addEventListener('hlas:resource-state', () => {
    resourceTransition = resourceTransition
      .catch(() => {})
      .then(async () => {
        if (window.HlasResources.active) {
          resourceWanted ||= enabled || starting;
          await stop();
        } else if (resourceWanted) {
          resourceWanted = false;
          await start(true);
        }
      });
  });
})();
