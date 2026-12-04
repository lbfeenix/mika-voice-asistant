# Home Assistant and local tools

[Documentation index](../README.md)

## Local tool diagnostic (Home Assistant preparation)

Run from the project root:

```powershell
.\.venv\Scripts\python.exe scripts/check_local_tools.py --live
```

The diagnostic uses the saved **Sign in with ChatGPT** connection and subscription limits for up to three
synthetic requests. It selects the saved `chatModel`, or the first available model if none is saved;
`--model MODEL_ID` overrides this. Finish any active Mika response before running it. Credentials use
the existing Windows protection and normal token renewal; they are never printed.

It checks a real call to a namespaced test thermometer, validates the tool name and empty arguments,
returns a synthetic temperature and fresh random receipt, and checks both in the model's answer.
It also checks a general question without tool use. Unknown tools, incomplete responses, or invented
success fail the diagnostic. Only the model and check results are printed. No chat history, profile,
attachments, or HA data are sent; no conversation is saved and settings are not changed.

Success confirms function-tool execution for the tested account/model, not an actual HA connection.
The local MCP integration described below uses this client-executed function mechanism.

The sign-in route supports namespaced function/custom tools, but not hosted MCP/connectors:
[official limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).
Offline tests: `python -m unittest tests.test_local_tools_probe -v`.
Live verification on November 7, 2026 with `gpt-6.1-sol`: all three checks passed; HA was not contacted.

## Home Assistant over local MCP

Mika includes a local Streamable HTTP MCP client. The model chooses home tools during ordinary typed or
voice conversations; no special phrase or home mode is required. General questions can be answered without
tools. This does not require a ChatGPT plugin, public HA address, OpenAI tunnel, or separate OpenAI API key.
The computer running Mika must reach HA over LAN or Tailscale. Speech recognition and synthesis remain local.
With ChatGPT, OpenAI processes tool definitions, arguments and returned home data. With a local Ollama
model, these data are processed locally. Both use the same connection in **Home Assistant** settings.
For Ollama, choose a local model whose `ollama show <model>` lists the `tools` capability.

1. Enable the official **Model Context Protocol** integration in HA and expose the intended devices to Assist.
2. In your HA user profile, create a **long-lived access token** for a user with access to those devices.
3. Restart Mika after updating dependencies (`.\.venv\Scripts\python.exe -m pip install -r requirements.txt`),
   reload the page, and open **Settings → Home Assistant** on the conversation page. Enter your actual HA base address (including the port when needed) and the token.
4. Select **Enable Home Assistant tools in conversations**, then **Save connection** and **Test connection**.
   Testing initializes MCP and lists tools; it does not operate a device. Save edits before testing again.
5. Ask for a temperature first, then try one light and a follow-up such as “Dim it to half brightness.”
   Actual capabilities depend on the tools and devices HA exposes. Ambiguous requests should prompt a question.

The address is normalized to `/api/mcp/assist`; broader administrator tool sets are not supported here.
HA must support this endpoint. Authentication is a bearer token, not OAuth. HTTP JSON and SSE responses,
session headers, protocol negotiation, and paginated tool catalogs are supported. Legacy HTTP+SSE endpoints
are not. The token is stored in `.local/home-assistant.dpapi`, protected for the current Windows user,
excluded from application backups and Git, and never returned to the browser or model. An empty token field
keeps the saved token; changing the address requires a new token. Remove connection deletes the stored file.
After restoring a data backup or moving computers, configure the connection again.

Settings apply to the next question. Home commands can execute immediately, including commands sent
automatically by voice mode. **Stop all** prevents subsequent tool calls but cannot undo an action already
submitted. A failed or interrupted action may have completed: inspect the device before retrying.
The client does not retry failed actions. It validates tool names and JSON Schema arguments, limits each
answer to six model rounds and twelve calls, and refuses redirects. If discovery fails, general conversation
remains available and the model is told that home access is unavailable.

MCP sessions and tool catalogs are prepared in the background at server startup and after connection settings
are saved or tested. Questions reuse the prepared session without waiting for discovery. While a connection
is still being prepared or is unavailable, general chat proceeds immediately with home tools marked unavailable;
home commands are not queued for later execution. Ask again once the connection is ready.
Catalogs refresh in the background after five minutes when another question arrives. Failed discovery has a
five-second retry backoff; a subsequent question starts another background attempt. Connection changes discard
the cached session. A failed turn discards its session without replaying any device action. Saving or testing the
connection forces a fresh background discovery. Device states and tool results are never cached.

With ChatGPT and home tools available, text explicitly labelled `final_answer` by the model streams immediately,
unless that model round has already requested a home tool. Intermediate `commentary` messages are hidden
and excluded from the saved answer. Tool-round text remains buffered until the tools finish and the model
produces its final response. Models that omit message phases keep the buffered behavior. Cancellation and
terminal-success checks still apply; a home call arriving after streamed final text is rejected without execution.

Read-only lookup errors are returned to the model so it can explain a missing entity or correct a filter;
errors from device-changing tools still stop the answer without retrying. ChatGPT also accepts completed message items and final
text events when text deltas are absent. An empty ChatGPT answer permits one bounded
continuation; after a home tool has run, that continuation disables tools and only composes the final reply.

A local Ollama model with tool support first selects a tool from the combined catalog of Home Assistant
and available Mika actions. For selection, it receives the current question and a short context. For
lights in a room, it sets `area` to the base form of the room name and `domain` to `light`.
With tools available, Ollama passes text on after a completed round without tool calls. Tool preambles
are not spoken as completed actions. Tool exchanges and reasoning remain within the current answer.
Saved history contains the final answer. Follow-ups use that text and can query current home state again.

Verification: `python -m unittest tests.test_home_assistant -v` and `node tests/test_home_assistant_ui.cjs`.
Automated tests use a local simulated MCP server; a real HA connection still needs the user's address/token.
On November 7, 2026, the production tool loop was also verified with the real `gpt-6.1-sol` model and
a local SSE MCP simulator: exactly one simulated light command and a final answer succeeded, without contacting HA.
[Official HA MCP documentation](https://www.home-assistant.io/integrations/mcp_server/).
