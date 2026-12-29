// Keep PCM delivery independent of the desktop renderer and its animation workload.
async function capture({ page, token, client, epoch }) {
  const response = client
    ? await fetch('/speakers', {
        headers: {
          Authorization: 'Bearer ' + token,
          'X-Quest-Client': client,
          'X-Quest-Trace': '1',
          'X-Quest-Epoch': epoch,
        },
      })
    : await fetch('/api/quest/pcm', {
        method: 'POST',
        headers: { 'X-Local-Token': token, 'X-Quest-Page': page },
      });
  if (!response.ok) throw Error((await response.json()).error);
  const rate = Number(response.headers.get('X-Sample-Rate'));
  const channels = Number(response.headers.get('X-Channels'));
  if (!Number.isInteger(rate) || rate < 8000 || rate > 384000 || ![1, 2].includes(channels))
    throw Error('Invalid Windows audio format.');
  const id = response.headers.get('X-Output-Id');
  const port = await new Promise((resolve) => {
    self.onmessage = ({ data }) => resolve(data);
    self.postMessage({ rate, channels, id });
  });
  // The transferred port is now the only route to the running audio worklet.
  if (client) self.onmessage = ({ data }) => port.postMessage(data);
  port.onmessage = ({ data }) => self.postMessage({ playback: data });
  const stream = response.headers.get('X-Quest-Trace');
  const reader = response.body.getReader();
  const frameSize = Float32Array.BYTES_PER_ELEMENT * channels;
  let pending = new Uint8Array();
  while (true) {
    const { done, value } = await reader.read();
    if (done) throw Error('Windows audio capture stopped.');
    const received = stream ? Math.round(performance.now() * 1000) : 0;
    // HTTP chunks can split a float or a stereo frame.
    let bytes = value;
    if (pending.length || value.byteOffset || value.byteLength !== value.buffer.byteLength) {
      bytes = new Uint8Array(pending.length + value.length);
      bytes.set(pending);
      bytes.set(value, pending.length);
    }
    let aligned = bytes.length - (bytes.length % frameSize);
    const packets = [];
    if (stream) {
      // Remove the sequence and frame count, keeping one delivery per complete HTTP batch.
      const view = new DataView(bytes.buffer);
      let offset = 0;
      aligned = 0;
      while (offset + 8 <= bytes.length) {
        const sequence = view.getUint32(offset, true);
        const frames = view.getUint32(offset + 4, true);
        if (!frames || frames > rate) throw Error('Invalid PCM packet size.');
        const end = offset + 8 + frames * frameSize;
        if (end > bytes.length) break;
        packets.push(sequence);
        bytes.copyWithin(aligned, offset + 8, end);
        aligned += frames * frameSize;
        offset = end;
      }
      pending = bytes.slice(offset);
    } else {
      pending = aligned === bytes.length ? new Uint8Array() : bytes.slice(aligned);
    }
    if (!aligned) continue;
    const samples = new Float32Array(bytes.buffer, 0, aligned / 4);
    for (let index = 0; index < samples.length; index++) {
      const sample = samples[index];
      samples[index] = Number.isFinite(sample) ? Math.max(-1, Math.min(1, sample)) : 0;
    }
    const message = stream ? { stream, packets, received, samples } : samples;
    port.postMessage(message, [bytes.buffer]);
  }
}

self.onmessage = ({ data }) => {
  capture(data).catch((error) => self.postMessage({ error: error.message }));
};
