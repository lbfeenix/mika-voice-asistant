import expressions from './expressions.js';

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const { parts, mappings } = JSON.parse(input);
process.stdout.write(JSON.stringify(parts.map((part) => expressions.parse(part, mappings))));
