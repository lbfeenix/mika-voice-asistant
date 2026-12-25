(() => {
  'use strict';
  const el = (id) => document.getElementById(id),
    player = el('speechPlayer');
  const preference = (key, fallback) => window.HlasSettings?.get?.(key) ?? fallback;
  const speechEnabled = () => el('speechEnabled')?.checked !== false;
  const wholeResponse = () => el('speechWholeResponse')?.checked === true;
  const available = () => speechEnabled() && !window.HlasResources?.active;
  const speechDisabled = 'Voice playback is disabled.';
  let lastAnswer = '',
    lastAnswerKey = null,
    lastRecording = null,
    activeAnswerTurn = null,
    session = null,
    generation = 0,
    retainedUrl = null,
    voiceCatalog = [];
  const sessions = [];
  const voicePreparations = new Map();
  let voicePreparationRevision = 0,
    voiceCatalogRevision = 0;
  const lastVocal = new Map();
  let playbackKind = 'single';
  let playbackBlocked = false;
  function updateVolumes() {
    for (const key of ['speechVolume', 'remarkVolume', 'reactionVolume']) {
      const node = el(key),
        output = el(key + 'Value');
      const fallback = key === 'speechVolume' ? 100 : key === 'reactionVolume' ? 65 : 50;
      if (output)
        output.textContent = `${node.value !== '' ? node.value : preference(key, fallback)} %`;
    }
    const key =
      playbackKind === 'remark'
        ? 'remarkVolume'
        : playbackKind === 'reaction'
          ? 'reactionVolume'
          : 'speechVolume';
    const raw = el(key)?.value;
    const value =
      raw !== undefined && raw !== ''
        ? Number(raw)
        : preference(key, key === 'speechVolume' ? 100 : key === 'reactionVolume' ? 65 : 50);
    player.volume = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 100)) / 100;
  }
  for (const key of ['speechVolume', 'remarkVolume', 'reactionVolume']) {
    el(key)?.addEventListener('input', updateVolumes);
    el(key)?.addEventListener('change', updateVolumes);
  }
  window.HlasSettings?.ready?.then(updateVolumes);

  let pumpingGeneration = null;
  const streamedTurns = new Set(),
    suppressedTurns = new Set();
  function status(text, error = false) {
    el('speechStatus').textContent = text;
    el('speechStatus').className = error ? 'error' : '';
  }
  function valid(s) {
    return available() && !!s && sessions.includes(s) && s.generation === generation;
  }
  function buttons() {
    const ready =
        available() &&
        !!el('speechVoice').value &&
        voiceCatalog.find((voice) => voice.id === el('speechVoice').value)?.installed !== false,
      busy = !!session;
    el('voiceSample').disabled = !ready || busy;
    el('readAnswer').disabled = !ready || !lastAnswer || busy;
    el('speechVoice').disabled =
      busy || !(el('speechVoice').options || el('speechVoice').childNodes || []).length;
    el('speechSpeed').disabled = busy;
    if (el('elevenLabsTtsModel')) el('elevenLabsTtsModel').disabled = busy;
    if (el('geminiTtsModel'))
      el('geminiTtsModel').disabled = busy || !window.HlasSettings?.featureEnabled?.('geminiTts');
    el('speechWholeResponse').disabled = busy;
    el('streamSpeech').disabled = busy || wholeResponse();
    el('splitSpeechClauses').disabled = busy || wholeResponse();
    el('xttsAudioStreaming').disabled = busy || !el('speechVoice').value.startsWith('xtts:');
    el('stopSpeech').disabled = !busy && player.paused;
    window.dispatchEvent(
      new CustomEvent('hlas:speech-state', {
        detail: {
          busy: busy || !player.paused,
          blocked: playbackBlocked,
          remark: session?.kind === 'remark' && !session.reaction,
          reaction: !!session?.reaction,
          duringCapture: !!session?.duringCapture,
        },
      }),
    );
  }
  function stop(showMessage = true, remarkResult) {
    if (showMessage) window.dispatchEvent(new CustomEvent('hlas:waiting-vocal-stop'));
    const old = sessions.splice(0);
    for (const s of old)
      if (s.kind === 'remark')
        s.onEnd?.(remarkResult || s.error || (s.reaction ? { cancelled: true } : undefined));
    for (const s of old) {
      if (s.kind === 'stream') suppressedTurns.add(s.turn);
      s.controller.abort();
    }
    for (const s of old)
      for (const item of [...s.ready, s.current].filter(Boolean)) item.stream?.stop();
    for (const s of old) s.output?.stop();
    generation++;
    session = null;
    playbackBlocked = false;
    player.pause();
    player.removeAttribute('src');
    player.load();
    player.hidden = true;
    for (const s of old)
      for (const url of s.urls) if (url !== retainedUrl) URL.revokeObjectURL(url);
    if (retainedUrl) URL.revokeObjectURL(retainedUrl);
    retainedUrl = null;
    el('downloadSpeech').hidden = true;
    window.dispatchEvent(
      new CustomEvent('hlas:speech-target', { detail: { messageKey: null, active: false } }),
    );
    if (showMessage) status('Speech and the remaining queue have been stopped.');
    buttons();
  }
  function begin(
    kind,
    turn = null,
    messageKey = null,
    reaction = false,
    filler = false,
    duringCapture = false,
    voice = el('speechVoice').value,
  ) {
    const s = {
      kind,
      filler,
      duringCapture,
      turn,
      messageKey,
      reaction,
      generation,
      segmented: kind === 'stream',
      voice,
      elevenLabsModel: voice.startsWith('elevenlabs:')
        ? el('elevenLabsTtsModel')?.value
        : undefined,
      speed: Number(el('speechSpeed').value),
      audioStreaming: voice.startsWith('xtts:') && preference('xttsAudioStreaming', false),
      parser: new SpeechChunks(
        preference('speechChunkChars', 320),
        preference('speechClauseMinChars', 24),
        preference('splitSpeechClauses', true),
      ),
      text: [],
      ready: [],
      current: null,
      producing: false,
      final: kind !== 'stream',
      produced: 0,
      played: 0,
      urls: new Set(),
      controller: new AbortController(),
    };
    if (filler) sessions.unshift(s);
    else sessions.push(s);
    session = sessions[0];
    if (session === s) {
      el('speechMetrics').textContent = '';
      if (kind === 'stream') status('Waiting for the first speech segment…');
    }
    buttons();
    return s;
  }
  function fail(s, error) {
    if (!valid(s)) return;
    if (!s.filler && !s.duringCapture)
      window.dispatchEvent(new CustomEvent('hlas:waiting-vocal-stop'));
    s.error = error;
    discard(s);
    if (!s.filler && !s.duringCapture) status(error.message || 'Unable to prepare speech.', true);
  }
  function discard(s) {
    if (s.filler) {
      stopWaitingVocal();
      return;
    }
    if (s === session) {
      stop(false);
      return;
    }
    s.output?.stop();
    s.controller.abort();
    sessions.splice(sessions.indexOf(s), 1);
    for (const item of [...s.ready, s.current].filter(Boolean)) item.stream?.stop();
    for (const url of s.urls) URL.revokeObjectURL(url);
    buttons();
  }
  function finish(s) {
    if (valid(s) && s.final && !s.producing && s.pendingAnswer) {
      fetch('/api/speech/finish-answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Local-Token': s.cacheToken },
        body: JSON.stringify({ pendingAnswer: s.pendingAnswer, cacheAudio: s.cacheAudio }),
      })
        .then((response) => {
          if (!response.ok) throw new Error('Could not finalize the speech cache.');
        })
        .catch((error) => console.warn(error));
      s.pendingAnswer = null;
    }
    if (
      !valid(s) ||
      s !== session ||
      !s.final ||
      s.producing ||
      s.text.length ||
      s.ready.length ||
      s.current
    )
      return;
    s.output?.stop();
    if (s.lastClip?.stream && retainedUrl && s.kind !== 'remark') {
      player.srcObject = null;
      player.src = retainedUrl;
      player.load();
      window.dispatchEvent(
        new CustomEvent('hlas:speech-clip', {
          detail: { url: retainedUrl, blob: s.lastClip.blob, cues: s.lastClip.cues },
        }),
      );
    }
    sessions.shift();
    for (const url of s.urls) if (url !== retainedUrl) URL.revokeObjectURL(url);
    if (s.kind === 'remark') {
      player.pause();
      player.removeAttribute('src');
      player.load();
      player.hidden = true;
      if (retainedUrl) URL.revokeObjectURL(retainedUrl);
      retainedUrl = null;
      window.dispatchEvent(
        new CustomEvent('hlas:speech-target', { detail: { messageKey: null, active: false } }),
      );
      s.onEnd?.(s.skipped ? { unavailable: true } : undefined);
    }
    session = sessions[0] || null;
    if (session) {
      playNext(session);
      finish(session);
      pump();
    } else
      status(
        s.savedReaction
          ? 'Saved vocal reaction finished.'
          : s.played
            ? 'Reading complete.'
            : 'The response contains no text to read.',
      );
    buttons();
  }
  function queueAnswer(s, text, final, segment = true) {
    const parts = segment ? s.parser.push(text, final) : [text];
    if (!final && !parts.length) return;
    // Eligibility belongs to the whole answer, never to an individual sentence.
    const words = SpeechChunks.clean(text).match(/[\p{L}\p{N}]+(?:['’‑-][\p{L}\p{N}]+)*/gu) || [];
    s.shortAnswer = words.length > 0 && words.length <= 5;
    s.final = final;
    s.cacheAudio = final && s.shortAnswer;
    s.text.push(...parts);
    if (!s.recording) {
      const settings = JSON.stringify([
        s.voice,
        s.speed,
        s.elevenLabsModel,
        s.audioStreaming,
        preference('speechLeadInMs', 125),
        segment,
        s.parser.maxChars,
        s.parser.minClauseChars,
        s.parser.splitClauses,
      ]);
      s.recording =
        final && lastRecording?.answer === text && lastRecording.settings === settings
          ? lastRecording
          : { settings, clips: [] };
    }
    s.recording.answer = text;
  }
  async function waveItem(s, text, cues, blob, duration) {
    const url = URL.createObjectURL(blob);
    s.urls.add(url);
    let stream = null;
    if (window.HlasAudioStream?.Output) {
      stream = new window.HlasAudioStream.Playback(cues);
      stream.appendBytes(new Uint8Array(await blob.arrayBuffer()));
      stream.complete();
      if (!valid(s)) return null;
    }
    return { url, blob, stream, cues, text, index: ++s.produced, duration };
  }
  async function synthesize(s, text, enqueue) {
    const saved = s.recording?.clips[s.produced];
    if (saved?.text === text) return waveItem(s, text, saved.cues, saved.blob, saved.duration);
    await window.HlasSettings?.beforeSend?.();
    if (!valid(s)) return null;
    const cues = s.cues || window.AvatarExpressions?.parse(SpeechChunks.clean(text)).cues || [];
    const signal = s.controller.signal;
    if (!/^(elevenlabs|gemini):/.test(s.voice))
      await window.HlasVoiceCache?.ensureReady(s.voice, signal);
    const preparation = voicePreparations.get(s.voice);
    if (preparation) {
      if (s === session && !s.current)
        status('Waiting for voice preparation to finish. The model may still be loading…');
      const result = await waitForPreparation(preparation, signal);
      if (result?.error) throw result.error;
      if (!valid(s)) return null;
      if (s === session && !s.current) status('Preparing the next speech segment…');
    }
    const appResponse = await fetch('/api/app', { signal });
    if (!appResponse.ok) throw new Error('Server unavailable.');
    const app = await appResponse.json(),
      deadline = Date.now() + 300000;
    while (valid(s)) {
      if (!s.final && s.shortAnswer) {
        s.pendingAnswer ??= crypto.randomUUID();
        s.cacheToken = app.csrf;
      }
      const response = await fetch(
        s.audioStreaming ? '/api/speech/stream' : '/api/speech/synthesize',
        {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json', 'X-Local-Token': app.csrf },
          body: JSON.stringify({
            text,
            voice: s.voice,
            speed: s.speed,
            model: s.elevenLabsModel || undefined,
            cacheAudio: s.cacheAudio || undefined,
            pendingAnswer: !s.final && s.shortAnswer ? s.pendingAnswer : undefined,
            voiceName:
              s.cacheAudio || s.pendingAnswer
                ? voiceCatalog.find((voice) => voice.id === s.voice)?.name
                : undefined,
          }),
        },
      );
      if (!response.ok) {
        const error = await response.json();
        if (error.code === 'speech_busy' && Date.now() < deadline) {
          if (s === session && !s.current)
            status('Waiting for voice preparation or the previous synthesis to finish…');
          await new Promise((resolve) => setTimeout(resolve, 250));
          continue;
        }
        throw new Error(error.error || 'Unable to generate speech.');
      }
      if (s.audioStreaming) {
        if (!window.HlasAudioStream)
          throw new Error('This browser does not support streamed audio playback.');
        let item = null;
        try {
          await window.HlasAudioStream.consume(
            response,
            (packet) => {
              if (!valid(s))
                throw Object.assign(new Error('Speech was stopped.'), { name: 'AbortError' });
              if (packet.event === 'audio') {
                if (!item) {
                  item = {
                    // XTTS can briefly generate slower than its audio plays.
                    stream: new window.HlasAudioStream.Playback(cues, 3),
                    cues,
                    text,
                    index: ++s.produced,
                    load: packet.load_seconds,
                    synthesis: packet.synthesis_seconds,
                    duration: 0,
                  };
                  item.stream.append(packet);
                  enqueue(item);
                } else item.stream.append(packet);
              } else {
                if (!item) throw new Error('XTTS returned no audio chunks.');
                item.blob = item.stream.blob();
                item.url = URL.createObjectURL(item.blob);
                s.urls.add(item.url);
                item.duration = (item.stream.samples / item.stream.rate).toFixed(2);
                rememberClip(s, item);
                item.synthesis = packet.synthesis_seconds;
                if (s === session && s.current === item) {
                  retainedUrl = item.url;
                  showClip(s, item);
                }
                item.stream.complete();
              }
            },
            signal,
          );
        } catch (error) {
          item?.stream.stop();
          throw error;
        }
        return null;
      }
      const blob = await response.blob();
      if (!valid(s)) return null;
      return waveItem(s, text, cues, blob, response.headers.get('X-Audio-Seconds'));
    }
    return null;
  }
  function rememberClip(s, { text, blob, cues, duration, index }) {
    if (s.recording && blob) s.recording.clips[index - 1] = { text, blob, cues, duration };
  }
  function waitForPreparation(promise, signal) {
    const stopped = () => Object.assign(new Error('Speech was stopped.'), { name: 'AbortError' });
    if (signal.aborted) return Promise.reject(stopped());
    return new Promise((resolve, reject) => {
      const abort = () => reject(stopped());
      signal.addEventListener('abort', abort, { once: true });
      promise.then(
        (value) => {
          signal.removeEventListener('abort', abort);
          resolve(value);
        },
        (error) => {
          signal.removeEventListener('abort', abort);
          reject(error);
        },
      );
    });
  }
  function playNext(s) {
    if (!valid(s) || s !== session || s.current || !s.ready.length) return;
    if (s.duringCapture && !window.HlasListener?.capturePlaybackAllowed) {
      stop(false);
      return;
    }
    if (s.kind === 'remark' && s.canPlay && !s.canPlay()) {
      if (s.filler) stopWaitingVocal();
      else stop(false);
      return;
    }
    const item = s.ready.shift();
    if (s.recording) lastRecording = s.recording;
    s.current = item;
    playbackBlocked = false;
    window.dispatchEvent(
      new CustomEvent('hlas:speech-target', {
        detail: { messageKey: s.messageKey, active: s.kind !== 'remark' },
      }),
    );
    if (retainedUrl) {
      for (const pending of sessions) pending.urls.delete(retainedUrl);
      URL.revokeObjectURL(retainedUrl);
    }
    retainedUrl = item.url || null;
    player.hidden = false;
    playbackKind = s.reaction ? 'reaction' : s.kind;
    if (s.kind !== 'remark' && item.text)
      window.dispatchEvent(new CustomEvent('hlas:speech-segment', { detail: { text: item.text } }));
    updateVolumes();
    if (item.stream) {
      window.dispatchEvent(
        new CustomEvent('hlas:speech-clip', { detail: { streaming: true, cues: item.cues } }),
      );
      showClip(s, item);
      status(
        s.savedReaction
          ? 'Playing saved vocal reaction.'
          : s.audioStreaming
            ? 'Playing streamed XTTS audio; the rest is still being generated.'
            : 'Playing response.',
      );
      if (window.HlasAudioStream.Output) s.output ??= new window.HlasAudioStream.Output();
      item.stream.start(
        player,
        () => {
          if (!valid(s) || s.current !== item) return;
          if (!s.output) player.pause();
          if (item.url) retainedUrl = item.url;
          s.lastClip = item;
          s.played++;
          s.current = null;
          playNext(s);
          pump();
          finish(s);
          buttons();
        },
        () => {
          if (valid(s) && s.current === item) {
            if (s.failOnBlocked) {
              fail(s, new Error('Playback was blocked. Try the remark again.'));
              return;
            }
            playbackBlocked = true;
            status('The browser blocked audio. Click Enable audio to play the queued speech.');
            buttons();
          }
        },
        s.output,
        () => {
          if (!valid(s) || s.current !== item) return;
          playbackBlocked = false;
          status('Playing response.');
          if (s.kind === 'remark') s.onPlay?.();
          buttons();
        },
      );
      buttons();
      return;
    }
    player.srcObject = null;
    player.src = item.url;
    window.dispatchEvent(
      new CustomEvent('hlas:speech-clip', {
        detail: { url: item.url, blob: item.blob, cues: item.cues },
      }),
    );
    showClip(s, item);
    playWave(s, item);
    buttons();
  }
  function playWave(s, item) {
    player
      .play()
      .then(() => {
        if (valid(s) && s.current === item) {
          playbackBlocked = false;
          status(
            s.savedReaction
              ? 'Playing saved vocal reaction.'
              : s.segmented
                ? `Playing segment ${item.index}; preparing the next segments.`
                : 'Playing response.',
          );
          if (s.kind === 'remark') s.onPlay?.();
          buttons();
        }
      })
      .catch((error) => {
        if (valid(s) && s.current === item) {
          if (s.waitForAudio && error?.name === 'NotAllowedError') {
            playbackBlocked = true;
            status('The browser blocked audio. Click Enable audio to play the queued speech.');
            buttons();
          } else if (s.kind === 'remark')
            fail(
              s,
              new Error(
                s.savedReaction
                  ? 'Playback was blocked. Try playing the vocal reaction again.'
                  : 'Playback was blocked. Try the remark again.',
              ),
            );
          else status('Audio is ready. Click ▶ in the player to continue the queue.');
        }
      });
  }
  function showClip(s, item) {
    el('downloadSpeech').href = item.url;
    el('downloadSpeech').download = s.segmented
      ? `hlas-usek-${item.index}.wav`
      : 'hlas-odpovedi.wav';
    el('downloadSpeech').textContent = s.segmented
      ? 'Save this segment as WAV'
      : 'Save speech as WAV';
    el('downloadSpeech').hidden = s.kind === 'remark' || !item.url;
    el('speechMetrics').textContent = s.savedReaction
      ? 'Saved vocal reaction'
      : `${s.segmented ? `Segment ${item.index} · ` : ''}audio: ${item.duration} s`;
  }
  async function pump() {
    const run = generation;
    if (pumpingGeneration === run) return;
    pumpingGeneration = run;
    try {
      // Prioritize the playing answer, then prepare future answers within the
      // configured total and per-answer WAV buffering limits.
      while (run === generation) {
        if (
          sessions.reduce((count, s) => count + s.ready.length + (s.current ? 1 : 0), 0) >=
          preference('speechBufferTotal', 8)
        )
          break;
        const s = sessions.find(
          (candidate) =>
            candidate.text.length &&
            candidate.ready.length < preference('speechBufferPerAnswer', 2),
        );
        if (!s) break;
        s.producing = true;
        buttons();
        try {
          if (s === session && !s.current) status('Preparing the next speech segment…');
          const enqueue = (item) => {
            if (valid(s)) {
              s.text.shift();
              s.ready.push(item);
              // Audio, rather than the first token, ends the initial waiting gap.
              if (session?.filler) stopWaitingVocal();
              playNext(session);
            }
          };
          const item = await synthesize(s, s.text[0], enqueue);
          if (valid(s) && item) {
            rememberClip(s, item);
            enqueue(item);
          }
        } catch (error) {
          if (valid(s) && error.name !== 'AbortError') fail(s, error);
        } finally {
          s.producing = false;
          finish(s);
        }
      }
    } finally {
      if (pumpingGeneration === run) {
        pumpingGeneration = null;
        finish(session);
        buttons();
      }
    }
  }
  function speak(text, turn = null, automatic = false, messageKey = null, segment = true) {
    if (!available()) return;
    if (automatic && session?.kind === 'remark' && !session.filler) stop(false);
    if (!automatic) stop(false);
    const s = begin('single', turn, messageKey);
    s.automatic = automatic;
    if (segment) queueAnswer(s, text, true, !wholeResponse());
    else s.text.push(text);
    s.segmented = s.text.length > 1;
    pump();
  }
  async function prepareVoice() {
    if (window.HlasResources?.active) return;
    if (!speechEnabled()) {
      status(speechDisabled);
      window.HlasVoiceReadiness?.set('speech', 'disabled');
      return;
    }
    const voice = el('speechVoice').value;
    buttons();
    if (!voice) {
      window.HlasVoiceReadiness?.set('speech', 'unavailable');
      return;
    }
    if (session) return;
    if (voicePreparations.has(voice)) return voicePreparations.get(voice);
    const preparation = prepareVoiceOperation(voice, voicePreparationRevision);
    voicePreparations.set(voice, preparation);
    try {
      return await preparation;
    } finally {
      if (voicePreparations.get(voice) === preparation) voicePreparations.delete(voice);
    }
  }
  async function prepareVoiceOperation(voice, revision) {
    const current = () =>
      revision === voicePreparationRevision && available() && voice === el('speechVoice').value;
    const report = (phase) => {
      if (current()) window.HlasVoiceReadiness?.set('speech', phase);
    };
    report('loading');
    try {
      if (voiceCatalog.find((item) => item.id === voice)?.installed === false) {
        status('Preparing selected voice…');
        if (!window.HlasVoiceCache) throw new Error('Voice installation is unavailable.');
        await window.HlasVoiceCache.ensureReady(voice);
      }
      if (!current()) return;
      await window.HlasSettings?.beforeSend?.();
      if (!current()) return;
      const response = await fetch('/api/app');
      if (!response.ok) throw new Error('Server unavailable.');
      const app = await response.json();
      if (!current()) return;
      if (voice.startsWith('xtts:'))
        status('Preparing XTTS on the GPU. Loading and warm-up can take about a minute…');
      const deadline = Date.now() + 300000;
      let prepared;
      do {
        if (!current()) return;
        prepared = await fetch('/api/speech/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Local-Token': app.csrf },
          body: JSON.stringify({ voice }),
        });
        if (prepared.status !== 409) break;
        if (Date.now() >= deadline) throw new Error('Voice preparation timed out.');
        await new Promise((resolve) => setTimeout(resolve, 500));
      } while (true);
      if (!prepared.ok) {
        const error = await prepared.json();
        throw new Error(error.error || 'Unable to prepare the selected voice.');
      }
      report('ready');
      if (current() && !session)
        status(
          voice.startsWith('xtts:')
            ? 'XTTS is ready. Play a sample to compare voices.'
            : 'Choose a voice and play a sample.',
        );
    } catch (error) {
      report('error');
      if (current() && /^(xtts|elevenlabs|gemini):/.test(voice) && !session)
        status(error.message || 'Unable to prepare the selected voice.', true);
      return { error };
    }
  }
  async function loadVoices(persistFallback = false) {
    const revision = ++voiceCatalogRevision;
    const previous = el('speechVoice').value;
    const catalogStatus = el('speechVoiceCatalogStatus');
    catalogStatus.hidden = true;
    try {
      await window.HlasSettings?.ready;
      const engine = window.HlasSettings?.speechSelection?.().engine,
        language = el('communicationLanguage')?.value || 'cs';
      let data;
      if (engine === 'elevenlabs') {
        data = await window.HlasElevenLabs.request('voices', { language });
      } else if (engine === 'gemini') {
        if (!window.HlasSettings?.featureEnabled?.('geminiTts')) {
          voiceCatalog = [];
          el('speechVoice').replaceChildren();
          const warning =
            'Gemini is temporarily disabled for legal reasons. Choose another speech synthesis engine.';
          catalogStatus.textContent = window.HlasI18n?.t(warning) ?? warning;
          catalogStatus.hidden = false;
          window.HlasVoiceReadiness?.set('speech', 'unavailable');
          return;
        }
        data = await window.HlasGemini.request('voices', { language });
      } else {
        const response = await fetch('/api/speech/voices');
        if (!response.ok) throw new Error('Unable to load voices. Restart the updated server.');
        data = await response.json();
      }
      if (revision !== voiceCatalogRevision) return;
      voiceCatalog = data.voices;
      if (engine === 'gemini' && !window.HlasSettings?.has?.('geminiTtsModel')) {
        const saved = window.HlasSettings?.speechSelection?.().voice;
        const model = voiceCatalog.find((voice) => voice.id === saved)?.model;
        el('geminiTtsModel').value = model || preference('geminiTtsModel', 'gemini-3.8-flash-tts');
      }
      renderVoiceOptions();
      const selection = window.HlasSettings?.speechSelection?.();
      if (!selection) {
        if (
          Array.from(el('speechVoice').options || el('speechVoice').childNodes || []).some(
            (option) => option.value === previous,
          )
        )
          el('speechVoice').value = previous;
        window.HlasSettings?.restoreSelect('speechVoice');
      }
      if (
        (persistFallback && previous !== el('speechVoice').value) ||
        (selection && el('speechVoice').value && selection.voice !== el('speechVoice').value)
      )
        el('speechVoice').dispatchEvent(new Event('change'));
      if (!(el('speechVoice').options || el('speechVoice').childNodes || []).length)
        throw new Error('No voices are available for this conversation language.');
      if (!session && !voicePreparations.has(el('speechVoice').value))
        status('Choose a voice and play a sample.');
      if (!speechEnabled() || el('speechVoice').value) prepareVoice();
      else window.HlasVoiceReadiness?.set('speech', 'unavailable');
      window.dispatchEvent(new CustomEvent('hlas:voice-list'));
    } catch (error) {
      if (revision !== voiceCatalogRevision) return;
      catalogStatus.textContent = error.message;
      catalogStatus.hidden = false;
      if (speechEnabled()) {
        window.HlasVoiceReadiness?.set('speech', 'error');
        status(error.message, true);
      } else void prepareVoice();
    } finally {
      if (revision === voiceCatalogRevision) buttons();
    }
  }
  function renderVoiceOptions() {
    const selected = el('speechVoice').value,
      t = (text) => window.HlasI18n?.t(text) || text,
      selection = window.HlasSettings?.speechSelection?.(),
      language = el('communicationLanguage')?.value || 'cs';
    const locale = document.documentElement?.lang || 'en';
    const options = { sensitivity: 'base', numeric: true };
    const compare =
      window.HlasNameOrder?.(locale, options) ?? new Intl.Collator(locale, options).compare;
    const choices = voiceCatalog
      .filter(
        (voice) =>
          (voice.selectable !== false || voice.unavailability) &&
          (!selection || voice.engine === selection.engine) &&
          (!voice.language || voice.language === language) &&
          (voice.engine !== 'gemini' || voice.model === el('geminiTtsModel').value),
      )
      .sort(
        (a, b) => Number(b.system === true) - Number(a.system === true) || compare(a.name, b.name),
      );
    const selectable = choices.filter((voice) => voice.selectable !== false);
    const saved = selection ? selection.voice : window.HlasSettings?.get?.('speechVoice');
    const preferredSpeaker = voiceCatalog.find(
      (voice) => voice.id === (saved || selected),
    )?.speaker;
    const equivalentGemini =
      selection?.engine === 'gemini' && preferredSpeaker
        ? selectable.find((voice) => voice.speaker === preferredSpeaker)?.id
        : undefined;
    const explicitEmpty = saved === '' && (selection || window.HlasSettings?.has?.('speechVoice'));
    const defaultVoice = window.HlasSettings?.defaults?.languageProfiles?.[language]?.speechVoice;
    const desired = explicitEmpty
      ? ''
      : selectable.find((voice) => voice.id === saved)?.id ||
        equivalentGemini ||
        selectable.find((voice) => voice.id === selected)?.id ||
        selectable.find((voice) => voice.id === defaultVoice && voice.installed)?.id ||
        selectable.find((voice) => voice.installed)?.id ||
        '';
    el('speechVoice').replaceChildren();
    if (!desired && choices.length) el('speechVoice').add(new Option(t('Choose a voice…'), ''));
    for (const voice of choices) {
      const size =
        voice.size_bytes >= 1e9
          ? (voice.size_bytes / 1e9).toFixed(2) + ' GB'
          : (voice.size_bytes / 1e6).toFixed(1) + ' MB';
      const availability =
        t(voice.installed ? 'Ready to speak' : 'Download model') +
        (!voice.installed && voice.size_bytes ? ' · ' + size : '');
      const option = new Option(
        voice.unavailability
          ? voice.name + ' · ' + t(voice.unavailability)
          : ['elevenlabs', 'gemini'].includes(voice.engine)
            ? voice.name
            : voice.name + ' · ' + availability,
        voice.id,
      );
      option.disabled = voice.selectable === false;
      el('speechVoice').add(option);
    }
    el('speechVoice').value = desired;
  }
  window.addEventListener('hlas:ui-language', renderVoiceOptions);
  window.addEventListener('hlas:communication-language', () => {
    if (window.HlasSettings?.speechSelection) {
      voiceCatalog = [];
      renderVoiceOptions();
    }
    stop(false);
    void loadVoices();
  });
  function reloadSelectedEngine() {
    voiceCatalog = [];
    renderVoiceOptions();
    voicePreparationRevision++;
    voicePreparations.clear();
    stop(false);
    void loadVoices();
  }
  el('speechEngine')?.addEventListener('change', () => {
    window.HlasSettings.setSpeechEngine(el('speechEngine').value);
    reloadSelectedEngine();
  });
  el('geminiTtsModel')?.addEventListener('change', () => {
    if (window.HlasSettings?.speechSelection?.().engine !== 'gemini') return;
    const previous = el('speechVoice').value;
    renderVoiceOptions();
    if (previous !== el('speechVoice').value) el('speechVoice').dispatchEvent(new Event('change'));
    buttons();
  });
  window.addEventListener('hlas:gemini-key', () => {
    if (window.HlasSettings?.speechSelection?.().engine === 'gemini') reloadSelectedEngine();
  });
  window.addEventListener('hlas:elevenlabs-key', () => {
    if (window.HlasSettings?.speechSelection?.().engine === 'elevenlabs') reloadSelectedEngine();
  });
  function reloadOnlineVoices() {
    if (window.HlasSettings?.speechSelection?.().engine === 'elevenlabs') void loadVoices();
  }
  el('elevenLabsRefreshVoices')?.addEventListener('click', reloadOnlineVoices);
  window.addEventListener('hlas:elevenlabs-plan', reloadOnlineVoices);
  el('speechVoice').addEventListener('change', prepareVoice);
  player.addEventListener('playing', () => {
    session?.current?.stream?.resume(true);
    buttons();
  });
  player.addEventListener('pause', () => {
    session?.current?.stream?.pause();
    buttons();
  });
  player.addEventListener('ended', () => {
    const s = session;
    if (s?.current?.stream) return;
    if (!s) {
      status('Reading complete.');
      buttons();
      return;
    }
    if (s.current) {
      s.played++;
      s.current = null;
    }
    playNext(s);
    pump(s);
    finish(s);
    buttons();
    if (valid(s) && !s.current && !s.producing) status('Waiting for the next speech segment…');
  });
  player.addEventListener('error', () => {
    if (player.error && session)
      fail(session, new Error('Could not play audio. Try reading the response manually.'));
  });
  window.addEventListener('hlas:answer-stream', (event) => {
    const { turn, messageKey, text, phase, own } = event.detail;
    if (phase === 'idle') activeAnswerTurn = null;
    else if (own) activeAnswerTurn = turn;
    if (!available()) {
      if (own && !speechEnabled()) suppressedTurns.add(turn);
      return;
    }
    if (['error', 'cancelling', 'cancelled', 'idle'].includes(phase)) {
      stopWaitingVocal();
      if (phase === 'idle') stop(false);
      else {
        const failed = sessions.find((s) => s.turn === turn && s.kind === 'stream');
        if (failed) discard(failed);
      }
      return;
    }
    if (
      !own ||
      !el('autoSpeak').checked ||
      wholeResponse() ||
      !el('streamSpeech').checked ||
      !el('speechVoice').value ||
      suppressedTurns.has(turn)
    )
      return;
    if (!text && phase !== 'done') return;
    if (session?.kind === 'remark' && !session.filler) stop(false);
    let s = sessions.find((candidate) => candidate.turn === turn && candidate.kind === 'stream');
    if (!s) {
      if (streamedTurns.has(turn)) return;
      streamedTurns.add(turn);
      s = begin('stream', turn, messageKey);
      s.automatic = true;
    }
    if (s.final && phase !== 'done') return;
    try {
      queueAnswer(s, text, phase === 'done');
      pump(s);
      finish(s);
    } catch (error) {
      fail(s, error);
    }
  });
  window.addEventListener('hlas:answer', (event) => {
    lastAnswer = event.detail.text || '';
    lastAnswerKey = event.detail.messageKey || null;
    if (event.detail.reset) {
      lastRecording = null;
      stop(false);
    }
    buttons();
    if (!available()) return;
    if (
      event.detail.auto &&
      lastAnswer &&
      el('autoSpeak').checked &&
      el('speechVoice').value &&
      !suppressedTurns.has(event.detail.turn) &&
      !streamedTurns.has(event.detail.turn)
    )
      speak(lastAnswer, event.detail.turn, true, lastAnswerKey);
  });
  el('voiceSample').onclick = () => {
    const text =
      el('speechTestText')?.value.trim() ||
      window.HlasI18n?.forLanguage?.('Speech synthesis sample', el('communicationLanguage')?.value);
    if (text) speak(text, null, false, null, false);
  };
  el('readAnswer').onclick = () => speak(lastAnswer, null, false, lastAnswerKey);
  window.addEventListener('hlas:read-answer', (event) => {
    if (!speechEnabled()) return;
    if (!el('speechVoice').value) {
      status('Select an available voice in settings first.', true);
      return;
    }
    speak(event.detail.text, null, false, event.detail.messageKey);
  });
  el('stopSpeech').onclick = () => stop();
  el('speechWholeResponse').addEventListener('change', buttons);
  window.HlasSettings?.ready?.then(buttons);
  el('autoSpeak').onchange = () => {
    if (el('autoSpeak').checked) return;
    if (activeAnswerTurn !== null) suppressedTurns.add(activeAnswerTurn);
    for (const s of sessions.slice(1)) if (s.automatic) discard(s);
    if (session?.automatic) stop(false);
  };
  el('speechEnabled').addEventListener('change', () => {
    if (speechEnabled()) void prepareVoice();
    else {
      voicePreparationRevision++;
      voicePreparations.clear();
      if (activeAnswerTurn !== null) suppressedTurns.add(activeAnswerTurn);
      stop(false, { unavailable: true });
      status(speechDisabled);
      window.HlasVoiceReadiness?.set('speech', 'disabled');
    }
  });
  window.addEventListener('hlas:microphone-start', () => stop());
  window.addEventListener('hlas:speech-stop', () => stop(false));
  window.addEventListener('beforeunload', () => {
    for (const s of sessions) {
      s.output?.stop();
      s.controller.abort();
      for (const item of [...s.ready, s.current].filter(Boolean)) item.stream?.stop();
      for (const url of s.urls) URL.revokeObjectURL(url);
    }
    if (retainedUrl) URL.revokeObjectURL(retainedUrl);
  });
  function stopWaitingVocal() {
    const s = session;
    if (!s?.filler) return;
    s.controller.abort();
    s.output?.stop();
    for (const item of [...s.ready, s.current].filter(Boolean)) item.stream?.stop();
    player.pause();
    s.ready.length = 0;
    s.current = null;
    s.producing = false;
    finish(s);
  }
  function previewVocalReaction(clip) {
    if (!available()) return false;
    if (clip?.duringCapture && !window.HlasListener?.capturePlaybackAllowed) return false;
    if (clip?.reaction && session?.kind === 'remark' && !session.reaction) stop(false);
    if (
      (session &&
        !(
          clip?.filler &&
          sessions.every((s) => s.kind !== 'remark' && !s.current && !s.ready.length && !s.played)
        )) ||
      !player.paused ||
      !clip ||
      clip.voice !== el('speechVoice').value
    )
      return false;
    const s = begin('remark', null, null, true, !!clip.filler, !!clip.duringCapture);
    s.savedReaction = true;
    s.audioStreaming = false;
    s.producing = true;
    s.onPlay = clip.onPlay;
    s.onEnd = clip.onEnd;
    s.canPlay = clip.canPlay;
    status('Loading saved vocal reaction…');
    (async () => {
      try {
        let identifier = clip.id;
        if (!identifier && clip.kind) {
          const catalog = await fetch(
            '/api/vocal-reactions?' + new URLSearchParams({ voice: s.voice }),
            { signal: s.controller.signal },
          );
          if (!catalog.ok) throw new Error('Could not load the saved vocal reaction.');
          const data = await catalog.json();
          if (!valid(s)) return;
          const choices =
            data.voice === s.voice
              ? (data.clips || []).filter((item) => item.kind === clip.kind)
              : [];
          if (!choices.length) {
            s.skipped = true;
            return;
          }
          const key = s.voice + '\0' + clip.kind,
            alternatives = choices.filter((item) => item.id !== lastVocal.get(key));
          const pool = clip.allowRepeats ? choices : alternatives.length ? alternatives : choices;
          identifier = pool[Math.floor(Math.random() * pool.length)].id;
          lastVocal.set(key, identifier);
        }
        const query = new URLSearchParams({ voice: s.voice, id: identifier });
        const response = await fetch(
          (clip.libraryPreview ? '/api/vocal-library/audio?' : '/api/vocal-reactions/audio?') +
            query,
          { signal: s.controller.signal },
        );
        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error || 'Could not load the saved vocal reaction.');
        }
        const blob = await response.blob();
        if (!valid(s) || s.voice !== el('speechVoice').value) return;
        const url = URL.createObjectURL(blob);
        s.urls.add(url);
        let stream = null;
        if (!clip.libraryPreview && window.HlasAudioStream?.Output) {
          stream = new window.HlasAudioStream.Playback([]);
          stream.appendBytes(new Uint8Array(await blob.arrayBuffer()));
          stream.complete();
        }
        if (!valid(s)) {
          stream?.stop();
          return;
        }
        s.ready.push({
          url,
          blob,
          stream,
          cues: [],
          index: 1,
          load: 0,
          synthesis: 0,
          duration: response.headers.get('X-Audio-Seconds'),
        });
      } catch (error) {
        if (valid(s) && error.name !== 'AbortError') fail(s, error);
      } finally {
        if (valid(s)) {
          s.producing = false;
          playNext(s);
          finish(s);
          buttons();
        }
      }
    })();
    return true;
  }
  window.HlasSpeech = {
    get enabled() {
      return speechEnabled();
    },
    resumePlayback() {
      const item = session?.current;
      if (!playbackBlocked || !item || item.stream) return;
      if (session.canPlay && !session.canPlay()) stop(false);
      else playWave(session, item);
    },
    stopAnswer() {
      window.dispatchEvent(new CustomEvent('hlas:waiting-vocal-stop'));
      // Silence future snapshots too, even before the first sentence reaches TTS.
      if (activeAnswerTurn !== null) suppressedTurns.add(activeAnswerTurn);
      stop();
      return true;
    },
    async repeatLastAnswer(ticket) {
      const text = lastAnswer,
        messageKey = lastAnswerKey;
      if (!text.trim())
        throw Object.assign(new Error('There is no response to repeat.'), { kind: 'rejection' });
      if (!speechEnabled()) throw Object.assign(new Error(speechDisabled), { kind: 'rejection' });
      if (!el('speechVoice').value || window.HlasResources?.active)
        throw Object.assign(new Error('Select an available voice in settings first.'), {
          kind: 'rejection',
        });
      // Finish the event's spoken reaction before starting the normal answer queue.
      if (!(await ticket.spoken) || !ticket.valid()) return;
      speak(text, null, false, messageKey);
      return true;
    },
    reloadVoices(persistFallback) {
      if (window.HlasSettings?.speechSelection?.().engine !== 'elevenlabs')
        return loadVoices(persistFallback);
    },
    stopCaptureReaction() {
      if (session?.duringCapture) stop(false);
    },
    stopWaitingVocal,
    get waitingVocalAvailable() {
      return (
        available() &&
        player.paused &&
        sessions.every((s) => s.kind !== 'remark' && !s.current && !s.ready.length && !s.played)
      );
    },
    previewVocalReaction,
    previewVocalReactionKind: (options) =>
      previewVocalReaction({ ...options, voice: el('speechVoice').value, reaction: true }),
    get busy() {
      return !!session || !player.paused;
    },
    get currentAnswerText() {
      return session?.kind !== 'remark' ? session?.current?.text : undefined;
    },
    get currentAnswerTurn() {
      return session?.kind !== 'remark' ? session?.turn : undefined;
    },
    get nextAnswerText() {
      return session?.kind !== 'remark' ? session?.ready[0]?.text || session?.text[0] : undefined;
    },
    streamFrame() {
      return session?.current?.stream?.frame() || null;
    },
    previewRemark({
      text,
      emotion,
      onPlay,
      onEnd,
      canPlay,
      reaction = false,
      duringCapture = false,
      localSpeech = false,
      cacheAudio = false,
      segment = false,
      waitForAudio = false,
      failOnBlocked = false,
    }) {
      if (!available()) return false;
      if (duringCapture && !window.HlasListener?.capturePlaybackAllowed) return false;
      if (reaction && session?.kind === 'remark' && !session.reaction) stop(false);
      let voice = el('speechVoice').value;
      if (localSpeech && (!voice || /^(elevenlabs|gemini):/.test(voice))) {
        const language = el('communicationLanguage')?.value || 'cs';
        voice =
          preference('languageProfiles', {})[language]?.speechVoices?.piper ||
          window.HlasSettings?.defaults?.languageProfiles?.[language]?.speechVoice ||
          '';
      }
      if (session || !player.paused || !voice) return false;
      const s = begin('remark', null, null, reaction, false, duringCapture, voice);
      s.cacheAudio = cacheAudio;
      s.cues = emotion ? [{ emotion, at: 0 }] : [];
      s.onPlay = onPlay;
      s.onEnd = onEnd;
      s.canPlay = canPlay;
      s.segmented = segment;
      s.waitForAudio = waitForAudio;
      s.failOnBlocked = failOnBlocked;
      s.text.push(...(segment ? s.parser.push(text, true) : [text]));
      pump();
      return true;
    },
    stopRemark() {
      if (session?.kind === 'remark') stop(false);
    },
  };
  loadVoices();
  window.addEventListener('hlas:resource-state', () => {
    if (window.HlasResources.active) {
      voicePreparationRevision++;
      voicePreparations.clear();
      stop(false);
    } else void prepareVoice();
    buttons();
  });
})();
