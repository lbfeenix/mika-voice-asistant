import './quest-ice.js';
// The PC and the headset exchange complete host candidates through the paired HTTPS session.
export class HeadsetAudio {
  constructor(connection, notify) {
    this.connection = connection;
    this.notify = notify;
    this.client = crypto.randomUUID();
    this.canStream =
      !!globalThis.AudioWorkletNode && !!globalThis.Worker && !!globalThis.AudioContext;
    this.output = new Audio();
    this.output.autoplay = true;
    this.output.onplaying = () => {
      if (!this.denied) notify('Headset audio connected.');
    };
    this.output.onpause = () => {
      if (this.output.srcObject) notify('Tap to resume headset audio.');
    };
    this.controller = new AbortController();
  }

  resume() {
    const context = this.player?.context;
    if (context?.state === 'suspended')
      context.resume().catch(() => this.notify('Tap to resume headset audio.'));
    if (this.output.srcObject && this.output.paused)
      this.output.play().catch(() => this.notify('Tap to resume headset audio.'));
  }

  stopPlayer() {
    const player = this.player;
    this.player = null;
    player?.worker.terminate();
    player?.context.close();
  }

  startPlayer() {
    // Keep a single playback clock. Windows sends the original PCM to the paired headset.
    const player = {};
    this.player = player;
    const failed = (error, unsupported = false) => {
      if (this.player !== player) return;
      console.warn('Direct headset playback failed.', error);
      if (unsupported) this.canStream = false;
      this.stopPlayer();
      this.notify('Reconnecting to Mika…');
    };
    try {
      player.context = new AudioContext({ latencyHint: 'playback' });
      player.worker = new Worker('/quest-stream.js');
    } catch (error) {
      return failed(error, true);
    }
    const { context, worker } = player;
    context.onstatechange = () => {
      if (this.player === player && context.state === 'suspended')
        this.notify('Tap to resume headset audio.');
    };
    worker.onerror = (error) => failed(error, true);
    worker.onmessage = async ({ data }) => {
      if (this.player !== player) return;
      if (data.error) return failed(Error(data.error));
      if (data.playback) {
        if (!player.stats && !this.denied && context.state === 'running')
          this.notify('Headset audio connected.');
        const { trace, ...stats } = data.playback;
        player.stats = stats;
        if (trace) {
          player.reports ??= [];
          if (player.reports.length >= 6) player.reports.shift();
          player.reports.push(trace);
        }
        return;
      }
      try {
        await context.audioWorklet.addModule('/quest-output.js');
        if (this.player !== player) return;
        const node = new AudioWorkletNode(context, 'quest-output', {
          outputChannelCount: [2],
          processorOptions: {
            channels: data.channels,
            sourceRate: data.rate,
            network: true,
            pcmBuffer: this.pcmBuffer,
          },
        });
        node.onprocessorerror = (error) => failed(error, true);
        node.connect(context.destination);
        worker.postMessage(node.port, [node.port]);
        player.ready = true;
        if (context.state === 'suspended') this.notify('Tap to resume headset audio.');
      } catch (error) {
        failed(error, true);
      }
    };
    worker.postMessage({ client: this.client, epoch: this.epoch, token: this.connection.token });
    this.resume();
  }

  async getMicrophone() {
    if (!this.stream?.active) {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
      if (!this.microphone || this.controller.signal.aborted) {
        this.release();
        throw Error('Headset microphone is off.');
      }
      this.stream.getAudioTracks()[0].onended = () => this.disconnect();
    }
    return this.stream;
  }

  pushToTalk(recording) {
    // The trigger uploads a complete turn. Keep the desktop detector from submitting it twice.
    if (this.sender)
      this.sender
        .replaceTrack(recording ? null : (this.stream?.getAudioTracks()[0] ?? null))
        .catch((error) => {
          console.warn('Microphone switching failed.', error);
          this.disconnect();
        });
  }

