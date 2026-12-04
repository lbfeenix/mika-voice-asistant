// Local renderer only: raw model text remains the source for storage and TTS.
import MarkdownIt from 'markdown-it';

function safeLink(value, baseUrl) {
  try {
    const url = new URL(value, baseUrl);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function parser(preset, documentation = false) {
  const md = new MarkdownIt(preset, {
    html: false,
    linkify: false,
    typographer: false,
    maxNesting: 32,
  });
  md.validateLink = (value) => safeLink(value, documentation ? 'http://localhost' : undefined);
  const open =
    md.renderer.rules.link_open ||
    ((tokens, index, options, env, self) => self.renderToken(tokens, index, options));
  md.renderer.rules.link_open = (tokens, index, options, env, self) => {
    if (documentation) {
      const href = tokens[index].attrGet('href');
      tokens[index].attrSet('href', new URL(href, env.baseUrl).href);
    }
    tokens[index].attrSet('target', '_blank');
    tokens[index].attrSet('rel', 'noopener noreferrer');
    return open(tokens, index, options, env, self);
  };
  // Do not fetch arbitrary remote images embedded in model/web text. Actual
  // generated files and input images keep their explicit attachment links.
  md.renderer.rules.image = (tokens, index) => md.utils.escapeHtml(tokens[index].content);
  return md;
}

const parsers = {
  documentation: parser('default', true),
  markdown: parser('commonmark'),
  'markdown-extended': parser('default'),
};
window.HlasMarkdown = {
  render(container, text, mode, baseUrl) {
    const md = parsers[mode];
    container.classList.toggle('markdown-content', !!md);
    if (md) container.innerHTML = md.render(text, { baseUrl });
    else container.textContent = text;
  },
};
