# Conversations, memory and attachments

[Documentation index](../README.md)

## Response formatting

Under **My profile → Response formatting**, choose:

- **Plain text**: display original markup without interpreting it.
- **Markdown · CommonMark**: bold, italics, headings, lists, quotations, links and code blocks.
- **Extended Markdown** (default): also tables, strikethrough, task lists and automatic web links using GFM rules.

A task list renders `- [ ] Pending` as an empty checkbox and `- [x] Done` as a checked one.
Edit the source text to change the checkbox state. Addresses starting with `https://`, `http://`
or `www.` can appear as links without `[text](address)` syntax. Email addresses stay as text.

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
[SQLite](https://sqlite.org/) stores original names, relative paths, sizes, checksums and message associations.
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

In **Saved conversations**, select a chat from the menu to switch to it. You can also rename, delete, or export it as JSON or Markdown.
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
The model can also use explicitly saved memory entries as described below.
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

The settings panel contains **Conversations**, **Summary of the selected saved conversation**,
**Topic organization**, and **Saved memories**. You can refresh the selected conversation's summary
and expand its source messages. Manage individual memory entries in **Knowledge → Memory**.

Under **Conversations**, set the pause after which Mika starts another conversation. The default is 120 minutes since the last completed exchange. Set it to zero to disable automatic splitting. Once the pause has elapsed, Mika creates a new conversation after completing the next regular response. Local commands, unanswered questions and waiting alone leave the conversation intact. Selecting a saved conversation keeps the first regular question there. Explicitly following up on a message or topic likewise keeps the question in the current conversation. The new conversation can still use relevant topics and memory entries according to your settings.

When topic organization is enabled, background topic classification and summaries replace automatic summaries of individual conversations. The following automatic conversation-summary behavior applies when topic organization is disabled. Manually rebuilding an old summary remains available and uses an additional AI request.

**Settings → Summaries and memories** has two independent options, both enabled by default:
**Use automatic conversation summaries** and **Use saved memories across conversations**.
Disabling use does not delete saved data. A summary belongs to one conversation. The installation shares memory entries across conversations.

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
without model inference or an LLM call. Mika saves the acknowledgment and memory entry in one transaction.
The command also works without an address, or in Czech, for example **Miko, zapamatuj si, mám rád astronomii**.
It uses the current address and language profiles, ignores case and accents and must start the question.
It does not resolve references such as “remember this”: state the complete fact. Questions with attachments go to the normal model.
Voice commands still follow addressing and transcript-submission rules. The **Commands** overview also lists memory saving using the current language and configured prefixes. Editing happens in the panel; deletion is also available through a forgetting command, described below.

In **Knowledge → Memory**, you can search, add, edit and delete saved text and change each
entry's **Memory use**. The “remember that” command saves up to 1,000 characters in
**Automatic when relevant** mode. Manually edited entries can contain up to 6,000 characters,
and new manual entries default to **On demand only**.
Entries retain creation and update dates and, when saved by command, a source conversation link and
message ID. Soft-deleting the source chat retains its entries and makes the source message
unavailable in Knowledge. Permanent cleanup removes the links. Unsaved edits survive a failed save.

When automatic memory use is enabled, Mika searches locally for relevant automatic entries
and adds up to three of the most recent automatic entries. To search **On demand only** entries,
check **Search on-demand memory for this question** and submit the question manually. The option
applies to one submission and works even when automatic use is off. Enter specific words or names
from the text you want to find. Matching uses shared words with accents removed, and each retrieval
has an 8,000-character budget.

The model receives the results as reference data. The current question and profile take precedence.
If a reply quotes a saved entry, that text can appear in the context of later questions as conversation
history. With model commands enabled, validated tools support explicit saving and forgetting.

Memories and summaries are stored in SQLite and included in normal backups and restoration.
Deleting a memory does not remove the fact from original messages, summaries, exports or older backups.
Changes apply to the next request; context already sent cannot be recalled.
Personal facts are not inferred automatically and ordinary ChatGPT history is not imported.
Exact Czech and English phrases for saving and forgetting are listed in `data/conversation_memory.json`. In **Event reactions**, configure one optional **Knowledge - changed** reaction for successful Knowledge changes. Memory commands work even with this reaction disabled. When speech playback is enabled, Mika reads the specific confirmation once. On update, separate save and forget reactions are replaced by the default shared reaction.
Summary instructions and localized acknowledgments live separately in `data/conversation_memory.json`.

Validation: `python -m unittest tests.test_conversation_memory tests.test_backend`, `node tests/test_conversation_memory.cjs`.

### Knowledge map, memory and projects

**Knowledge** in the main toolbar opens the **Messages** tab. Other tabs contain saved
conversations, topics, Memory, projects and favorites. You can also reach the selected
conversation through **Details**. **Knowledge map** in the **Knowledge** window shows the
structure and current counts. Each message belongs to one conversation, can be assigned to
several topics, and can be the source of a memory entry. The map buttons switch to the
corresponding tabs.

Click an item's name to expand its details inline. The query and results page stay the same
when opening or closing it. Each list shows at most one expanded item. A topic's details show
its source conversations, and a conversation's details show the topics that include its
messages. Each link shows the number of messages.

**Memory** has one manually edited summary and a list of individual saved texts. Each entry can
have its own title, usage mode, links to other Knowledge items and a link to a source message
identified by the number shown in **Messages**. Knowledge displays these texts as Extended Markdown.
The “remember that” command adds an entry directly to Memory. You can edit each entry's title, text
and usage mode in its details.

When updating an older database, Mika converts custom list entries to individual saved texts and
preserves their usage modes. The former lists become separate saved texts containing their summaries
and links to the original entries. Existing pins and project links continue to point to those texts.

A **project** has its own summary and can link to any number of conversations, topics and
individual Memory entries. The same item can belong to several projects. Unlinking an item or deleting a
project removes the relevant links. Opening an item from the map or a project preserves the
active conversation.

Project and Memory details show the last person or assistant to save the item as its author.
Manual saves record you, and saves through “remember that” record Mika. Deleting a project or
Memory entry and removing its links in the editor require confirmation.

Click **Knowledge map** in the main toolbar to open a 3D map with Mika in the corner.
The **Knowledge** root branches into Memory, Projects and Topics with live counts. Mika creates
a bubble for each saved item directly from storage. The root, branches and items are visible
together. Children spread over spheres around their parent.

Click once to highlight a bubble and make it the rotation center. Left-drag to orbit, right-drag
to pan and scroll to zoom around the pointer. The **+/-** keys and zoom commands hold the
selected branch or item in place. Selecting the root anchors the center of the view.
Distant bubbles look smaller and more transparent. Text scales from 0.5 to 1 rem.
Click the selected bubble again to open the current item, its category or the Knowledge overview.
Conversations remain accessible under Knowledge.

The [example at 1:42–1:52](https://www.youtube.com/watch?v=5EUALUloac0&t=102s)
inspired the navigation and bubble controls.

**Add to favorites** creates a shortcut in **Favorites**. Previously pinned items appear there
automatically. Removing a favorite preserves both the original and its map bubble.
SQLite stores knowledge, links and favorites. Regular backups include all three.
When upgrading the database from version 3 to version 4, Mika removes legacy topic-based project
records, including their MCP sharing settings. Existing Knowledge projects and pinned items are preserved.
A backup made before the upgrade contains the original database.

### Topics and bulk message management

**Messages**, the first tab in **Knowledge**, offers full-text search and 50 messages per page. It can show every message or only the active conversation. **Show message history** in the conversation or topic details opens the same tab filtered to that item. Live chat loads a bounded recent window (at least 200 messages). Older content remains in history. Separate links allow one message to belong to several topics or none.

Each message in history shows the name of its source conversation. Browsing history preserves your draft and where it will be sent.

In a topic's details, **Delete topic** removes the topic, its summary, links and corresponding map bubble after
confirmation. Messages stay in their original conversations and other topics. You can create a
topic from those messages manually. Automatic organization can create a similar topic while
processing new messages or recomputing history. Deleting the topic alone does not queue previously
processed messages again.

In the top right of a completed message, click the branching arrow labeled **Follow up on this message** to attach its text as a source to your draft question. Below the draft, Mika shows the message number, a preview and a control to remove the source. Send the question manually. The model receives the selected message even from an older conversation beyond its usual context window. For messages longer than 12,000 characters, it receives the first and last 6,000 characters with the omission marked. The selection applies to one question and includes only the message text. A cloud model receives the text with the question.

Checkboxes select up to 500 messages across pages. Shift-click selects a range on the current page. Create a topic from the selected messages or choose bulk action targets in **Assign selected messages to topics**. In the details of an existing topic, rename, close, reopen it or merge it into another topic. **Resume this topic** prioritizes its context without forcing related detours into it. Clear continuation under **Topic organization** in history. Manual assignments are marked and protected. Releasing them returns the links to automatic management. Removal bars automatic reassignment to the topic. **Allow automatic assignment again** removes that restriction for checked topics and clears global exclusions. Clear global exclusions even without selecting a topic. Undo the last bulk change if organization has left the data unchanged.

The **Selection** menu can select the entire current page, invert its selection or clear the
selection across all pages. The **Edit** menu can create a topic, exclude selected messages
from automatic assignment, clear that exclusion or delete the selected messages.

**Automatically organize messages into topics** defaults to enabled, initially for new messages only. One occasional request to the same selected conversation model classifies messages and summarizes topics without action tools. Defaults: batches of 12 messages, publishing a topic after 4 related messages, at most 8 attempts per UTC day and at least 600 seconds between calls. Individual user and assistant messages count. Configure these under **Topic organization**; zero daily requests stops organization calls. When using ChatGPT, auxiliary requests count toward service usage. The separate request count does not give an exact credit balance.

Disabling automation retains data and manual controls. Under **Topic organization** in history, recomputing unassigned messages or the entire history, including old messages, requires confirmation, preserves manual interventions and runs in stoppable batches with progress; it resumes after restart. It remains available with automation off. Limits and intervals include manual recomputation and failed attempts and survive restart. Ordinary answers do not wait for organization.

Summaries are bounded working views, not exhaustive transcripts. The model receives a text batch, several candidate topics and source excerpts; long messages have marked beginning/end excerpts. Corrections and deletion invalidate affected summaries and queue only a bounded recent topic batch for rebuilding, not the entire archive. Concurrent results based on changed data are discarded. Saving personal information to memory requires an explicit request or manual entry.

**Delete selected messages** works independently of automation and performs only soft deletion: it sets `messages.deleted_at`, retaining original content, links and attachments. Marked messages are excluded from history, topics, new exports, search and AI context; their attachments cannot be downloaded even through an old link. Affected summaries are invalidated and stale organization results discarded. Deleting an entire conversation works the same way and also hides that conversation. An orphan question or answer after partial exchange deletion is not sent as conversation context.

The dialog explains attachment retention. A checkbox, unchecked by default, offers soft deletion of related memory entries; these are hidden and no longer used. Retained entries mark their deleted source and lose their physical message link during later cleanup. Separate memory-editor deletion and explicit forgetting are unchanged.

**Permanently clean deleted messages (count)** under **Topic organization** displays the total number of soft-deleted messages across this installation. Only its separate confirmation dialog, showing message, attachment and marked memory entry counts, permanently removes them from the current database and disk. A changed scope requires renewed confirmation. Physically shared files remain while another retained attachment uses them. Existing backups and exports are unchanged. The interface provides neither a deleted-message browser nor a restore button; before cleanup, restoration requires manual database changes.

Settings live in `.local/config.json` with defaults in `config.defaults.json`; model instructions live in `data/topic_organization.json`. Tests without real AI calls: `python -m unittest tests.test_topics tests.test_topics_http`, `node tests/test_topics.cjs`. Larger-history benchmark: `python scripts/benchmark_topics.py`, output `test-output/topics-benchmark.json`. The following table summarizes remaining implementation and validation; FUTURE_WORK contains the detailed list.

### Remaining communication-organization work

As of December 11, 2026, topics, bulk controls and soft deletion with permanent cleanup are implemented. [FUTURE_WORK.md](../FUTURE_WORK.md) tracks the remaining tasks.

| Area | Current status |
| --- | --- |
| Automatic conversation splitting | Mika starts a saved conversation after a configurable pause. Farewells, addressing Mika again and correcting automatic boundaries remain to be evaluated. |
| Connecting the active conversation to Knowledge history | Messages show their source conversation. Filter history to the active conversation and return to the draft when following up on a message. |
| Following up on a specific older message | Available in the **Messages** tab in Knowledge for one manually submitted question. |
| Separate temporary mode without long-term memory | Remains to be implemented. |
| Voice and text commands in Knowledge | Link conversations, topics and projects, add or remove favorites and display the knowledge map. Merge topics manually. |
| Structured decisions, open questions, per-claim provenance and validity | Currently one text summary and model instructions; a separate data design remains outstanding. |
| Semantic search, synonyms and targeted retrieval of longer original passages | Currently local full-text search and bounded excerpts; the need and design of an extension require evaluation. |
| Actual classification/summary quality, ChatGPT consumption and visual interface review | Requires real-world validation. Automated tests did not call a real model and appearance was not checked in a browser. |

Automated verification of completed functionality: 118 Python tests in the selected suite and all 88 JavaScript test files passed. The local benchmark used 100,000 messages and 10,000 memory entries; it does not measure the entire application with AI, TTS and normal backups or guarantee its capacity. Results are in `test-output/topics-benchmark.json`, logs in `logs/soft-delete-*.log`. Restart the server and reload the page to load the new version.

### Flexible local commands through the model

**Understand flexible local commands with the conversation model** in model settings is enabled by default (`localCommandsLLM`). Existing local phrases are checked first without changes. On a mismatch, the selected model receives the question, context and structured tools for available enabled events. If a local Ollama model also has access to Home Assistant, it selects the first tool from the combined catalog in a separate step. For example, “please stop moving around” can select stopping the dance, while “why do people dance?” should get a normal answer. The model should ask when intent or target is ambiguous.

For every question, the catalog is built directly from event definitions without a separate action allowlist. Each **Event reactions** entry has **Allow the model to trigger this event** (`modelCallable`) and editable **Event meaning for the model (English)** (`modelDescription`). Defaults expose user commands, including camera controls, repeating the reply and stopping speech; automatic events such as idle, waiting, speaking, error and rejection are disabled for the model. An event must also be enabled, have at least one phrase in the conversation language and an available handler in the submitting page. Phrases are examples for the model, which can interpret equivalent wording. A custom event with an empty description uses its name. Older definitions inherit missing model fields from distribution defaults by system function; explicit disabling, empty descriptions and custom settings are preserved. The model returns a real identifier rather than command text for matching again; the server validates identifiers, arguments and current availability.

For Knowledge changes, including saving and forgetting memory entries, the result determines the confirmation text. Other local actions use their event responses.

The model can express an explicitly requested fact more concisely with the memory tool. An exact local save command stores the literal text. **Mika, forget that I like astronomy** locally removes one exact match, ignoring case and accents. For a paraphrase or spelling error, the model can select a semantically matching ID. It should ask when several entries could match.

In a regular spoken or typed request, link one conversation to a topic or project, or one topic to a project. For example, say “Mika, link the current conversation to the Avatar motion topic” or “Mika, add the Avatar motion topic to the Mika project.” When you link a whole conversation to a topic, the link appears in both Knowledge details and can be removed from either. Individual message assignments are independent of that link.

Say “Add the Avatar motion topic to favorites” to save an existing conversation, Memory entry,
project or topic as a favorite. “Show the Avatar motion topic” focuses its bubble in the knowledge
map. Mika asks for clarification if there are several matches or none. These requests require
local model commands and a model that supports tools.

With memory enabled, Mika can send the model up to 23 candidate and recent memory entries of up to 1,000 characters each when deciding which entry to forget. This is in addition to the usual relevant entries. With memory use disabled, the catalog and model forgetting tool are unavailable. Exact local forgetting and manual management still work. Original messages, summaries, exports and backups retain their content, so the same information can still appear in the current chat context.

Memory changes and acknowledgment text commit together in one transaction. Music and listening operations execute only in the page that submitted the question; the server waits for its result. A single claim prevents polling from replaying an action, and interruption cancels actions not yet executed. An operation already started cannot be undone by interruption. Failure, rejection or missing acknowledgment does not create a successful exchange and never automatically retries the action. Success plays the configured reaction. For Knowledge changes, Mika reads the specific confirmation once when speech playback is enabled.

A model response can select at most one local action; the server rejects a simultaneous batch mixing local actions and Home Assistant tools before executing that batch. Ordinary questions have no extra network classification round, though tool descriptions increase input size. Explicitly final text streams; unphased interim commentary is held until the completed response is validated. Home Assistant and summary generation may still require their own requests. Audio source access follows browser permission rules. If the selected model does not support tools, disable this option; exact local commands remain available. System action meanings and model instructions live in `data/local_tools.json`; custom names and phrases remain in event configuration.

Validation: `python -m unittest tests.test_local_tools tests.test_backend tests.test_event_reactions`; `node tests/test_chat_frontend.cjs`, `node tests/test_event_reactions.mjs`. Tests use a synthetic model and browser; actual paraphrase reliability and latency require real-use validation.
