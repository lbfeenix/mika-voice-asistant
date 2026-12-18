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

function taskLists(md) {
  md.core.ruler.before('inline', 'task_lists', (state) => {
    const tokens = state.tokens;
    for (let index = 2; index < tokens.length; index++) {
      const inline = tokens[index];
      const item = tokens[index - 2];
      if (
        inline.type !== 'inline' ||
        tokens[index - 1].type !== 'paragraph_open' ||
        item.type !== 'list_item_open'
      )
        continue;
      const marker = /^ *\[([xX]|[^\S\r\n])\](?:\s+|$)/.exec(inline.content);
      if (!marker) continue;

      item.attrJoin('class', 'markdown-task-item');
      inline.content = inline.content.slice(marker[0].length);
      const checkbox = new state.Token('task_checkbox', 'input', 0);
      checkbox.attrSet('type', 'checkbox');
      checkbox.attrSet('disabled', '');
      if (marker[1].trim()) checkbox.attrSet('checked', '');
      inline.children.push(checkbox);
    }
  });
  md.renderer.rules.task_checkbox = (tokens, index, options, env, renderer) =>
    renderer.renderToken(tokens, index, options) + ' ';
}

function parser(preset, { documentation = false, extended = false } = {}) {
  const md = new MarkdownIt(preset, {
    html: false,
    linkify: extended,
    typographer: false,
    maxNesting: 32,
  });
  md.validateLink = (value) => safeLink(value, documentation ? 'http://localhost' : undefined);
  if (extended) {
    md.use(taskLists);
    // Match credentials as part of the URL so validateLink rejects the complete link.
    md.linkify.set({ fuzzyLink: true, urlAuth: true });
    // Limit automatic links to explicit web URLs and bare www addresses.
    const match = md.linkify.match.bind(md.linkify);
    md.linkify.match = (text) =>
      (match(text) ?? []).filter(({ schema, raw }) =>
        schema ? /^https?:$/.test(schema) : /^www\./i.test(raw),
      );
  }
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
  documentation: parser('default', { documentation: true, extended: true }),
  markdown: parser('commonmark'),
  'markdown-extended': parser('default', { extended: true }),
};
window.HlasMarkdown = {
  render(container, text, mode, baseUrl) {
    const md = parsers[mode];
    container.classList.toggle('markdown-content', !!md);
    if (md) container.innerHTML = md.render(text, { baseUrl });
    else container.textContent = text;
  },
};
