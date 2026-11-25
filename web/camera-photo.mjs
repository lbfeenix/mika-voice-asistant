import { cameraStreams } from './camera-stream.mjs';
import { mountWorkPopup } from './work-popup.mjs';
import { mountDictation } from './dictation.mjs';

export function mountPhotoCamera(document, window, { acquire, encode, clipboardImage } = {}) {
  const el = (id) => document.getElementById(id);
  const popup = mountWorkPopup(document, window);
  if (!popup) return;
  mountDictation(document, window, popup);
  const video = el('cameraPhotoVideo');
  const getStream = acquire || ((device) => cameraStreams(window).acquire(device));
  const snapshot =
    encode ||
    (() =>
      new Promise((resolve, reject) => {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        canvas.toBlob(
          (blob) =>
            blob ? resolve(blob) : reject(Error('The camera image could not be captured.')),
          'image/jpeg',
          0.9,
        );
      }));
  let session = null,
    result = null,
    resultUrl = '',
    capturing = false,
    preview = false;
  function release() {
    const previous = session;
    session = null;
    capturing = false;
    previous?.cancelPreview?.();
    previous?.lease?.release();
    video.pause();
    video.srcObject = null;
  }
  function clearResult() {
    if (resultUrl) window.URL.revokeObjectURL(resultUrl);
    resultUrl = '';
    result = null;
    el('cameraPhotoResult').removeAttribute('src');
  }
  function render() {
    const active = popup.active === 'photo';
    video.hidden = !active || !preview;
    el('cameraPhotoResult').hidden = !active || preview || !result;
    el('takeCameraPhoto').hidden = !preview;
    el('takeCameraPhoto').disabled =
      capturing ||
      !session?.lease ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight;
    el('retakeCameraPhoto').hidden = !result || preview;
  }
  async function startPreview() {
    if (session) return;
    if (popup.active !== 'photo') throw Error('Open the photo camera first.');
    preview = true;
    const current = {};
    session = current;
    popup.status('Opening photo camera…');
    try {
      const lease = await getStream(window.HlasSettings?.get('cameraDevice') || '');
      if (session !== current) {
        lease.release();
        return;
      }
      current.lease = lease;
      lease.stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (session !== current) return;
        popup.close();
        popup.status('The camera is unavailable. Try opening it again.');
      });
      video.muted = true;
      video.playsInline = true;
      video.srcObject = lease.stream;
      let timeout;
      try {
        await new Promise((resolve, reject) => {
          current.cancelPreview = () => reject(Error('Photo camera was closed.'));
          timeout = window.setTimeout(
            () =>
              reject(
                Error(
                  'The camera did not provide a live image. Check the selected camera and try again.',
                ),
              ),
            15000,
          );
          Promise.resolve(video.play()).then(resolve, reject);
        });
      } finally {
        window.clearTimeout(timeout);
        delete current.cancelPreview;
      }
      if (session === current)
        popup.status('Frame your photo, then choose Take photo. Nothing is sent yet.');
    } catch (error) {
      if (session !== current) return;
      release();
      if (error.name === 'NotAllowedError')
        throw Error('Camera permission was denied. Allow access and try again.');
      throw error;
    }
  }
  async function capture(ticket = {}) {
    if (!session?.lease) throw Error('Open the photo camera and wait for its preview first.');
    const track = session.lease.stream.getVideoTracks()[0];
    if (
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight ||
      track.readyState !== 'live' ||
      track.muted
    )
      throw Error('Wait for a live camera image before taking the photo.');
    if (capturing) return;
    const current = session;
    capturing = true;
    popup.status('Taking photo…');
    try {
      const blob = await snapshot(video);
      if (session !== current || (ticket.valid && !ticket.valid())) return false;
      clearResult();
      result = new window.File(
        [blob],
        'camera-' + new Date().toISOString().replace(/[:.]/g, '-') + '.jpg',
        { type: 'image/jpeg' },
      );
      resultUrl = window.URL.createObjectURL(result);
      el('cameraPhotoResult').src = resultUrl;
      release();
      preview = false;
      popup.status('Photo ready. Copy it or add it to your message. Nothing was sent.');
    } finally {
      if (session === current) capturing = false;
      popup.render();
    }
  }
  const tool = {
    label: 'Photo camera',
    panel: 'cameraPhotoPanel',
    closeEvent: 'photo-cancel',
    events: {
      'photo-open': { open: true },
      'photo-capture': { action: 'capture' },
      'photo-cancel': { action: 'close' },
      'photo-retake': { action: 'retake' },
    },
    state: () => (preview ? 'Live photo preview' : 'Captured photo'),
    available(action) {
      if (action === 'capture') return !!session?.lease && !capturing && video.readyState >= 2;
      if (['copy', 'attach'].includes(action)) return !!result && !preview;
      if (action === 'retake') return !!result && !preview;
      return true;
    },
    activate() {
      if (result) {
        preview = false;
        return;
      }
      return startPreview();
    },
    deactivate: release,
    reset() {
      release();
      clearResult();
      preview = false;
    },
    capture,
    retake: startPreview,
    close: () => popup.close(false),
    async attach(ticket = {}) {
      if (ticket.modelAction) window.HlasAttachments.addForLocalAction(result, ticket.valid);
      else window.HlasAttachments.add(result);
      popup.status('Photo attached. Add your question and send when ready.');
    },
    async copy() {
      try {
        const blob = clipboardImage
          ? await clipboardImage(result)
          : await new Promise((resolve, reject) => {
              const image = el('cameraPhotoResult');
              const canvas = document.createElement('canvas');
              canvas.width = image.naturalWidth;
              canvas.height = image.naturalHeight;
              if (!canvas.width || !canvas.height) {
                reject(Error('Wait for the captured image to load.'));
                return;
              }
              canvas.getContext('2d').drawImage(image, 0, 0);
              canvas.toBlob(
                (png) => (png ? resolve(png) : reject(Error('Could not prepare the image.'))),
                'image/png',
              );
            });
        if (window.MikaDesktop?.writeClipboard)
          await window.MikaDesktop.writeClipboard({
            type: 'image/png',
            data: new window.Uint8Array(await blob.arrayBuffer()),
          });
        else
          await window.navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
      } catch {
        throw Error('Could not copy the image. Check clipboard permission and try again.');
      }
      popup.status('Copied to clipboard.');
    },
    render,
  };
  popup.register('photo', tool);
  el('takeCameraPhoto').addEventListener('click', () => void popup.perform('photo-capture'));
  el('retakeCameraPhoto').addEventListener('click', () => void popup.perform('photo-retake'));
  video.addEventListener('loadeddata', () => popup.render());
  el('cameraDevice')?.addEventListener('change', () => {
    if (popup.active === 'photo' && preview) {
      release();
      void startPreview().catch((error) => popup.status(error.message));
    }
  });
  const api = {
    open: (ticket) => popup.open('photo', ticket),
    capture,
    cancel: () => popup.close(),
    catalog: popup.catalog,
    get active() {
      return popup.active === 'photo';
    },
    get result() {
      return result;
    },
  };
  window.HlasPhotoCamera = api;
  popup.render();
  window.dispatchEvent(new window.Event('hlas:local-commands-changed'));
  return api;
}

if (typeof window !== 'undefined') mountPhotoCamera(document, window);
