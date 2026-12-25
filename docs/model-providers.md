# ChatGPT, Ollama and web search

[Documentation index](../README.md)

## Selecting a provider and model

In **Settings → AI model and chat (LLM)**, choose **Ollama** or **ChatGPT**, then select a model.
For [Ollama](https://github.com/ollama/ollama), Mika loads conversation models from the running service at `127.0.0.1:11434`.
Click **Refresh models** after installing or removing a model. A cloud icon identifies any cloud
models offered by Ollama. Each provider remembers its model selection. ChatGPT is the default provider.

ChatGPT and Ollama cloud models are available after adult confirmation in [Privacy and online services](privacy.md). Automatic background requests using the ChatGPT plan require separate consent. Local Ollama models do not require this consent.

Mika sends `think: false` with every Ollama request. Set **Ollama GPU layers** under **AI model and chat (LLM)**.
The default `0` runs local models on the CPU, `-1` lets Ollama choose, and positive values limit the
number of GPU layers. Mika requests thinking off for translations, summaries and rounds after tool calls
as well. For models where thinking cannot be disabled, Ollama uses its lowest available level. Ollama Cloud
determines the hardware for cloud models.

Use **Ollama model retention** to set how long local models stay in memory after a request.
A value of 0 unloads the model immediately. Keeping the model loaded longer can speed up
follow-up requests. The default option follows the Ollama server setting, normally five minutes.

While a response is being generated, the chat temporarily displays request progress and any Ollama
`thinking` output. **Ollama tools** shows the tools offered to the model and the tools it requested.
This status clears on completion, error or cancellation. When Home Assistant tools are available to a
local Ollama model, the model first receives the current tool catalog and a short context. It returns
a structured selection with the first tool and its arguments or an empty selection. Mika validates it
before execution. Ordinary conversation uses the available history. When selecting a reaction, the
model distinguishes a configured one-off action from a continuous mode such as dancing to music.
Generic Home Assistant power commands require a device name, or a room or floor with one device type.

Changing models continues the same saved conversation. The selected model receives the question
and available context according to the configured limits, including memory and profile data when enabled.
When you switch from local Ollama to ChatGPT or select an Ollama cloud model, Mika asks
whether to share context with the cloud. Declining keeps the previous model selected.
After the switch, Mika sends typed and spoken questions to the selected model in the same conversation.
With automatic transcript submission enabled, she sends voice questions even after a restart or
a failed request. The initial confirmation covers subsequent history sharing.

If a provider is unavailable, Mika displays an error and waits for you to choose.

Exact local commands and voice features work independently of the provider. Flexible local commands
require a model that supports tools. Ollama accepts documents processed as text and images when the
model supports vision. ChatGPT supports direct PDF attachments. Web search and Home Assistant work
with ChatGPT or a local Ollama model that supports tools.

**Save detailed LLM request logs** is off by default. Enabling it appends full questions, context,
attachments, instructions, tool calls, tool results and answers to `logs/llm-requests.jsonl`.
The log can contain sensitive data and survives turning the option off.

## Connecting ChatGPT and getting a first response

1. If an old server is running, stop it with Ctrl+C. Run `start.cmd` again and reload the page (Ctrl+F5 if needed).
2. In **ChatGPT response**, click **Continue with ChatGPT**.
3. Sign in yourself in the OpenAI window with your Plus account and review permissions for **Mika**.
   Besides sign-in, **ChatGPT subscription usage** must be allowed. No API key or credit purchase is required.
4. After redirecting back, the app loads models available to your account. Select one.
5. Type in **Your question** and click **Send question** or Ctrl+Enter.
6. The response streams in. The next question receives this conversation's history.
7. After voice transcription, text is copied into an empty question field. **Use latest transcript** also works.
   Edit it if needed; it is sent only when you click **Send question**.

The connection shares subscription limits rather than adding a separate allowance.
It cannot access existing ChatGPT chats or memory. See [Reminders](calendar-and-weather.md#reminders), [Home Assistant](home-assistant.md#home-assistant-over-local-mcp) and [Current information from the web](#current-information-from-the-web).
Models come from the account; no paid API key or alternative billing is used automatically.
Subscription usage can only be conclusively verified through user sign-in and the first real response.

**New conversation** creates a saved chat whose history survives restarting.
Changing accounts or signing out starts a new active chat; older local conversations are retained and are not
partitioned by OpenAI account. Unfinished/failed exchanges are archived but excluded from completed model history.
See [Storage, backups and conversation management](conversation.md#storage-backups-and-conversation-management).

## Stored sign-in data

Connections, including this installation's stable ID, accounts and refresh tokens, live in
`.local/connections.dpapi`, encrypted by Windows DPAPI for the current Windows user.
The `.gitignore` file excludes `.local` from Git. The server keeps this directory private.
Access and refresh tokens are not sent to frontend JavaScript,
saved in localStorage or written to logs. The file is not freely portable to other users or computers; do not share it.
Select individual saved accounts/workspaces before signing in again; their registrations and tokens are separate.
**Sign out** attempts to revoke the refreshable session at OpenAI and clears local tokens.
If network sign-out fails, the app reports it; disconnect the application in ChatGPT settings if needed.

## Current information from the web

For **ChatGPT**, **Allow web search for current information** is enabled by default in
**Settings → AI model and chat (LLM)** and saved with other settings. For a new question, the app passes
`web_search` to the model, which decides whether to use it. Instructions request searches for current information
such as weather, news, prices and opening hours. Current local date/time is included in context.
Weather questions need a town or city.

**Searching the web…** appears during a search. When the service returns citation data, Mika shows
clickable links in the **Sources** list below the reply. Text appears as it arrives. If streaming
read-aloud is enabled, playback can start while the reply is still being written. Sources are added
as they arrive. If the model inserts a link in the reply text, Mika may briefly withhold the text
from that link onward so it can remove the duplicate when the citation data arrives.
Web search runs at OpenAI through the same connection/subscription. The app creates no additional paid service
and does not use an API key as fallback billing. It was verified with a real request through the connected account
and `gpt-6.1-sol`. Other models' support and limits may differ. Tool rejection produces an error instead of silently
returning an unverified answer. Disable the option for ordinary conversation without search.

Tool usage: [official OpenAI documentation](https://developers.openai.com/api/docs/guides/tools-web-search).

For **Ollama**, search is off by default. In the same settings section, choose a local model with
the `tools` capability and select a provider under **Web search**. Click **Save web search settings**.
ChatGPT has its own independent toggle.

- **DDGS** selects a search engine automatically and works without an account or API key. Choose
  **Automatic (conversation language)** for Czechia in Czech conversations and worldwide in English,
  or select **Czechia** or **Worldwide** explicitly. Running `setup.cmd` installs the package.
  [DDGS documentation](https://pypi.org/project/ddgs/).
- **None (disabled)** disables the web tool for the local model.
- **Ollama Web Search** requires an [Ollama API key](https://ollama.com/settings/keys) that Mika
  protects using your Windows account. The service may require credits or a subscription. On
  November 27, 2026, an account without credits received HTTP 402.
  [Ollama Web Search documentation](https://docs.ollama.com/capabilities/web-search).

Mika sends a short query generated by the model and returns up to five results for the model to
process locally. Mika displays search progress and adds links to the **Sources** list below the
reply, including in chat history.
If search fails, Mika shows the reason next to the question.

The user confirmed that DDGS worked during ordinary use. A live check returned links to the Czech
Hydrometeorological Institute and Prague Zoo. To try it, ask “Search the web for today's opening
hours at Prague Zoo and give me a source link.” After a successful search, the answer shows a
source list. [SearXNG](../FUTURE_WORK.md#-searxng-as-an-additional-web-search-provider) is another
potential provider.

### Last30days: recent public discussions

Install the optional [Last30days](https://github.com/mvanhorn/last30days-skill) research tool from Mika’s project directory.

```powershell
.\.venv\Scripts\python.exe scripts/install_visual_tools.py research
```

Turn on **Enable Last30days research** under **Settings → AI model and chat (LLM)**.
Allow online services and select a model that supports tools. Mika chooses a time range of
1 to 90 days, research depth and public sources based on your question. The tool runs in local
Python and returns structured results for the selected model to summarize. Four sources work
without signing in.

- **DEV Community** collects developer articles and discussions.
- **GitHub** covers public software projects, releases and discussions.
- **Hacker News** covers technology news and comments.
- **Polymarket** reflects expectations through prediction market prices.

To add two more free sources, run this from Mika’s project directory.

```powershell
.\.venv\Scripts\python.exe scripts/install_visual_tools.py research-extras
```

The installer downloads a verified portable Go runtime for Windows x64 and builds pinned
command-line tools in `.local/last30days-tools/`. Mika automatically offers them to the model
and leaves the system PATH intact.

- **arXiv** covers academic publications, especially research and technology. Mika sends requests
  sequentially at least three seconds apart under the [API terms](https://info.arxiv.org/help/api/tou.html).
- **News RSS** retrieves current stories from Google News and Bing News independently of the local RSS library.

Under **Bluesky (optional)**, enter your handle and a dedicated [Bluesky app password](https://bsky.app/settings/app-passwords)
for Mika with private message access disabled. Mika encrypts these credentials using Windows
DPAPI and passes them only to the local research process when using Bluesky. Edit or remove
the connection at any time. Removing it also removes the source from the model’s choices.

In combined research mode, Last30days selects sources by topic and depth. Quick searches may
use a subset. Mika can supplement discussions with regular web search when enabled to verify
facts. Links appear beside the answer. Polymarket estimates reflect market participants’ expectations.

Research runs without browser cookies, private files or external paid speech synthesis.
Mika uses optional Bluesky credentials only for its API. External sources receive the public
search query. The results identify unavailable sources. An outage can leave relevant discussions out of the results. Dedicated searches for jobs, patents, financial data and local
documents are disabled, as is the prompt to star the upstream repository. Stopping a reply
also ends the research process. Use research independently or ask Mika to open the world map
at a place she describes in a follow-up.

Mika downloads Last30days directly from upstream into `.local/last30days`. Version 5.1.2
uses the MIT license. Its Python engine declares no external runtime dependencies. Discussions
remain subject to each service’s terms and their authors’ copyright. Mika links to original
posts and summarizes them. Free service availability depends on provider limits and terms.
See the [Last30days license](https://github.com/mvanhorn/last30days-skill/blob/d95277f2d684b4004383158cd71772e82dfd5cdb/LICENSE).

Direct automated collection from Reddit is disabled. Reddit requires approval and stopped
accepting new public Data API applications on October 31, 2026. Mika offers only approved
access methods. The integration disables automated web research adapters for Digg and YouTube
because of their terms. Permission to query Techmeme’s web archive automatically remains
unconfirmed, so Mika uses Hacker News and News RSS for current technology news. Your selected
web search provider remains available for regular searches. See the [Reddit Responsible Builder
Policy](https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy), [Data API changes](https://support.reddithelp.com/hc/en-us/articles/54353370049684-Changelog-October-8-2026), [Digg terms](https://digg.com/tos) and [YouTube terms](https://www.youtube.com/t/terms).
