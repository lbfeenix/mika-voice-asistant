# Privacy and online services

Mika runs on your computer. When you first open it, choose whether to use local AI only or also online services. You can change this preference in **Help → Privacy and online services**.

## Age and children's personal data

Mika's online services are intended for adults only. Children must use local mode. Do not send children's personal data to online services even when using them as an adult. If the profile specifies an age below 18, Mika blocks online AI services. The profile age group does not verify actual age.

## What Mika stores

- Conversations, memory, topics, projects, reminders, profile and settings are stored on your computer. Attachments and backups can contain personal data.
- Access tokens and saved API keys are protected by Windows DPAPI. Remove them by disconnecting the account or key in the relevant integration settings.
- Mika does not automatically send your conversations, recordings, sign-in credentials or profile to the developer. Diagnostic logs, when enabled, and files shared with support may contain sensitive content. Remove it before sharing. Ask Mika privacy questions through the repository and share sensitive details privately according to its security policy. Contact the relevant provider about data sent to its service.
- Manage settings, history and backups in the app as described in [settings](settings.md) and [conversation management](conversation.md).

## Paired devices

During pairing, the [Android app](mobile.md) sends the phone model to the PC for the device list.
All paired phones have access to the same Mika data. The phone encrypts its local snapshot and
pending items with a key from Android Keystore. You can revoke access on the PC. To erase the
local copy, disconnect the phone in the app.

The phone can send its time, time zone and, with permission, approximate location with a question.
Android system speech services may use the internet. In **MIKA PC** mode, the service selected on
the computer receives audio for transcription and text for speech synthesis.
[Quest](avatar.md#mika-on-meta-quest-3s) uses the PC’s time and default location.

Choose which Health Connect metrics Mika may read and which daily summaries to send to the PC
separately for each metric. Sharing with the PC and including summaries in chat are both off
by default. If you enable the second option, the selected model, including an online model,
receives available summaries for the past seven days with each question. Turning it off stops
future sharing. Existing replies stay in the conversation.

## Local and online processing

Gemini TTS is temporarily disabled in the current release for legal reasons, and this integration sends no requests to Google.

- Local Ollama, Whisper, Piper and XTTS process conversations or voice on your computer. Downloading models and updates may require internet access.
- ChatGPT and Ollama cloud models receive the question, relevant history, attachments, enabled profile, memory and, depending on settings, location and tool results. The ChatGPT connection does not grant direct access to your ChatGPT account history. Processing is governed by [OpenAI](https://openai.com/policies/privacy-policy/) and [Ollama Cloud](https://ollama.com/privacy).
- ElevenLabs receives microphone audio during online STT, including captured segments before a wake word is recognized. For online TTS it receives the text to be spoken. Gemini TTS receives text to be spoken. Providers process data under their own terms. Google may use free API content to improve products. For users in the EEA, Switzerland and the United Kingdom, paid-service data processing rules also apply to unpaid quota, so Google does not use their inputs and outputs to improve products. Separate age, use-purpose and regional restrictions apply to using the Gemini API and making it available to other users. [ElevenLabs](https://elevenlabs.io/privacy-policy), [Google Gemini API](https://ai.google.dev/gemini-api/terms).
- Other connected services may receive their own data, such as a search query, a weather location, calendar data, requests to development agents or Home Assistant requests. Local mode blocks online AI, Ollama web search, Google Calendar access, weather and geocoding, starting development agents and accessing remote Home Assistant. Public data downloads and local network features may still use the network. Children must not use remote services connected through other integrations.

## Using your ChatGPT plan

Signing in to ChatGPT allows eligible requests to use your own subscription. Permission to use your plan in Mika is granted through OpenAI. Usage limits still apply. Review [Manage usage](https://chatgpt.com/#settings/Usage) and the [Sign in with ChatGPT Terms](https://openai.com/policies/sign-in-with-chatgpt-terms/).

Automatic background requests for topic organization and summaries use your plan only after separate explicit consent below. You may withdraw it at any time. Manually requested operations remain available without this background consent.

You can disconnect accounts or online services at any time. Change mode below. Local mode blocks new requests to online AI services and ChatGPT sign-in while preserving settings and history.
