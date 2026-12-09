---
name: scimem-save-session
description: Save a concise coding-agent session summary, decisions, changed files, test results, risks and next steps into SCIMEM project memory.
---

Use this skill at the end of a meaningful coding or research session.

1. Summarize the goal, decisions and rationale, files changed, important implementation details, tests actually executed and their exact results, unresolved issues, and next steps.
2. Do not include credentials, API keys, tokens, private keys, personal data, or other secrets.
3. Call `scimem_capture` with title `Coding session summary` and the active project.
4. Include Markdown headings and concise bullets so the summary is searchable.
5. Report the saved source ID. Never claim that a test passed unless it was actually run.
