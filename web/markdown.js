// Local renderer only: raw model text remains the source for storage and TTS.
import MarkdownIt from 'markdown-it';

function safeLink(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function parser(preset) {
  const md = new MarkdownIt(preset, {
    html: false,
    linkify: false,
    typographer: false,
    maxNesting: 32,
  });
  md.validateLink = safeLink;
  const open =
    md.renderer.rules.link_open ||
    ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
  md.renderer.rules.link_open = (tokens, index, options, env, self) => {
    tokens[index].attrSet('target', '_blank');
    tokens[index].attrSet('rel', 'noopener noreferrer');
    return open(tokens, index, options, env, self);
  };
  // Do not fetch arbitrary remote images embedded in model/web text. Actual
  // generated files and input images keep their explicit attachment links.
  md.renderer.rules.image = (tokens, index) => md.utils.escapeHtml(tokens[index].content);
  return md;
}

const parsers = { markdown: parser('commonmark'), 'markdown-extended': parser('default') };
window.HlasMarkdown = {
  render(container, text, mode) {
    const md = parsers[mode];
    container.classList.toggle('markdown-content', !!md);
    if (md) container.innerHTML = md.render(text);
    else container.textContent = text;
  },
};
