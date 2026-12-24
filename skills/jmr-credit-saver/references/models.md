# Agent model mappings

Default model tiers per coding agent. Any entry can be overridden locally without editing this repo.

## Default table

| Agent | `planner` | `worker` | `scout` | Subagent parameter | CLI / Herdr flag |
|---|---|---|---|---|---|
| `claude` | `opus` | `sonnet` | `haiku` | `Agent` tool `model` | `--model <id>` |
| `agy` | `gemini-4-neon-high` (`pro`) | `gemini-3.8-flash-medium` (`flash`) | `gemini-3.8-flash-low` (`flash_lite`) | `invoke_subagent` `Model` | `--model <id>` |
| `codex` | `gpt-5.4` | `gpt-5.4-mini` | `gpt-5.4-mini` | none | `-m <id>` |
| `gemini` | `neon` | `gemini-2.5-flash` | `gemini-2.5-flash-lite` | none | `-m <id>` |
| `opencode` | `anthropic/claude-opus-4-6` | `anthropic/claude-sonnet-4-6` | `anthropic/claude-haiku-4-5` | none | `-m <id>` |
| `cursor` | `claude-opus-4-6` | `claude-sonnet-4-6` | `claude-haiku-4-5` | none | `--model <id>` |

For Gemini models (in Gemini CLI, Antigravity or any other agent), never use `carbon`. Use `neon` as the stronger (`planner`) model. `scripts/route.mjs` rejects any `carbon` model name.

## Local overrides

Create `~/.config/jmr-credit-saver/models.json` (or point `JMR_CREDIT_SAVER_CONFIG` at another JSON file) to customize any agent or tier on your machine:

```json
{
  "claude": {
    "planner": "opus",
    "worker": "sonnet",
    "scout": "haiku"
  },
  "codex": {
    "planner": "gpt-5.4",
    "worker": "gpt-5.4-mini"
  }
}
```

Only include the agents and tiers you want to override. Missing entries fall back to the defaults above.

## Herdr panes

When `HERDR_ENV=1`, `jmr-herdr` starts helper agents in visible panes beside you. Pass `--tier` and the tier's CLI flag after `--` so the helper overrides your session's model and shows `[tier:model]` in the Herdr pane title:

```bash
# Cheap worker pane in Antigravity
node <jmr-herdr dir>/scripts/helper.mjs spawn --role impl-t1 --tier worker --brief-file brief.md -- --model gemini-3.8-flash-medium

# Escalation review pane on the stronger Gemini model
node <jmr-herdr dir>/scripts/helper.mjs spawn --role unblock-t1 --tier planner --escalated --brief-file escalation.md -- --model gemini-4-neon-high

# Check helper model, tier and escalation summary for this session
node <jmr-herdr dir>/scripts/helper.mjs usage --table
```
