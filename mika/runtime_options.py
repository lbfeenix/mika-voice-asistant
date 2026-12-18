"""Editable runtime preferences and their fixed resource ceilings."""

# The defaults live in config.defaults.json; this schema defines accepted values.
RUNTIME_OPTIONS = {
    "resourceResumeSeconds": (
        0,
        600,
        "Automatic resource saving",
        "Quiet time before resuming (seconds)",
        "Decrease to resume sooner after load ends. Zero resumes at the next check. Detected games and GPU applications must exit first.",
    ),
    "resourceEnterSeconds": (
        0,
        120,
        "Automatic resource saving",
        "Sustained load before saving (seconds)",
        "Increase to ignore longer CPU, GPU or low-VRAM spikes. Listed games and allocation failures bypass this delay.",
    ),
    "resourceGpuPercent": (
        1,
        100,
        "Automatic resource saving",
        "External 3D GPU load (%)",
        "Increase to trigger less often. Once detected, the application keeps saving active until it exits.",
    ),
    "resourceCpuPercent": (
        1,
        100,
        "Automatic resource saving",
        "Overall CPU load (%)",
        "Increase to trigger less often. Applies only while another application is in the foreground.",
    ),
    "resourceMinFreeVramMiB": (
        0,
        65536,
        "Automatic resource saving",
        "Minimum free VRAM (MiB)",
        "Decrease to trigger less often. Saving starts below this NVIDIA VRAM reserve; zero disables this trigger.",
    ),
    "topicMinMessages": (
        2,
        100,
        "Topic organization",
        "Related messages before publishing a topic",
        "Counts individual user and assistant messages. Smaller groups remain provisional.",
    ),
    "topicBatchMessages": (
        2,
        48,
        "Topic organization",
        "New messages per organization batch",
        "Automatic organization waits for this many eligible messages. Manual recomputation can process smaller batches.",
    ),
    "topicMinIntervalSeconds": (
        30,
        86400,
        "Topic organization",
        "Minimum organization request interval (seconds)",
        "Applies to automatic and manual recomputation requests, including failed attempts.",
    ),
    "topicDailyCalls": (
        0,
        100,
        "Topic organization",
        "Maximum organization requests per UTC day",
        "Shared by automatic and manual topic jobs. Zero disables organization requests; conversation and manual assignment remain available.",
    ),
    "conversationIdleMinutes": (
        0,
        43200,
        "Conversations",
        "Start a new conversation after a pause (minutes)",
        "Applies to the next answered question after this pause. Explicit follow-ups continue in the current conversation. Zero disables automatic conversation splitting.",
    ),
    "contextMaxMessages": (
        0,
        2000,
        "Conversation context and backups",
        "Previous messages sent to the model",
        "Complete question/answer pairs are retained. Zero sends no previous messages; stored conversations are unchanged.",
    ),
    "contextMaxChars": (
        0,
        2000000,
        "Conversation context and backups",
        "Previous conversation characters",
        "A second limit on previous message text. Attachment content has separate limits. Zero sends no previous messages.",
    ),
    "backupRetentionCount": (
        1,
        365,
        "Conversation context and backups",
        "Backup dates to retain",
        "One snapshot per backup date is kept. Lowering this removes older backups on the next successful backup.",
    ),
    "speechLeadInMs": (
        0,
        2000,
        "Speech playback",
        "Silence before each speech clip (ms)",
        "Increase if your playback device loses the start of words. Added to every clip.",
    ),
    "speechChunkChars": (
        80,
        4000,
        "Speech playback",
        "Long speech segment length (characters)",
        "Long sentences split at whitespace after this length. Shorter segments can start sooner.",
    ),
    "speechClauseMinChars": (
        0,
        4000,
        "Speech playback",
        "Minimum clause length for speech (characters)",
        "Split at commas, colons, semicolons and dashes after this length. Zero allows even short clauses. Quotes and parentheses are separated regardless of length.",
    ),
    "speechBufferTotal": (
        1,
        32,
        "Speech playback",
        "Total buffered speech clips",
        "Includes the currently playing clip. More buffering uses more memory and prepares more audio ahead.",
    ),
    "speechBufferPerAnswer": (
        1,
        16,
        "Speech playback",
        "Waiting speech clips per answer",
        "Must not exceed the total buffer. Changes apply to newly prepared speech.",
    ),
    "chatTimeoutSeconds": (
        5,
        600,
        "Network timeouts",
        "Chat response read timeout (seconds)",
        "Maximum wait for the next network read, not a deadline for the entire streamed answer.",
    ),
    "homeTimeoutSeconds": (
        1,
        120,
        "Network timeouts",
        "Home Assistant request timeout (seconds)",
        "Longer waits help slow devices. Timed-out device actions are never automatically repeated.",
    ),
    "locationHighAccuracy": (
        None,
        None,
        "Browser location",
        "Request high-accuracy location",
        "The browser decides how to obtain a location. Lower accuracy may be faster and use less power.",
    ),
    "locationTimeoutMs": (
        1000,
        60000,
        "Browser location",
        "Location request timeout (ms)",
        "If a location cannot be obtained in time, the configured static location is used when available.",
    ),
    "locationMaxAgeMs": (
        0,
        3600000,
        "Browser location",
        "Maximum cached location age (ms)",
        "Reuse a recent browser location instead of requesting a fresh position. Coordinates are not stored by the app.",
    ),
    "attachmentMaxFiles": (
        1,
        16,
        "Attachments",
        "Files per question",
        "Only supported file formats are accepted. Limits apply to newly submitted attachments.",
    ),
    "attachmentMaxFileMiB": (
        1,
        20,
        "Attachments",
        "Maximum file size (MiB)",
        "Must not exceed the combined size limit. One MiB is 1,048,576 bytes.",
    ),
    "attachmentMaxTotalMiB": (
        1,
        50,
        "Attachments",
        "Combined file size per question (MiB)",
        "Must cover one maximum-sized file and fit within the context attachment limit.",
    ),
    "attachmentMaxTextChars": (
        1,
        500000,
        "Attachments",
        "Extracted text per file (characters)",
        "Applies to text and DOCX extraction, not to PDFs or images sent directly to the model.",
    ),
    "attachmentMaxTotalTextChars": (
        1,
        1000000,
        "Attachments",
        "Extracted text per question (characters)",
        "Must cover the per-file text limit and fit within the context text limit.",
    ),
    "contextAttachmentMiB": (
        1,
        100,
        "Attachments",
        "Attachment bytes in conversation context (MiB)",
        "Includes attachments from previous messages retained in context. Exceeding it requires shorter context or smaller files.",
    ),
    "contextAttachmentTextChars": (
        1,
        2000000,
        "Attachments",
        "Attachment text in conversation context (characters)",
        "Includes extracted text from current and previous attachments. Independent of the message-text context limit.",
    ),
}


def validate_runtime(values, partial=False):
    for key, (lower, upper, *_rest) in RUNTIME_OPTIONS.items():
        if partial and key not in values:
            continue
        value = values.get(key)
        if lower is None:
            valid = type(value) is bool
        else:
            valid = type(value) is int and lower <= value <= upper
        if not valid:
            raise ValueError("Invalid setting value: " + key)
    for smaller, larger in (
        ("speechBufferPerAnswer", "speechBufferTotal"),
        ("attachmentMaxFileMiB", "attachmentMaxTotalMiB"),
        ("attachmentMaxTotalMiB", "contextAttachmentMiB"),
        ("attachmentMaxTextChars", "attachmentMaxTotalTextChars"),
        ("attachmentMaxTotalTextChars", "contextAttachmentTextChars"),
    ):
        if smaller in values and larger in values and values[smaller] > values[larger]:
            raise ValueError("The per-item limit must not exceed its combined limit.")


def public_runtime_options():
    return {
        key: dict(zip(("min", "max", "group", "label", "help"), spec))
        for key, spec in RUNTIME_OPTIONS.items()
    }
