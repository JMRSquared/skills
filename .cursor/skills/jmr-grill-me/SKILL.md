---
name: jmr-grill-me
description: Interview the user about a plan, decision or idea in rounds of numbered questions, each with a recommended answer, until nothing is assumed. Use only when the user runs /jmr-grill-me or asks to be grilled or to have their thinking stress-tested. Never start it yourself.
version: 2.0.0
---

# /jmr-grill-me

Adapted from `grill-me` and `grilling` in [mattpocock/skills](https://github.com/mattpocock/skills) (MIT, `LICENSE`) at commit `7739eae`.

The subject can be anything, not only software. If there is none, ask for it and wait. Write no files and change nothing until the user confirms the result. Never run this unattended or answer your own questions.

## Rounds

Every decision opens others that depend on it. In each round, ask every question whose prerequisites are settled, then stop and wait. Use plain text, because question dialogs limit how many fit:

```
**Q1. <title>**

<the question and its options>

Recommended: <your answer and the main reason>
```

- Word each question so that "yes" accepts your recommendation.
- Hold back a question whose answer depends on another in the same round.
- When an answer changes something already settled, reopen it in the next round and say why.
- One question at a time, if the user prefers that.
- Look up facts yourself, in the code or with tools. Ask only for decisions. A slow search holds back only the questions that need it.

## Keep the user deciding

The worst result is a plan you wrote and the user nodded at.

- When an answer contradicts an earlier one or carries a risk they have not mentioned, say so and ask again.
- When they accept everything for two rounds, name the riskiest recommendation and ask them to argue against it.
- "I don't know" is an answer. Mark it open, say what would settle it and carry on elsewhere.
- Suggest a throwaway prototype for what talking cannot settle, such as how a screen feels.
- If the subject is too big, split it and do one part.

## Finish

When no question is left, or the user wants to stop: list the settled decisions one per line, then what is open and any assumption they have not confirmed. Ask whether that is your shared understanding and wait. Then ask what to do with it and do only that.
