# Mika - M.I.K.A. (My Intelligent Kinetic Assistant)

**English** | [Čeština](README.cs.md)

> **Project status:** Mika is under active development and its overall concept is still evolving.
> Features, appearance, controls, architecture, and stored data formats may change at any time.
> Backward compatibility between development versions is not guaranteed yet. Suggestions and bug reports are welcome.

Mika is a personal AI assistant for Windows that runs in a browser or as a desktop app.
You can talk or type in Czech or English, dictate text, and set reminders.
Choose ChatGPT or a local [Ollama](https://github.com/ollama/ollama) model for conversation.
Use Knowledge to browse saved conversations, topics, saved text in Memory, and projects.
You can schedule recurring reminders and tasks for your selected AI model.
Mika can read a daily briefing with calendar events, tasks, and weather. If she cannot read a
reminder aloud, she delivers it as a Windows notification.

Mika can appear as an animated 3D VRM character that gestures and dances to music,
or as Jarvis, a set of rings inspired by *Iron Man* that respond to sound.
While Mika is speaking, you can ask her to show the place she is describing on the optional world map.
She moves into a corner and continues talking. In the same space, you can explore a 3D knowledge map
or navigate views of Earth, satellites and the solar system by hand.

From the conversation, you can play MP3s from a local library or control players that expose a Windows media session.
You can enable voice and visual features independently.

**Target platforms.** Windows is Mika’s primary desktop platform. A
[test build of the Android companion app](docs/mobile.md) is available. We may consider Linux later.
We do not deliberately block Apple devices. We have no plans to develop or prepare support for the
Apple ecosystem unless circumstances change significantly.

For a first installation, run `setup.cmd` followed by `start.cmd`. See [getting started](docs/getting-started.md#starting-the-app) for details.

## Documentation

- [Avatar animations and states](docs/avatar-animations.md)
- [Avatar, appearance and Jarvis](docs/avatar.md)
- [Calendar, weather and reminders](docs/calendar-and-weather.md)
- [Camera, presence and dictation](docs/camera-and-dictation.md)
- [ChatGPT, Ollama and web search](docs/model-providers.md)
- [Conversations, memory, projects and attachments](docs/conversation.md)
- [Desktop app](docs/desktop.md)
- [Development tasks and Codex limits](docs/development-tasks.md)
- [Development, project structure and tests](docs/development.md)
- [Event reactions and spontaneous remarks](docs/voice-reactions.md)
- [Future work and deferred ideas](FUTURE_WORK.md)
- [Getting started and installation](docs/getting-started.md)
- [Home Assistant and local tools](docs/home-assistant.md)
- [Interactive visual workspace](docs/avatar.md#interactive-visual-workspace)
- [Languages and translations](docs/localization.md)
- [Last30days research](docs/model-providers.md#last30days-recent-public-discussions)
- [Mika on Android](docs/mobile.md)
- [Mixed reality on Meta Quest 3S](docs/avatar.md#mika-on-meta-quest-3s)
- [Model and voice experiments](docs/experiments.md)
- [Music and avatar dance](docs/music-and-dance.md)
- [Privacy and online services](docs/privacy.md)
- [Recording diagnostics and response latency](docs/recording-diagnostics.md)
- [Scheduled tasks](docs/calendar-and-weather.md#scheduled-tasks)
- [Settings, profiles and privacy](docs/settings.md)
- [Speech recognition and listening](docs/speech-recognition.md)
- [Speech synthesis and voice library](docs/speech-synthesis.md)
