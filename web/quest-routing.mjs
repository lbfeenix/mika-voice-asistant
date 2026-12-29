// Run on the PC so an unaddressed transcript never reaches the model or the headset.
import VoiceRouting from './voice-routing.js';
import { AnimationCommands } from './avatar-commands.mjs';
import buildChatRequest from './chat.js';
import staticLocation from './location.js';
import clock from './time.js';

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const {
  text,
  address,
  timeoutMs,
  active,
  language,
  definitions,
  previous,
  model,
  webSearch,
  staticLocation: place,
} = JSON.parse(input);
const enabled = definitions.filter((item) => item.enabled);
const event = (name) => enabled.find((item) => item.event === name);
const phrases = (name) => event(name)?.phrases[language].join('\n') ?? '';
const router = new VoiceRouting({
  address,
  wake: phrases('wake'),
  stop: phrases('stop'),
  timeoutMs,
});
const now = Date.now();
if (active) router.deadline = now + router.timeoutMs;
const route = router.route(text, now);
const result = { ...route, active: router.deadline > now };
if (route.kind === 'question') {
  const commands = new AnimationCommands({
    items: () =>
      enabled
        .filter((item) => item.event === 'custom')
        .map((item) => ({
          ...item,
          rules: { commands: item.phrases[language] },
        })),
  });
  commands.lastId = previous;
  const addressed =
    router.afterWake(text) !== null || VoiceRouting.afterPrefix(text, address) !== null;
  const matched =
    commands.match(route.text, { allowSimilar: addressed }) ||
    (language === 'cs' && commands.matchWithoutCzechPronouns(route.text));
  if (matched) result.id = matched.id;
  else {
    result.request = buildChatRequest({
      question: route.text,
      model,
      webSearch,
      location: model ? staticLocation(place) : null,
      clock: clock.capture(),
    });
  }
} else {
  result.id = event(route.kind)?.id;
}
process.stdout.write(JSON.stringify(result));
