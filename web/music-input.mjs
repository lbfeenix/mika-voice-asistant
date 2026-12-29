import { MusicAnalysis } from './music-analysis.mjs';

// Explicit opt-in only: call start() directly from a user gesture. This graph
// never monitors the captured sound, records it or sends it to another service.
export class MusicInput {
  constructor(environment = globalThis) {
    this.environment = environment;
    this.session = null;
  }
  get running() {
    const session = this.session;
    return (
      !!session?.ready && session.context.state !== 'closed' && session.stream?.active !== false
    );
  }
  // Only the local player needs an audible route. The headset already has its own WebRTC output.
  attachPlayer(context, input) {
    this.attachNode(context, input, 'player');
  }
  attachNode(context, input, route) {
    this.stop();
    const session = {
      context,
      ready: true,
      analysis: new MusicAnalysis(),
      input,
      route,
    };
    this.session = session;
    this.connect(session);
    return true;
  }

  connect(session) {
    const { context } = session;
    session.analyser = context.createAnalyser();
    session.analyser.fftSize = 2048;
    session.analyser.smoothingTimeConstant = 0;
    session.input.connect(session.analyser);
    if (session.route === 'player') {
      session.analyser.connect(context.destination);
    } else if (session.stream) {
      session.mute = context.createGain();
      session.mute.gain.value = 0;
      session.analyser.connect(session.mute);
      session.mute.connect(context.destination);
    }
    session.samples = new Float32Array(session.analyser.fftSize);
    session.spectrum = new Float32Array(session.analyser.frequencyBinCount);
  }

  async start(source = 'microphone', { deviceId } = {}) {
    if (!['microphone', 'shared'].includes(source)) throw Error('Unknown music input source.');
    const { navigator, AudioContext } = this.environment,
      media =
        source === 'microphone' && this.environment.HlasHeadset?.microphone
          ? this.environment.HlasHeadset
          : navigator?.mediaDevices;
    if (!AudioContext || !(source === 'shared' ? media?.getDisplayMedia : media?.getUserMedia))
      throw Error('Music capture is unavailable in this browser.');
    this.stop();
    const context = new AudioContext();
    const session = { context, ready: false, listeners: [], analysis: new MusicAnalysis() };
    this.session = session;
    // Start both operations before awaiting to preserve display-capture activation.
    try {
      const resumed = context.resume().then(
        () => null,
        (error) => ({ error }),
      );
      session.stream = await (source === 'shared'
        ? media.getDisplayMedia({ video: true, audio: true, systemAudio: 'include' })
        : media.getUserMedia({
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: false,
              ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            },
            video: false,
          }));
      if (this.session !== session) return false;
      if (!session.stream.getAudioTracks().some((track) => track.readyState === 'live'))
        throw Error(
          'The selected source did not share audio. Enable audio sharing in the browser picker, or try Chrome or Edge. Firefox currently does not provide shared audio.',
        );
      const error = await resumed;
      if (this.session !== session) return false;
      if (error) throw error.error;
      if (context.state !== 'running') throw Error('Music audio context could not start.');
      if (session.stream.getTracks().some((track) => track.readyState !== 'live'))
        throw Error('The music capture source ended.');
      session.input = context.createMediaStreamSource(session.stream);
      this.connect(session);
      // Keep shared video tracks alive for the browser's capture session, but do
      // not read any video frames. Ending any shared track releases all resources.
      for (const track of session.stream.getTracks()) {
        const ended = () => {
          if (this.session === session) this.stop();
        };
        track.addEventListener('ended', ended);
        session.listeners.push([track, ended]);
      }
      session.ready = true;
      return true;
    } catch (error) {
      if (this.session !== session) return false;
      throw error;
    } finally {
      if (!session.ready) {
        if (this.session === session) this.session = null;
        this.dispose(session);
      }
    }
  }
  sample() {
    const session = this.session;
    if (!session?.ready || session.context.state !== 'running') return null;
    const time = session.context.currentTime;
    if (session.analysis.lastTime !== null && time <= session.analysis.lastTime) return null;
    session.analyser.getFloatTimeDomainData(session.samples);
    session.analyser.getFloatFrequencyData(session.spectrum);
    return session.analysis.update(
      session.samples,
      session.spectrum,
      session.context.sampleRate,
      time,
    );
  }
  stop() {
    const session = this.session;
    this.session = null;
    if (session) this.dispose(session);
  }
  dispose(session) {
    session.ready = false;
    if (session.route === 'headset') {
      session.input.disconnect(session.analyser);
      return;
    }
    if (session.route === 'player') {
      session.input.disconnect();
      session.analyser.disconnect();
      return;
    }
    for (const [track, ended] of session.listeners) track.removeEventListener('ended', ended);
    session.listeners = [];
    for (const track of session.stream?.getTracks() || []) track.stop();
    session.stream = null;
    for (const name of ['input', 'analyser', 'mute']) {
      session[name]?.disconnect();
      session[name] = null;
    }
    if (session.context.state !== 'closed') void session.context.close().catch(() => {});
    session.analysis.reset();
  }
}
