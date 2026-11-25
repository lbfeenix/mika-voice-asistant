// Native writes also work when the user keeps another application focused.
function registerClipboard(ipcMain, trusted, { clipboard, ClipboardItem, nativeImage }) {
  ipcMain.handle('mika:clipboard-write', async (event, payload) => {
    if (!trusted(event)) throw Error('Untrusted clipboard command.');
    if (!payload || typeof payload !== 'object') throw Error('Invalid clipboard content.');
    if (payload.type === 'text' && typeof payload.text === 'string') {
      if (payload.text.length > 4_000_000) throw Error('The text is too large for the clipboard.');
      await clipboard.writeText(payload.text);
      return true;
    }
    if (payload.type === 'image/png' && payload.data instanceof Uint8Array) {
      const bytes = Buffer.from(payload.data);
      if (
        bytes.length > 64 * 1024 * 1024 ||
        bytes.length < 8 ||
        !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      )
        throw Error('Invalid clipboard image.');
      const image = nativeImage.createFromBuffer(bytes);
      if (image.isEmpty()) throw Error('Invalid clipboard image.');
      await clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([image.toPNG()], { type: 'image/png' }) }),
      ]);
      return true;
    }
    throw Error('Unsupported clipboard content.');
  });
}

module.exports = { registerClipboard };
