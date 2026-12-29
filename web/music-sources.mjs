import { MusicInput } from './music-input.mjs';
import { NativeMusicInput } from './music-native.mjs';

// Browser inputs and registered native providers share start/sample/stop.
// Native provider IDs come from the server; adding Linux needs no new UI branch.
export class MusicSources {
  constructor(environment = globalThis) {
    this.environment = environment;
    this.browser = new MusicInput(environment);
    this.native = new NativeMusicInput(environment);
    this.input = null;
  }
  get running() {
    return !!this.input?.running;
  }
  catalog() {
    return this.native.catalog();
  }
  start(source, options) {
    this.stop();
    const output = this.environment.HlasHeadset?.windowsOutput;
    if (
      source === 'windows-loopback' &&
      output &&
      (!options?.outputId || options.outputId === output.id)
    ) {
      this.input = this.browser;
      return this.browser.attachNode(output.node.context, output.node, 'headset');
    }
    this.input =
      source === 'local-player'
        ? this.environment.HlasMusicPlayer.createInput()
        : ['microphone', 'shared'].includes(source)
          ? this.browser
          : this.native;
    return this.input.start(source, options);
  }
  sample() {
    return this.input?.sample() || null;
  }
  stop() {
    this.input?.stop();
    this.input = null;
  }
}
