# Experiment: Mika ↔ ChatGPT

The goal is to decide whether ChatGPT can lead conversations using its connected services while local
Mika retains speech, the avatar, music analysis, and dancing. This is not an application rewrite.

## Conclusion and archival — November 17, 2026

The experiment succeeded technically. The user confirmed bidirectional delivery, local speech,
contextual follow-up questions, dancing during conversations, and a Google Calendar question
spoken directly to Mika. The calendar connected in ChatGPT supplied data without a separate Google integration in Mika.

This approach will not become Mika's main operating mode. Initial plugin, tunnel, client, and
permission setup is too complex for ordinary users. Another obstacle is opening and arming the
panel in the relevant conversation: tests repeatedly waited for pickup until the user called
`mika_open_probe` and enabled **Arm forwarding**.

The prototype, tests, and reproduction procedure below are retained for possible future reference.
This is neither an active development task nor the recommended startup path. Normal Mika uses its
existing ChatGPT API requests, sign-in, and local history and memory management.
Start it through `start.cmd` or `python -m mika.server --open`, without `--chatgpt-bridge-probe`.
Without that flag, the panel and `/probe/` endpoints are unavailable; the tunnel client is unnecessary.
Local tools and the tunnel profile may remain inactive. The remote tunnel and plugin are not automatically deleted.

Occasional personal-context transfer should use a manual workflow: ask ChatGPT for a reviewed summary
and insert it into Mika's local memory, replacing the original entry when updating it.
Automatic memory synchronization and importing the full history are not part of this outcome.

## Verification status

