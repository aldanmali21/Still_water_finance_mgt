# Matt Pocock's skills

The skill folders listed below are copied unchanged from Matt Pocock's
[mattpocock/skills](https://github.com/mattpocock/skills) repository, at commit
`fe3b143d813e0d9f0b22531e4e4c5f239745d643` (plugin version 1.3.2, 30 November 2026).
They are used under the MIT License, which is reproduced in
[LICENSE-mattpocock-skills](./LICENSE-mattpocock-skills).

The `pr` skill includes content from Dex Horthy's `show-me` skill (HumanLayer);
see [pr/CREDITS.md](./pr/CREDITS.md).

## What was copied

- Every skill in the upstream `engineering/` and `productivity/` folders (the
  set the official plugin ships), plus the four `misc/` skills.
- Each skill's `SKILL.md` and its supporting files and scripts.

## What was left out

- `agents/openai.yaml` files: Codex metadata that Claude Code doesn't read.
- `in-progress/` skills: upstream marks them as beta that can change or
  disappear without warning.

## Getting started

Run `/setup-matt-pocock-skills` once in Claude Code. It sets up the issue tracker,
triage labels and doc layout that the engineering skills expect. Then run
`/ask-matt` to find out which skill fits what you're doing.

## Skills

Engineering: `ask-matt`, `code-review`, `codebase-design`, `diagnosing-bugs`,
`domain-modeling`, `grill-with-docs`, `implement`, `implement-spec`,
`improve-codebase-architecture`, `pr`, `prototype`, `research`, `retro`,
`setup-matt-pocock-skills`, `tdd`, `to-spec`, `to-tickets`, `triage`, `wayfinder`,
`wizard`.

Productivity: `grill-me`, `grilling`, `handoff`, `teach`, `to-questionnaire`,
`wait-what`, `writing-for-agents`.

Misc: `git-guardrails-claude-code`, `migrate-to-shoehorn`, `scaffold-exercises`,
`setup-pre-commit`.

## Updating

Copy the newer skill folders from upstream over these ones, or switch to the
self-updating plugin (`claude plugin install mattpocock-skills@claude-plugins-official`).
If you install the plugin, delete these folders first so you don't get every skill twice.
