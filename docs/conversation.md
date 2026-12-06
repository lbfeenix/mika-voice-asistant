# Conversations, memory and attachments

[Documentation index](../README.md)

## Response formatting

Under **My profile → Response formatting**, choose:

- **Plain text**: display original markup without interpreting it.
- **Markdown · CommonMark**: bold, italics, headings, lists, quotations, links and code blocks.
- **Extended Markdown** (default): also tables and strikethrough. This is not a complete implementation of all GitHub extensions.

The server stores the choice as `responseFormat` for both screens and rerenders saved answers.
It only controls display, not LLM instructions, history or text passed to speech synthesis. User messages remain plain text.
Models may return different extensions or plain text; the app does not automatically identify their format.
LaTeX and other markup languages do not have dedicated renderers yet.

The app bundles [markdown-it](https://github.com/markdown-it/markdown-it) locally without a CDN.
Message HTML is not executed, Markdown images are not fetched, and clickable links must be HTTP/HTTPS without credentials.
Attachments retain separate links. Code and tables scroll horizontally.
After changing the renderer, run `npm.cmd run build:markdown`; licenses are in `web/vendor/markdown.LICENSE.txt`.

## Images and documents

Both screens offer **Attach an image or document**. Supported formats:

- PNG, JPEG and WebP as high-detail image inputs.
- PDF as file input, including pages with visual content.
- DOCX as locally extracted text without embedded images; use PDF for visual content.
- UTF-8 TXT, Markdown, CSV and JSON as text.

Default limits are four files per question, 5 MiB per file and 10 MiB total; these are configurable in Settings. Text attachments are additionally limited to
60,000 characters per file and 100,000 total. Remove attachments before sending if needed.
An empty question is allowed and receives a request to describe/summarize the files.
Automatically sent voice questions include the currently selected attachments.

Attachments are stored in `.local/files/YYYY/MM/` with UTC timestamps and random IDs in their names.
SQLite stores original names, relative paths, sizes, checksums and message associations.
They are saved with the question even if the answer later fails.
Click their names in history to download them. Reopening a conversation includes them for the model again
if the original exchange is still in context. By default, attachments in one context are limited to 20 MiB and 100,000 text characters; both budgets are configurable.
Backups include attachments. Deleting messages or a conversation is soft deletion and retains attachments; their live files are removed only by separately confirmed permanent cleanup. Older backups remain.
JSON/Markdown exports include metadata and names, not binary content; full restoration requires the backup and its `objects` folder.

Attachments are processed according to the capabilities of the selected provider and model.
ChatGPT supports direct PDF attachments. Provider errors appear in the conversation. No additional paid conversion or OCR service is used.
The database uses the current version 3 schema. Older database schemas are not converted automatically.

Verification: `python -m unittest tests.test_time_attachments tests.test_backend`; `node tests/test_attachments.cjs`.
API formats: [image inputs](https://developers.openai.com/api/docs/guides/images-vision),
[file inputs](https://developers.openai.com/api/docs/guides/file-inputs).

### Files created from responses

For example, ask: **Create a downloadable CSV with city and count columns and two example rows.**
ChatGPT prepares the content and the app saves it locally as TXT, MD, CSV or JSON.
A download link appears under the answer and remains available in history after restarting; the file is backed up.
The file block is replaced by its name in the bubble and is not read aloud. Source text remains in the stored message.
Up to four output files of 1 MiB each are allowed. Names, extensions and JSON validity are checked.
Code and commands from responses are not executed.

The current **Sign in with ChatGPT** connection does not support Image Generation or Code Interpreter tools.
This feature therefore does not generate images, PDF or DOCX, or retrieve files from ChatGPT's virtual environment.
It needs no additional paid API. See [connection limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations).

## Storage, backups and conversation management

Data always lives in `.local` in the project root, regardless of the working directory at launch:

```text
.local/
  config.json               shared settings and version
  conversations.sqlite3     conversations, messages, statuses, models, cited sources, reminders and notifications
  connections.dpapi         sign-in data encrypted for the current Windows user
  files/YYYY/MM/            input attachments and generated files
  backups/YYYY-MM-DD.zip    last 7 daily database/configuration/manifest snapshots
  backups/objects/          shared file copies indexed by SHA-256
  exports/                  manual JSON and Markdown exports
```

Shared settings load from the server before application controllers start. The original `hlas.settings.v1` storage is unused; the browser retains only its device preferences.
Configuration writes are atomic; corrupt JSON is not overwritten automatically.
Restart the server after manually editing configuration. Tokens do not belong in configuration or exports.

Use **Saved conversations** to select, open, rename or delete a chat and download JSON/Markdown.
**New conversation** creates another chat and leaves the previous one in the list.
Restarting restores the last selected chat without automatically reading old answers.
Clients of one installation share a single selected chat. The server rejects changing it while another tab is sending.

Questions are saved before the request starts. Partial text is checkpointed about every 0.8 seconds;
a hard crash may lose the last fraction of a second. On restart, unfinished messages become `interrupted`
and display **INCOMPLETE**. Interrupted and failed exchanges stay in the archive but are excluded from model context.
Local saving continues even when the OpenAI connection fails.

The archive no longer has the original 25-exchange limit. By default, the model receives up to the last 24 completed
exchanges within 100,000 characters plus the current question. Message and character limits are editable in
**Settings → Conversation, storage and performance**; context retains complete question/answer pairs,
and shortening it does not delete the archive. Older content remains stored and is summarized automatically when enabled.
Explicitly saved memories are also available; see below.
Remaining enhancements are tracked in [FUTURE_WORK.md](../FUTURE_WORK.md).

Today's backup is updated using the SQLite backup API at startup, after settings changes and when responses
finish or are interrupted. By default, the last seven dates on which backups were created are retained; retention is configurable.
**Back up now** updates today's backup manually. The daily ZIP contains the database, configuration and
file manifest with checksums. Attachment data is in `backups/objects/`; identical content is stored once
and removed only when no retained backup needs it.
**The ZIP alone is insufficient: retain the entire `objects` directory when copying backups.**
Deleting a chat does not remove existing exports or backups. Backups are not encrypted and include conversations
and attachments. Sign-in credentials are excluded; the DPAPI file is not portable to arbitrary users/computers.
Stop the server before copying `.local` to move an installation. Do not copy only the main file of a running
SQLite database: it may use `-wal` and `-shm` files. Moving the database alone also omits separately stored files.

First restore safely into a new, empty directory (replace the date with your backup name):

```powershell
.\.venv\Scripts\python.exe scripts/restore_backup.py .local/backups 2026-11-05.zip .local-restored
```

Restoration verifies checksums, database integrity and agreement with the file manifest, and refuses to overwrite
a nonempty target. To use restored data, stop the server, put the original `.local` aside and move the restored
directory into its place. Sign in again, or retain the original `connections.dpapi` for the same Windows user.
After a failed restore, choose another empty target. Restoration does not modify the original data.

Tests: `python -m unittest tests.test_storage tests.test_backend`; `node tests/test_settings_view.cjs`,
`node tests/test_library.cjs`, `node tests/test_boot.cjs`.

### Summaries and memories

The settings panel contains three permanently expanded boxes: **Summary of the selected saved conversation** (summary option, content, sources and rebuilding), **Topics and message history** (automatic assignment, opening history and nested collapsible **Topic organization** limits) and **Saved memories** (memory use, search, pagination and editing). The shared summary/memory refresh control sits above the boxes; original summary messages remain separately expandable.

When topic organization is enabled, background topic classification and summaries replace automatic summaries of individual conversations. The following automatic conversation-summary behavior applies when topic organization is disabled. Manually rebuilding an old summary remains available and uses an additional AI request.

**Settings → Summaries and memories** has two independent options, both enabled by default:
**Use automatic conversation summaries** and **Use saved memories across conversations**.
Disabling use does not delete saved data. A summary belongs to one conversation; memories are shared by this installation.

After a regular reply is saved, Mika updates the summary of older completed messages outside the
context window in the background once at least four unsummarized exchanges accumulate. Voice
playback can continue while the summary updates. A new question takes priority and cancels any update
in progress. The model gets the last saved summary if it falls outside the current context window.
Mika can retry the update after the next completed reply. Each automatic update covers up to 16
exchanges. Larger archives are processed gradually. Request sizes are bounded and long texts are
split without dropping their endings.
The prompt asks for concise points without repetition or routine greetings, targeting 1,000–1,500 characters for a substantial conversation and less for short material; this is model guidance, not a guaranteed length. A summary contains at most 6,000 characters, updates the previous version and retains source message IDs. Attachments and their contents are not loaded again for summarization.
The model receives the summary alongside recent exchanges. A zero recent-context limit disables summary generation and inclusion.
Increasing the recent context window must not include a summary that overlaps the same messages.

The panel shows the summary for the conversation selected in **Saved conversations**, its date, model and expandable original messages.
**Rebuild summary with selected model** processes the entire older portion again, including fewer than four exchanges.
Original messages are retained. A summary may be inaccurate; check it against its sources.
Generating a summary uses additional requests and counts against the connected account's limits.
If generation fails, Mika keeps the previous summary and displays a warning next to the corresponding reply.

Say or type **Mika, remember that I like astronomy** to save exactly `I like astronomy`,
without model inference or an LLM call; acknowledgment commits together with the saved memory.
The command also works without an address, or in Czech, for example **Miko, zapamatuj si, mám rád astronomii**.
It uses the current address and language profiles, ignores case and accents and must start the question.
It does not resolve references such as “remember this”: state the complete fact. Questions with attachments go to the normal model.
Voice commands still follow addressing and transcript-submission rules. The **Commands** overview also lists memory saving using the current language and configured prefixes. Editing happens in the panel; deletion is also available through a forgetting command, described below.

The panel supports adding, editing and deleting memories of 1,000 characters each, with search and pages of 100 entries; identical new text does not create duplicates.
Entries retain creation/update dates and a source conversation link and message ID when saved by command.
Soft-deleting the source chat retains its memories and marks their source as deleted; links are physically removed only during permanent cleanup. Unsaved edits survive a failed save.
A local full-text index retrieves at most 20 candidates plus the three most recently updated memories. Selection among these uses shared words with accents removed,
up to 12 entries and 8,000 characters; this is simple matching without embeddings or synonym recognition.
When enabled, the conversation model receives selected facts. Disabling memories does not filter the same facts out of original messages or the current conversation summary. They are supplied as reference data;
the current question and profile take precedence. When model commands are enabled, validated tools additionally support explicit saving and forgetting, as described below.

Memories and summaries are stored in SQLite and included in normal backups and restoration.
Deleting a memory does not remove the fact from original messages, summaries, exports or older backups.
Changes apply to the next request; context already sent cannot be recalled.
Personal facts are not inferred automatically and ordinary ChatGPT history is not imported.
Options and the **Save a memory** system event belong in `.local/config.json` with defaults in `config.defaults.json`. **Event reactions** lets you edit Czech/English prefixes, responses, animations, selection, timing and repeat interval. The default reaction is a short acknowledgment and a nod. Speech and animation start only after a successful write; ordinary answer reading is skipped to prevent duplicate speech. Empty responses retain a chat acknowledgment without event speech; empty animations disable motion. Disabling the event or clearing its phrases disables the respective command. Preview plays the reaction without saving; double-click is unavailable for this event because it provides no text to save.
Commands for saving and forgetting memories are configured exclusively through the corresponding event phrases in `eventReactions`. Empty phrases disable the command; authored text and language variants are preserved.
Summary instructions and localized acknowledgments live separately in `data/conversation_memory.json`.

Validation: `python -m unittest tests.test_conversation_memory tests.test_backend`, `node tests/test_conversation_memory.cjs`.

### Knowledge map, memory and projects

**Knowledge** in the main toolbar opens saved conversations, topics, memory lists, and projects.
Use **Knowledge details** in the original conversation or topic view to open it directly.
**Knowledge map**, the third tab in Help, shows the structure and current counts.
A topic's details show its source conversations, and a conversation's details show the topics
that include its messages. Each link shows the number of messages.

**Memory** includes the system **Memories** list used by the “remember” command.
You can name and edit your own lists. Edit the overall Memory summary, individual list summaries,
and entries manually. The existing memory setting controls whether saved memories are selected
for an answer. Entries in custom lists can reference a message by the number shown in the topic
or conversation details.

A **project** has its own summary and can link to any number of conversations, topics, and memory
lists. The same item can belong to several projects. Unlinking an item or deleting a project
removes the relevant links. Opening an item from the map or a project preserves the active conversation.

**Pin as bubble** displays an item in Avatar and Jarvis. The **Pinned bubbles** list is also
available when the 3D display is hidden. Each bubble loads the current summary, metadata, and
content from the original item. Unpinning updates the pinned list. New lists, projects, links,
and pins are stored in SQLite and included in normal backups.

### Project records

A [project bubble](avatar.md#project-bubbles-in-jarvis-and-avatar) holds manually written status,
decisions, and open steps, plus links to selected messages or attachments. Records have their own
IDs and creation and update timestamps. They are stored in the same SQLite database as topics
and included in normal backups. Automatic organization maintains the topic summary separately.
Each topic can have its own bubble. Merging topics moves the bubble to the destination topic.
If both topics have bubbles, copy the records you want to keep into the destination bubble and
remove the source bubble before merging. A deleted source is marked as unavailable. Removing a
bubble deletes its project records from the live database. Original messages and attachments stay
in the conversation history.

Mika finds records using local full-text search and then opens the source. The selected project
adds a brief status and a few excerpts to the question context. When continuing a project,
a model with tool support can use MCP to find a specific record and read a longer message excerpt.
For a linked attachment, the model receives its name and an excerpt of the accompanying message.
Open the file itself from the bubble editor.

#### Reading through shared MCP

**Share project entries via MCP** exposes the topic title and manually entered status, decisions,
and steps. The setting is per project and defaults to off. The `search_project_records` and
`read_project_record` tools expose those records through the dedicated `/mcp/projects` endpoint.
Original messages, attachments, and the topic summary are available locally under the history and
context rules.

Set the `MIKA_PROJECT_MCP_TOKEN` environment variable for the Mika process to enable the endpoint.
Use a separate random token of at least 32 characters. When connecting through a private
[Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels), point it only
to `http://127.0.0.1:<port>/mcp/projects`. In the tunnel-client profile, add the local header
`X-Mika-Project-Token: env:MIKA_PROJECT_MCP_TOKEN` under `mcp.extra_headers` and pass the same token
in the tunnel-client process environment. The plugin and tunnel permissions control access.
[Tunnel-client configuration](https://github.com/openai/tunnel-client/blob/master/docs/configuration.md#static-mcp-headers).

### Topics and bulk message management

**Topics and message history**, above live chat and in settings, opens history pages of 50 messages, full-text search and topics. Live chat loads a bounded recent window (at least 200 messages); older content remains in history. Separate links allow one message in several topics or none.

Checkboxes select up to 500 messages across pages; Shift-click selects a range on the current page. Checked topics are the targets of bulk actions. Create a topic from the selection, rename, close, reopen or merge topics. **Resume this topic** prioritizes its context without forcing diversions into it; continuation can be cleared. Manual assignments are marked and protected; releasing them returns links to automatic management. Removal creates a prohibition against automatic reassignment. **Allow automatic assignment again** removes that prohibition for checked topics and also clears global exclusion of messages. The last bulk change can be undone if organization has not changed the data since.

**Automatically organize messages into topics** defaults to enabled, initially for new messages only. One occasional request to the same selected conversation model classifies messages and summarizes topics without action tools. Defaults: batches of 12 messages, publishing a topic after 4 related messages, at most 8 attempts per UTC day and at least 600 seconds between calls. Individual user and assistant messages count. Configure these under **Topic organization**; zero daily requests stops organization calls. When using ChatGPT, auxiliary requests count toward service usage. The separate request count does not give an exact credit balance.

Disabling automation retains data and manual controls. Recomputing unassigned messages or the entire history, including old messages, requires confirmation, preserves manual interventions and runs in stoppable batches with progress; it resumes after restart. It remains available with automation off. Limits and intervals include manual recomputation and failed attempts and survive restart. Ordinary answers do not wait for organization.

Summaries are bounded working views, not exhaustive transcripts. The model receives a text batch, several candidate topics and source excerpts; long messages have marked beginning/end excerpts. Corrections and deletion invalidate affected summaries and queue only a bounded recent topic batch for rebuilding, not the entire archive. Concurrent results based on changed data are discarded. Personal memories are never created automatically.

**Delete selected messages** works independently of automation and performs only soft deletion: it sets `messages.deleted_at`, retaining original content, links and attachments. Marked messages are excluded from history, topics, new exports, search and AI context; their attachments cannot be downloaded even through an old link. Affected summaries are invalidated and stale organization results discarded. Deleting an entire conversation works the same way and also hides that conversation. An orphan question or answer after partial exchange deletion is not sent as conversation context.

The dialog explains attachment retention. A checkbox, unchecked by default, offers soft deletion of related saved memories; these are hidden and no longer used. Retained memories mark their deleted source and lose their physical message link during later cleanup. Separate memory-editor deletion and explicit forgetting are unchanged.

**Permanently clean deleted messages (count)** displays the total number of soft-deleted messages across this installation. Only its separate confirmation dialog, showing message, attachment and marked-memory counts, permanently removes them from the current database and disk. A changed scope requires renewed confirmation. Physically shared files remain while another retained attachment uses them. Existing backups and exports are unchanged. The interface provides neither a deleted-message browser nor a restore button; before cleanup, restoration requires manual database changes.

Settings live in `.local/config.json` with defaults in `config.defaults.json`; model instructions live in `data/topic_organization.json`. Tests without real AI calls: `python -m unittest tests.test_topics tests.test_topics_http`, `node tests/test_topics.cjs`. Larger-history benchmark: `python scripts/benchmark_topics.py`, output `test-output/topics-benchmark.json`. The following table summarizes remaining implementation and validation; FUTURE_WORK contains the detailed list.

### Remaining communication-organization work

As of November 15, 2026, topics, bulk controls and soft deletion with permanent cleanup are implemented. [FUTURE_WORK.md](../FUTURE_WORK.md) tracks the remaining tasks.

| Area | Current status |
| --- | --- |
| Automatic time-based sessions, correction and merging | Not implemented; current saved conversations are not created this way automatically. |
| Unified Now / History / Conversations / Topics / Memory views | Partial: live chat, history with topics and a memory editor exist; the target unified interface remains outstanding. |
| Resuming a specific older message and a separate temporary mode without long-term memory | Not implemented; resuming an entire topic already works. |
| Spoken and typed commands that change topic assignments and merge topics | Not implemented; current changes use buttons and checkboxes. |
| Structured decisions, open questions, per-claim provenance and validity | Currently one text summary and model instructions; a separate data design remains outstanding. |
| Semantic search, synonyms and targeted retrieval of longer original passages | Currently local full-text search and bounded excerpts; the need and design of an extension require evaluation. |
| Actual classification/summary quality, ChatGPT consumption and visual interface review | Requires real-world validation. Automated tests did not call a real model and appearance was not checked in a browser. |

Automated verification of completed functionality: 118 Python tests in the selected suite and all 88 JavaScript test files passed. The local benchmark used 100,000 messages and 10,000 memories; it does not measure the entire application with AI, TTS and normal backups or guarantee its capacity. Results are in `test-output/topics-benchmark.json`, logs in `logs/soft-delete-*.log`. Restart the server and reload the page to load the new version.

### Flexible local commands through the model

**Understand flexible local commands with the conversation model** in model settings is enabled by default (`localCommandsLLM`). Existing local phrases are checked first without changes. On a mismatch, the selected model receives the question, context and structured tools for available enabled events. If a local Ollama model also has access to Home Assistant, it selects the first tool from the combined catalog in a separate step. For example, “please stop moving around” can select stopping the dance, while “why do people dance?” should get a normal answer. The model should ask when intent or target is ambiguous.

For every question, the catalog is built directly from event definitions without a separate action allowlist. Each **Event reactions** entry has **Allow the model to trigger this event** (`modelCallable`) and editable **Event meaning for the model (English)** (`modelDescription`). Defaults expose user commands, including camera controls, repeating the reply and stopping speech; automatic events such as idle, waiting, speaking, error and rejection are disabled for the model. An event must also be enabled, have at least one phrase in the conversation language and an available handler in the submitting page. Phrases are examples for the model, which can interpret equivalent wording. A custom event with an empty description uses its name. Older definitions inherit missing model fields from distribution defaults by system function; explicit disabling, empty descriptions and custom settings are preserved. The model returns a real identifier rather than command text for matching again; the server validates identifiers, arguments and current availability.

Confirmation texts for local actions and saving or forgetting memories come exclusively from the corresponding event responses. An empty text list adds no fallback acknowledgment; assigned audio reactions or animations may still run without text.

The model can phrase an explicitly requested fact concisely through the memory-saving tool. Exact local saving commands still retain literal text. The **Forget a memory** system event has its own phrases, responses and animations; its default is a short acknowledgment and a nod. **Mika, forget that I like astronomy** locally removes the single exactly matching memory (ignoring case and accents). For paraphrases or spelling errors, the model can select the semantically matching ID. It should ask when multiple targets are possible; one action never clears the entire library.

When memory use is enabled, selecting a memory to forget can send a bounded selection of at most 23 candidate and recent memories of 1,000 characters each to the model, in addition to normal relevant-memory selection. Disabling memory use excludes that catalog and the model forgetting tool; exact local forgetting and manual management still work. Forgetting does not delete original messages, summaries, exports or backups, and the same facts may remain in the current chat context.

Memory changes and acknowledgment text commit together in one transaction. Music and listening operations execute only in the page that submitted the question; the server waits for its result. A single claim prevents polling from replaying an action, and interruption cancels actions not yet executed. An operation already started cannot be undone by interruption. Failure, rejection or missing acknowledgment does not create a successful exchange and never automatically retries the action. Success plays the configured response and animations without duplicate ordinary answer reading.

A model response can select at most one local action; the server rejects a simultaneous batch mixing local actions and Home Assistant tools before executing that batch. Ordinary questions have no extra network classification round, though tool descriptions increase input size. Explicitly final text streams; unphased interim commentary is held until the completed response is validated. Home Assistant and summary generation may still require their own requests. Audio source access follows browser permission rules. If the selected model does not support tools, disable this option; exact local commands remain available. System action meanings and model instructions live in `data/local_tools.json`; custom names and phrases remain in event configuration.

Validation: `python -m unittest tests.test_local_tools tests.test_backend tests.test_event_reactions`; `node tests/test_chat_frontend.cjs`, `node tests/test_event_reactions.mjs`. Tests use a synthetic model and browser; actual paraphrase reliability and latency require real-use validation.
