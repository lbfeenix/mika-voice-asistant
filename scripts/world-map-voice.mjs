// Keep the map's action runner, which also powers manual and embedded map views.
// The voice controller and its keyboard shortcuts belong only to the standalone app.
export function disableEmbeddedVoice(code) {
  const signature = 'export function createVoiceCommands(options = {}) {';
  if (!code.includes(signature)) throw new Error('Unsupported world map voice controller.');
  return code.replace(
    signature,
    `${signature}
  if (window.parent !== window && new URLSearchParams(location.search).get('embed') === '1') {
    const lifetime = new AbortController();
    const stop = () => {
      if (lifetime.signal.aborted) return;
      options.signal?.removeEventListener('abort', stop);
      lifetime.abort();
      options.runner.dispose?.();
    };
    options.signal?.addEventListener('abort', stop, { once: true });
    if (options.signal?.aborted) stop();
    return { runner: options.runner, signal: lifetime.signal, stop };
  }`,
  );
}
