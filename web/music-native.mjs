import { MusicAnalysis } from './music-analysis.mjs';

// PCM stays inside the capture callback; only RMS and spectral features cross this API.
export class NativeMusicInput {
  constructor(environment = globalThis) {
    this.environment = environment;
    this.session = null;
  }
  get running() {
    return !!this.session?.ready;
  }
  async request(path, options = {}) {
    const response = await this.environment.fetch('/api/music/' + path, {
      ...options,
      headers: { 'X-Local-Token': this.environment.HlasSettings?.csrf || '', ...options.headers },
    });
    const result = await response.json();
    if (!response.ok)
      throw Error(
        result.error || 'Native music capture failed. Stop and start the analysis again.',
      );
    return result;
  }
  catalog() {
    return this.request('sources');
  }
  async start(source, { outputId = '' } = {}) {
    this.stop();
    const session = {
      id: this.environment.crypto.randomUUID(),
      ready: false,
      analysis: new MusicAnalysis(),
      sequence: 0,
      pending: null,
      error: null,
      dropped: 0,
      controller: new this.environment.AbortController(),
    };
    this.session = session;
    try {
      await this.request('start', {
        method: 'POST',
        signal: session.controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: session.id, source, deviceId: outputId }),
      });
      if (this.session !== session) return false;
      session.ready = true;
      void this.stream(session);
      return true;
    } catch (error) {
      if (this.session !== session) return false;
      this.stop();
      throw error;
    }
  }
  async stream(session) {
    let reader;
    try {
      const response = await this.environment.fetch('/api/music/stream', {
        signal: session.controller.signal,
        headers: {
          'X-Local-Token': this.environment.HlasSettings?.csrf || '',
          'X-Music-Session': session.id,
          'X-Music-After': String(session.sequence),
        },
      });
      if (!response.ok) {
        const result = await response.json();
        throw Error(result.error || 'Native music capture failed.');
      }
      if (this.session !== session) {
        await response.body?.cancel();
        return;
      }
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (this.session === session) {
        const { value, done } = await reader.read();
        if (this.session !== session) return;
        if (done) throw Error('Native music capture ended. Start the analysis again.');
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 1);
          if (line.trim()) this.consume(session, JSON.parse(line));
        }
      }
    } catch (error) {
      if (this.session === session) session.error = error;
    } finally {
      if (reader) {
        try {
          await reader.cancel();
        } catch {}
        reader.releaseLock();
      }
    }
  }
  consume(session, result) {
    if (result.error) throw Error(result.error);
    session.dropped += Number(result.dropped) || 0;
    const frames = Array.isArray(result.frames)
      ? result.frames
      : result.frame
        ? [result.frame]
        : [];
    for (const frame of frames)
      if (frame.sequence > session.sequence) {
        session.sequence = frame.sequence;
        // Process every queued capture frame, not only the latest HTTP snapshot.
        const features = session.analysis.updateFeatures(
          frame.rms,
          frame.spectrum,
          frame.sampleRate,
          frame.time,
        );
        session.pending = {
          ...features,
          droppedFrames: session.dropped,
          onset: features.onset || !!session.pending?.onset,
        };
      }
  }
  sample() {
    const session = this.session;
    if (session?.error) throw session.error;
    const result = session?.pending || null;
    if (session) session.pending = null;
    return result;
  }
  stop() {
    const session = this.session;
    this.session = null;
    if (!session) return;
    session.controller.abort();
    // Keepalive covers navigation; the server lease covers crashes or lost POSTs.
    void this.request('stop', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session: session.id }),
    }).catch(() => {});
  }
}
