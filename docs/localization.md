# Languages and translations

[Documentation index](../README.md)

## Czech and English

The **Languages** section in conversation Settings provides separate interface and
conversation language choices. Speech recognition can follow the conversation language, use Czech or English
explicitly, or detect the language automatically. An explicit language is recommended for short commands.
Changing the conversation language stops listening and clears the speech queue; enable listening again afterwards.

Each language retains its own assistant address, start and end phrase, voice and animation commands. Czech values are preserved. English defaults are `Hello Mika` and `Goodbye Mika`, with commands such as `Mika bow` or `Mika wave`. The event reaction editor edits commands for the selected conversation language; custom names, descriptions, chats and entered text are not translated automatically. The conversation language controls replies; an explicit language request in the question takes precedence.

### Editable wording and ICU templates

Remark, event reaction and Jarvis response editors display only the current **Conversation language**. Switching loads the other saved version without overwriting custom text or empty values. A new remark can be saved in one language only. An empty version means silence, without falling back to the other language.

Two language versions are stored, rather than separate gender sets. Text may be plain or use named ICU variables and nested `select`. Gender variables are `assistantGender` and `userGender`; branches are `female`, `male` and required `other`. User and assistant gender offer only male and female. The `other` branch is a technical copy of `male`, not a third gender; identical masculine and feminine forms are stored without branching. Other ICU types such as `plural`, number or date formatting are unsupported. `{assistant}` and `{user}` insert names; `{reminder}` inserts due reminder text. Quote literal braces with apostrophes, for example `'{user}'`. Variable values are not evaluated again as templates.

For example, enter one response on a single line:

```text
{assistantGender, select, female {Jsem připravená.} male {Jsem připravený.} other {Jsem připravený.}}
```

A gender template shows a preview below its field using current settings. Gender is also evaluated locally during playback, command recognition and command help generation. Put each randomly selected alternative on its own line, with its entire ICU template on one line. Trigger templates may contain up to 1000 characters, but every evaluated gender variant must be at most 80 characters and must not conflict with another event.

In **Languages**, **Regenerate other languages** uses saved texts in the current language as the source and prepares the other language using the selected model. This includes event triggers and responses, remarks, Jarvis responses and language-specific assistant addresses. Sources are preserved; the target language is replaced, including manual edits. An empty source clears its target. Save or cancel a remark draft first. For Czech, the model supplies only female and male assistant/user forms (four combinations). The application builds ICU branches from differences and combines identical forms into plain text. This is only the conversion response format: configuration retains two language templates. Users do not need to fill gender variants manually.

Before starting, the interface shows source text and character counts; during preparation it shows progress and **Cancel generation**; afterward it shows reported token usage when supplied by the service. Requests use the same selected model as conversation, batches of at most 25 texts, no conversation history and no tools. Syntax, identifiers, alternative counts, lengths, variables and command collisions are validated before saving the whole set. Review language quality in the editor. Errors or cancellation preserve saved texts; editing texts or changing the source language during preparation prevents overwriting newer settings.

Responses use a strict schema; intermediate model output is not merged with the final result. If a batch fails format or variable validation, only that batch is retried, at most once. Completed batches are saved separately in `.local/message-translation-progress.json` and reused on the next run if texts, related settings, model and instructions are unchanged, including after restart. Incomplete translations are not active application texts; these are replaced only when the valid whole set is saved. Success removes the progress file. Cancellation or errors preserve active texts and completed work for another attempt. Resumption shows the reused item count; reported usage includes previous attempts for this incomplete set.

Identical trigger phrases within one event are merged in the target language; source alternatives are retained. The same command cannot be saved for different events, including collisions in only one gender branch. Such commands are repaired automatically through a separate request to the selected model with the relevant functions and other commands as context, at most two repair rounds and still at most 25 texts per batch. Other prepared translations are not translated again. Repair requests count toward reported usage. Unresolved collisions identify the affected events and preserve original data.

The counter measures processed source items. Once full, a separate validation and saving stage follows, or collision repair; only the completion message confirms success. Success also reports the number of merged identical command variants, when applicable.

**Restore previous texts** restores the set before the last successful regeneration, including after restart. The backup is `.local/message-translation-backup.json`. Restoration is rejected if texts have since been edited, protecting those edits. Switching language or gender never starts translation; saved templates work without the model. Conversion instructions are separate in `data/message-translation.json`.

**Verified on November 22, 2026:** all 119 items were converted successfully using selected model `gpt-6-luna` and saved into the active Mika instance. Results were checked through the API and `.local/config.json`; English sources were preserved and the previous set remains restorable. Jarvis's sentence now contains ICU and evaluates to “A jak bych to mohla udělat?” with feminine gender. Data validation, command collision repair, final structured response handling and resuming completed batches after errors are implemented. The successful run used 5 requests and 35,592 reported tokens; two live verification runs together used 10 requests and 50,447 tokens. These are measurements for this set, not estimates for future conversions or subscription percentages. Structural checks do not guarantee naturalness, style or preservation of every line's meaning; review results in the editor and during use.

**Removal of neutral and automatic gender, November 22, 2026:** settings, generation, voice reference selection and local evaluation use only male and female. Saved gender templates migrate locally on load without an LLM: feminine and masculine forms are preserved, `other` becomes a copy of the masculine branch and identical forms merge. For example, `{userGender, select, female {Nesouhlas} male {Nesouhlas} other {Nesouhlaste}}` becomes `Nesouhlas`. Legacy automatic or neutral choices become male for the user and female for the assistant; explicit gender choices are preserved. Local configuration was migrated: 36 templates changed, including 24 simplified to plain text. All items retained identical old and new results for all four gender combinations. Original configuration is backed up in `.local/gender-migration-backups/` before writing. Empty values, names and other manual edits are preserved. The old translation backup remains available; restoration also migrates its templates. Incomplete batches in the old format are not reused because the schema and instructions changed. Migration was verified with targeted Python regression and HTTP tests and all 128 JavaScript test files. New live generation and listening were not part of migration verification.

## Interface translations

Interface text lives in `web/locales/cs.json` and `web/locales/en.json`.
Both catalogs use the same English keys, such as `Languages` or `Waiting for “{0}”.`;
values contain the translation for that language. Contextually distinct messages have separate keys even
when their English wording is identical. `{0}`, `{1}` represent variables. Reference new translations by
English key. Implementation labels, errors, comments and model instructions use English.
Legacy Czech messages are still resolved through Czech catalog values without a separate key list.
Czech recognition examples, voice commands and abbreviation rules remain language data. The translation layer skips message content, custom names, input values and transcripts.