- Local state machine, HTTP/MCP transport, reply correlation, cancellation, expiry, and origin checks: covered by automated tests.
- Routing transcripts into the bridge, returning to normal mode, and dispatching replies once to speech: tested in [jsdom](https://github.com/jsdom/jsdom).
- Basic bidirectional round trip in ChatGPT on the web: confirmed by the user on November 17, 2026.
  The question “Kolik je šest krát sedm?” received “Šest krát sedm je čtyřicet dva.”;
  the screenshot showed the reply returned to Mika, and the user confirmed audible playback.
- The user also confirmed voice questions through local Mika, a correct contextual follow-up answer,
  direct speech through `mika_say`, and another speech request without adding the plugin again in the same conversation.
- With music playing, the user reported that Mika danced and answered a question.
- The user also confirmed reading Google Calendar in ChatGPT and audibly delivering the summary
  through Mika using `mika_say`. Mika had no separate Google connection for this test.
- The user subsequently also confirmed a calendar question spoken directly to Mika after arming the ChatGPT panel.
- The desktop client, lip synchronization, a hidden panel, and long-term reliability: not live-tested yet.

The browser and native-app control hosts were unavailable during preparation.
The user subsequently created a private tunnel, connected the plugin, and completed the first successful live test.

## Starting and connecting

1. Stop the normal Mika server and start it with the experimental flag:

   ```powershell
   .\.venv\Scripts\python.exe -m mika.server --chatgpt-bridge-probe --open
   ```

   This uses the normal port, settings, voices, and avatar without changing default configuration.
   It uses the application's normal local storage; it is not a separate data profile.
   The bridge retains test questions and answers only in memory until restart.
   Questions forwarded to ChatGPT follow that conversation's ChatGPT storage and data settings.

2. Connect **only the MCP endpoint** `http://127.0.0.1:<port>/probe/mcp` through
   [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels).
   This requires a `tunnel_id`, the tunnel client, and its runtime API key. Never paste the key into chat or the repository.
   For an HTTP profile, use this endpoint as `--mcp-server-url`, following current client help.
   The tunnel forwards MCP calls only; do not expose Mika's entire website through a public reverse proxy.

3. In ChatGPT Plugins, add a custom MCP server, select **Tunnel**, and choose your tunnel.
   Access is controlled by the private tunnel; this test MCP endpoint does not implement its own OAuth.
   Exact steps and availability depend on the account and surface:
   [official plugin connection guide](https://developers.openai.com/plugins/deploy/connect-chatgpt).

4. Select the plugin in a new test conversation and ask it to call `mika_open_probe`.
   After initialization, the panel displays actual host capabilities, which must include `message` and `serverTools`.
   Select **Arm forwarding**. Keep the panel open; this is not a background service.

5. In Mika's local panel, select **Enable bridge**, enter a question, and select **Send test question**.
   Then try the local microphone with automatic transcript submission enabled.
   Normal standalone-model question submission is blocked while the bridge is active.
   Local voice commands handled before transcript dispatch, including music and dance commands, stay local.

6. ChatGPT should receive the question with its identifier and call `mika_reply` with its answer and the same ID.
   Mika dispatches it to existing local speech synthesis. Check the installed selected voice and audio.
   The `delivered` state means the speech event was dispatched, not that audible playback was confirmed.

7. Speech initiated directly in ChatGPT uses a separate `mika_say` tool with a `text` argument.
   After updating the server, restart Mika with the same experimental flag, reload the local page,
   refresh the plugin's tool list in ChatGPT settings, and start a new test conversation with the plugin selected.
   Leave the tunnel client running. Enable the local bridge and ask text ChatGPT:
   “Call mika_say with the text: This is a direct test from ChatGPT.”
   This tool requires neither a preceding Mika question nor armed automatic panel forwarding.
   It will not replace a pending test question; complete or cancel that question first.
   The user confirmed a live test of this path and a follow-up speech request in the same conversation.

Mika's panel displays the source `mcp:mika_reply` or `mcp:mika_say` and the turn ID. Such an answer
entered through an MCP tool; normal `/api/chat/send` returns HTTP 409 while the bridge is enabled.
A normal ChatGPT text response or a statement such as “Passing this to Mika” does not itself invoke a tool.
Plugin use in native ChatGPT voice mode needs separate verification; speaking directly to Mika uses
her own transcription and follows a different path.

## Desktop and web measurements

| Test | Success condition | Live result so far |
| --- | --- | --- |
| Basic round trip and local speech | The ChatGPT answer returns to Mika and is audible | User-confirmed on November 17, 2026 |
| Typed question | The question appears in ChatGPT and the answer returns to Mika | Unverified |
| Voice question | A local transcript triggers a reply without manual confirmation for every question | User-confirmed with the panel armed |
| Two follow-up questions | ChatGPT preserves context within the same conversation | User-confirmed |
| Speech and avatar | Local speech is audible and lip synchronization works | Unverified |
| Music and dancing | Mika dances to music and answers a question | User-confirmed; detailed transitions and long-running behavior unverified |
| Hidden panel / window | Record whether the flow continues and what stops it | Unverified |
| Cancellation / late reply | Cancelled or expired replies are not played | Unverified |
| Google Calendar | ChatGPT uses its own connected calendar and forwards the result to Mika | User-confirmed for a ChatGPT question through `mika_say` and direct voice input to Mika with the panel armed |

Start with a non-private question, such as a simple calculation. Add Calendar only after transport is verified.
Record the surface, required clicks, latency, and specific errors under `logs/`.
Polling the panel does not itself call the model; a forwarded question is a normal ChatGPT request.

## Limitations and rollback

- One server supports one pending test round trip; do not test desktop and web concurrently.
- Replies must arrive within 180 seconds. Failed forwarding is not retried automatically.
- The plugin does not intercept every ChatGPT answer or voice-mode audio. It only receives explicit `mika_reply` and `mika_say` calls.
- Automatic forwarding requires an open, armed panel. Background behavior needs live verification.
- The test MCP endpoint exposes no general file, shell, or Google-account access.
- Select **Disable bridge**, disarm and close the ChatGPT panel. Restart the server without the flag to remove all probe endpoints.

If every question requires manual confirmation, the panel cannot remain available reliably, or latency is
unsuitable for voice conversations, this approach fails the intended use case. Standalone Mika remains available.

## Automated checks

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_bridge_probe -v
node tests/test_bridge_probe.cjs
```

Save captured output under `logs/`. Tests do not require an account, a model, or a Google connection.
