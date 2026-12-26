---
name: jmr-file-share
description: Copy files from this machine to shared storage (a NAS or a mount such as /mnt/tank) so the user can open them on another device. Use only when asked to share, send or put something "on tank", "on the NAS" or "on my phone/Mac", or to open a file from another device.
version: 2.0.0
---

# jmr-file-share

First, once per session, read `${JMR_SHARE_NOTES:-~/.config/jmr-file-share/notes.md}` if it exists. It says which hosts and folders are off limits here and how other devices reach the share. It overrides this file.

```bash
<skill-dir>/scripts/share.sh <path>... [--as <folder>] [--dry-run] [--force]
<skill-dir>/scripts/share.sh --list
```

Files go to `$JMR_SHARE_ROOT` (default `/mnt/tank/media/herdr`). A file from a git repo keeps its place under a folder named after the repo, and sharing it again replaces that copy. Anything else goes to `misc/`, or to the folder you give with `--as`. It copies and never moves.

- Share exactly what was asked, in the form the user will open: the PDF and not its source, the exported video and not the project. When the request is vague, name the files first.
- If the share is missing or not writable, say so and stop. Never pick another folder.
- The script leaves out `.git`, `node_modules`, build output, `.env` files, keys and anything named like a secret, because every device on the network can read the share. Never work around that. Ask before sharing such a file.
- Over 5 GB it stops. Tell the user the size and use `--force` only when they agree.
- Write only under the share root. Delete there only when asked.

Answer with the paths and the total size. The first time you share a video, mention that a media server on the same storage may list it.
