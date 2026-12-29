// Hidden desktop pages receive no animation frames. Request one sample at a time
// so a busy renderer never replays a backlog of obsolete beats.
self.onmessage = () => setTimeout(() => self.postMessage(null), 25);