  release() {
    this.onRelease?.();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  disconnect() {
    const peer = this.peer;
    this.peer = null;
    peer?.close();
    this.sender = null;
    this.offer = null;
    this.output.srcObject = null;
    this.release();
  }

  async negotiate() {
    const receive = this.speakers && !this.direct;
    const peer = new RTCPeerConnection({ iceServers: [] });
    this.peer = peer;
    this.started = performance.now();
    peer.onconnectionstatechange = () => {
      if (this.peer === peer && peer.connectionState === 'failed') this.disconnect();
    };
    peer.ontrack = ({ track, receiver }) => {
      if (this.peer !== peer || !receive) return;
      if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 140;
      this.output.srcObject = new MediaStream([track]);
      this.resume();
    };
    let track;
    if (this.microphone) {
      try {
        track = (await this.getMicrophone()).getAudioTracks()[0];
      } catch (error) {
        console.warn('Headset microphone unavailable.', error);
        this.denied = true;
        this.microphone = false;
        this.notify('Allow microphone access in Quest Browser and reconnect.');
      }
    }
    if (this.peer !== peer) return;
    if (!track && !receive) {
      this.disconnect();
      return;
    }
    const transceiver = peer.addTransceiver(track || 'audio', {
      direction: track ? (receive ? 'sendrecv' : 'sendonly') : 'recvonly',
    });
    this.sender = transceiver.sender;
    const offer = await peer.createOffer();
    // Advertise stereo reception for the Windows mix.
    const sdp = offer.sdp.replace(/(a=fmtp:\d+ [^\r\n]*useinbandfec=1)/, '$1;stereo=1');
    await peer.setLocalDescription({ type: 'offer', sdp });
    await window.HlasGatherIce(peer);
    if (this.peer === peer)
      this.offer = { id: crypto.randomUUID(), sdp: peer.localDescription.sdp };
  }

  async poll() {
    const signal = this.controller.signal;
    if (signal.aborted) return;
    try {
      const connected = this.peer?.connectionState === 'connected';
      const reports = this.player?.reports;
      const batch = reports?.splice(0, 3);
      const data = await this.connection.request(
        '/connect',
        JSON.stringify({
          client: this.client,
          direct: this.canStream,
          epoch: this.epoch,
          playback: this.player?.stats,
          measurements: batch,
          offer: this.offer,
          connected,
        }),
        3000,
        AbortSignal.any([signal, AbortSignal.timeout(4500)]),
      );
      if (signal.aborted) return;
      this.language = data.language;
      if (this.epoch && this.epoch !== data.epoch) {
        this.stopPlayer();
        this.disconnect();
      }
      this.epoch = data.epoch;
      const direct = !!data.speakers && !!data.direct;
      if (
        direct &&
        (this.pcmBuffer?.reserveMs !== data.reserveMs || this.pcmBuffer?.limitMs !== data.limitMs)
      ) {
        this.pcmBuffer = { reserveMs: data.reserveMs, limitMs: data.limitMs };
        if (this.player?.ready) this.player.worker.postMessage({ pcmBuffer: this.pcmBuffer });
      }
      const speakers = !!data.speakers;
      const microphone = !!data.microphone;
      if (
        speakers !== this.speakers ||
        microphone !== this.requestedMic ||
        direct !== this.direct
      ) {
        if (!direct) this.stopPlayer();
        this.disconnect();
        this.denied = false;
        this.speakers = speakers;
        this.direct = direct;
        this.requestedMic = microphone;
        this.microphone = microphone;
        this.notify('Headset paired.');
      }
      if (this.peer && !connected && performance.now() - this.started > 15000) {
        this.disconnect();
      }
      if (this.peer?.connectionState === 'disconnected') {
        this.lostAt ??= performance.now();
        if (performance.now() - this.lostAt > 3000) this.disconnect();
      } else this.lostAt = null;
      if (!this.peer && ((speakers && !direct) || (microphone && !this.denied))) {
        await this.negotiate();
      } else if (this.offer && data.answer?.id === this.offer.id && !this.peer.remoteDescription) {
        await this.peer.setRemoteDescription({ type: 'answer', sdp: data.answer.sdp });
      }
      if (direct && !this.player) this.startPlayer();
      if (!direct && !this.peer && !this.denied) this.notify('Headset paired.');
      if (this.peer?.connectionState === 'connected' && !speakers && !direct && !this.denied)
        this.notify('Headset microphone connected.');
    } catch (error) {
      this.disconnect();
      if (signal.aborted) return;
      this.microphone = false;
      this.requestedMic = undefined;
      if (error.status === 401) {
        this.stopPlayer();
        try {
          localStorage.removeItem('mikaHeadset');
        } catch (storageError) {
          console.warn('Cannot clear headset credentials.', storageError);
        }
        location.reload();
        return;
      }
      console.warn('Headset connection failed.', error);
      this.notify('Reconnecting to Mika…');
    } finally {
      if (!signal.aborted)
        this.timer = setTimeout(
          () => this.poll(),
          this.peer && this.peer.connectionState !== 'connected' ? 300 : 1000,
        );
    }
  }

  close() {
    this.stopPlayer();
    this.controller.abort();
    clearTimeout(this.timer);
    this.disconnect();
  }
}
