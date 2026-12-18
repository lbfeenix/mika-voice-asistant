// Incremental speech boundaries over cumulative LLM snapshots.
class SpeechChunks {
  constructor(maxChars = 320, minClauseChars = 24, splitClauses = true) {
    this.splitClauses = splitClauses;
    this.maxChars = maxChars;
    this.minClauseChars = minClauseChars;
    this.text = '';
    this.offset = 0;
    this.finished = false;
    this.scopes = [];
  }
  static *codeBlocks(text, offset = 0) {
    const opening = /^[ ]{0,3}(?:`{3,}(?=[^`\r\n]*\r?$)|~{3,})/gm;
    opening.lastIndex = offset;
    let match;
    while ((match = opening.exec(text))) {
      const marker = match[0].trimStart();
      const firstLineEnd = text.indexOf('\n', opening.lastIndex);
      const closing = new RegExp(`^[ \\t]{0,3}${marker[0]}{${marker.length},}[ \\t]*\\r?$`, 'gm');
      closing.lastIndex = firstLineEnd + 1;
      const close = firstLineEnd === -1 ? null : closing.exec(text);
      const end = close ? closing.lastIndex : text.length;
      const body =
        firstLineEnd === -1 ? '' : text.slice(firstLineEnd + 1, close?.index).replace(/\r?\n$/, '');
      yield { start: match.index, end, line: /[\r\n]/.test(body) ? '' : body.trim() };
      opening.lastIndex = end;
    }
  }
  static clean(text, forSynthesis = false) {
    const parts = [];
    let offset = 0;
    for (const { start, end, line } of SpeechChunks.codeBlocks(text)) {
      parts.push(SpeechChunks.cleanProse(text.slice(offset, start), forSynthesis));
      if (line) parts.push(forSynthesis ? `\n${text.slice(start, end)}\n` : line);
      offset = end;
    }
    parts.push(SpeechChunks.cleanProse(text.slice(offset), forSynthesis));
    return parts.filter(Boolean).join(' ').trim();
  }
  static cleanProse(text, forSynthesis) {
    text = SpeechChunks.markdownLinks(text).replace(/<(https?:\/\/[^\s<>]+)>/gi, '$1');
    const ranges = SpeechChunks.urlRanges(text);
    for (const { start, end, host } of ranges.reverse()) {
      // Mark the hostname as a URL for the server, including filename-like hosts.
      const replacement = host && forSynthesis ? `https://${host}` : host || ' ';
      text = text.slice(0, start) + replacement + text.slice(end);
    }
    return text
      .replace(/<\s*>/g, ' ')
      .replace(/<\/?[A-Za-z][\w:-]*(?:\s(?:"[^"]*"|'[^']*'|[^"'<>])*)?\/?>|<!--[\s\S]*?-->/g, ' ')
      .replace(/^[ \t]*[-|: ]{3,}$/gm, ' ')
      .replace(/^[ \t]*(?:#{1,6}\s+|>(?!\s*=?\s*[+−-]?\d)\s*|[-*+]\s+)/gm, '')
      .replace(/(\d)\s*\*(?=\s*[+−-]?\d)/g, '$1 × ')
      .replace(/[*_`|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  static markdownLinks(text) {
    const pattern = /(!?)\[([^\]\n]*)\]\(/g;
    let result = '',
      offset = 0,
      match;
    while ((match = pattern.exec(text))) {
      result += text.slice(offset, match.index) + (match[1] ? ' ' : match[2]);
      let depth = 1,
        end = pattern.lastIndex;
      for (; end < text.length && depth; end++) {
        if (text[end] === '\\') {
          end++;
          continue;
        }
        if (text[end] === '(') depth++;
        else if (text[end] === ')') depth--;
      }
      offset = Math.min(end, text.length);
      pattern.lastIndex = offset;
    }
    return result + text.slice(offset);
  }
  static urlRanges(text) {
    const pattern =
      /(?:https?:\/\/|www\.)[^\s<>"'“”‘’„‚«»]+|(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]+|[\p{L}]{2,63})(?![\p{L}\p{N}_-])(?::\d+)?(?:[/?#][^\s<>"'“”‘’„‚«»]*)?/giu;
    const ranges = [];
    let match;
    while ((match = pattern.exec(text))) {
      if (/[\p{L}\p{N}_@/\\]/u.test(text[match.index - 1] || '')) continue;
      const value = match[0],
        explicit = /^(?:https?:\/\/|www\.)/i.test(value);
      // Bare domains and filenames are ambiguous. Keep ordinary filenames
      // unless a scheme, www prefix, port or URL path makes the intent clear.
      if (
        !explicit &&
        !/[/?#:]/.test(value) &&
        /\.(?:py|js|mjs|cjs|ts|tsx|jsx|json|md|txt|csv|wav|mp3|pdf|docx|xlsx|pptx|onnx|vrm|vrma|html|css|xml|exe|cmd|ps1|log|yaml|yml|toml|ini)$/i.test(
          value,
        )
      )
        continue;
      const balance = { ')': 0, ']': 0, '}': 0 },
        opening = { '(': ')', '[': ']', '{': '}' };
      for (const char of value) {
        if (opening[char]) balance[opening[char]]--;
        else if (char in balance) balance[char]++;
      }
      let end = value.length;
      while (end) {
        const char = value[end - 1];
        if (/[.,;:!?…]/u.test(char)) end--;
        else if (balance[char] > 0) {
          balance[char]--;
          end--;
        } else break;
      }
      if (end) {
        const authority = value
          .slice(0, end)
          .replace(/^https?:\/\//i, '')
          .split(/[/?#]/, 1)[0];
        const host = authority
          .slice(authority.lastIndexOf('@') + 1)
          .match(/^(?:\[[a-f\d:.]+\]|[\p{L}\p{N}.-]+)/iu)?.[0]
          .replace(/\.+$/, '');
        ranges.push({ start: match.index, end: match.index + end, host });
      }
    }
    return ranges;
  }
  push(snapshot, final = false) {
    if (this.finished) return [];
    if (!snapshot.startsWith(this.text)) {
      if (this.text.startsWith(snapshot)) return [];
      throw new Error(
        'The response text changed during speech. Try reading it manually when complete.',
      );
    }
    this.text = snapshot;
    const result = [];
    let inline = false,
      brackets = 0,
      linkDepth = 0;
    const scopes = this.scopes.slice();
    const base = this.offset,
      urls = SpeechChunks.urlRanges(snapshot.slice(base)).map((range) => ({
        start: range.start + base,
        end: range.end + base,
      }));
    let urlIndex = 0;
    const blocks = SpeechChunks.codeBlocks(snapshot, base);
    let block = blocks.next().value;
    const word = (char) => !!char && /[\p{L}\p{N}]/u.test(char);
    const escaped = (index) => {
      let count = 0;
      while (index > 0 && snapshot[--index] === '\\') count++;
      return count % 2 === 1;
    };
    const emit = (end) => {
      const raw = snapshot.slice(this.offset, end);
      const text = SpeechChunks.clean(raw);
      this.offset = end;
      if (/[\p{L}\p{N}]/u.test(text) || globalThis.AvatarExpressions?.parse(text).cues.length)
        result.push(SpeechChunks.clean(raw, true));
    };
    // Keep quote state at the emitted boundary, then rescan only the pending
    // suffix. Completed speech must not be scanned again on every LLM token.
    for (let i = this.offset; i < snapshot.length; i++) {
      if (i === this.offset) this.scopes = scopes.slice();
      while (block && block.end <= i) block = blocks.next().value;
      if (block && block.start <= i) {
        i = block.end - 1;
        continue;
      }
      const char = snapshot[i];
      if (char === '`') {
        inline = !inline;
        continue;
      }
      if (inline) continue;
      if (linkDepth) {
        if (char === '(') linkDepth++;
        if (char === ')') linkDepth--;
        continue;
      }
      if (char === '(' && snapshot[i - 1] === ']') {
        linkDepth = 1;
        continue;
      }
      if (char === '[') brackets++;
      if (char === ']') brackets = Math.max(0, brackets - 1);
      if (brackets) continue;
      if (char === '<' && /[\p{L}/!]/u.test(snapshot[i + 1] || '')) {
        let quote = '';
        for (i++; i < snapshot.length; i++) {
          const current = snapshot[i];
          if (quote) {
            if (current === quote) quote = '';
          } else if (current === '"' || current === "'") quote = current;
          else if (current === '>') break;
        }
        continue;
      }
      while (urlIndex < urls.length && urls[urlIndex].end <= i) urlIndex++;
      if (urls[urlIndex]?.start === i) {
        i = urls[urlIndex].end - 1;
        continue;
      }
      let closing = false;
      if (this.splitClauses && !escaped(i)) {
        const apostrophe =
          (char === "'" || char === '’') && word(snapshot[i - 1]) && word(snapshot[i + 1]);
        if (!apostrophe) {
          if (scopes.at(-1) === char) {
            scopes.pop();
            closing = true;
          } else {
            const close = {
              '(': ')',
              '„': '“',
              '“': '”',
              '«': '»',
              '‚': '‘',
              '‘': '’',
              '"': '"',
              "'": "'",
            }[char];
            if (close && (char === '(' || !word(snapshot[i - 1]))) {
              if (i > this.offset) {
                emit(i);
                this.scopes = scopes.slice();
              }
              scopes.push(close);
            }
          }
        }
      }
      if (i < this.offset) continue;
      const sentence = /[.!?…]/u.test(char);
      const clause = this.splitClauses && /[,;:]/u.test(char);
      const numericLeft = /\d\.?(?:\s*[\p{L}µμ°/%²³^·]+)*\s*$/u.test(
        snapshot.slice(this.offset, i),
      );
      const numericRight = snapshot.slice(i + 1).trimStart();
      if (/[–—-]/u.test(char) && numericLeft && !final && /^[+−-]?$/u.test(numericRight)) continue;
      const numericDash = numericLeft && /^[+−-]?\d/u.test(numericRight);
      const dash =
        this.splitClauses &&
        !numericDash &&
        ((/[–—]/u.test(char) &&
          !(/\d/u.test(snapshot[i - 1] || '') && /\d/u.test(snapshot[i + 1] || ''))) ||
          (char === '-' && /\s/u.test(snapshot[i - 1] || '') && /\s/u.test(snapshot[i + 1] || '')));
      if (sentence || clause || dash || closing) {
        let end = i + 1;
        while (end < snapshot.length && /[.!?…,;:"'“”‘’»\)\]]/u.test(snapshot[end])) end++;
        if (end === snapshot.length && !final) continue;
        if (end < snapshot.length && !/\s/u.test(snapshot[end]) && !dash && !closing) continue;
        if (char === '.' && end === i + 1) {
          const prefix = snapshot.slice(this.offset, i + 1);
          const token = (prefix.match(/([\p{L}\p{N}.]+)\.$/u)?.[1] || '').toLocaleLowerCase('cs');
          if (
            /^(?:např|tzn|tj|atd|apod|resp|př|č|str|odst|ing|mgr|dr|ph\.d|bc|mudr|prof|doc|sv|ul|hod|min|mil|tis|cca|mr|mrs|ms|sr|jr|st|vs|etc|e\.g|i\.e)$/u.test(
              token,
            ) ||
            /^\d+$/u.test(token) ||
            /^[\p{L}]$/u.test(token)
          )
            continue;
        }
        if (
          (clause || dash) &&
          SpeechChunks.clean(snapshot.slice(this.offset, end)).length < this.minClauseChars
        )
          continue;
        emit(end);
      } else if (i - this.offset >= this.maxChars && /\s/u.test(char)) emit(i + 1);
    }
    if (this.offset === snapshot.length) this.scopes = scopes.slice();
    if (final) {
      emit(snapshot.length);
      this.finished = true;
    }
    return result;
  }
}
if (typeof module !== 'undefined') module.exports = SpeechChunks;
