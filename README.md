# notchpixel-hook

An OpenCode plugin that reports OpenCode's agent status to **[NotchPixel](https://notchpixel.com/)**'s
Dynamic Island on Windows.

NotchPixel's local agent endpoint receives one event at each stage:

```
start → thinking → working → (waiting) → done
                          ↘ error
```

## Requirements

- OpenCode 2.4.6 or newer
- NotchPixel 0.5.137 or newer (the version that added coding agents)
- Both running on the same Windows PC

## Install locally

The simplest way is to run the included installer:

```powershell
.\install.ps1
```

It copies the plugin into:

```text
~/.config/opencode/plugins/opencode-notchpixel/
```

Or, from a project, put this directory under:

```text
.opencode/plugins/opencode-notchpixel/
```

OpenCode discovers `.ts` and `.js` files plus immediate plugin package
directories automatically.

If you prefer to reference it explicitly, add its absolute path to
`opencode.json(c)`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    "C:\\Users\\You\\path\\to\\opencode-notchpixel"
  ]
}
```

## How it works

The plugin listens to OpenCode's event stream and maps its lifecycle onto
NotchPixel events:

| OpenCode event / hook          | NotchPixel event |
| ------------------------------ | ---------------- |
| `session.created`              | `start`          |
| first `prompt` hook            | `start`          |
| `prompt` hook                  | `thinking`       |
| `session.execution.started`    | `working`        |
| `permission.asked`             | `waiting`        |
| `permission.replied`           | `working`        |
| `session.execution.succeeded`  | `done`           |
| `session.execution.failed`     | `error`          |
| `session.retry.scheduled`      | `error`          |
| `session.execution.interrupted` | `done`           |
| `session.deleted`              | `end`            |
| plugin unload                  | `end`            |

Each notification is sent to:

```text
http://127.0.0.1:47823/agent?source=custom&name=OpenCode&event=...
```

with optional `detail`, `session`, and `cwd` query parameters. Notifications for
the same session are queued so they arrive in order.

## Test without OpenCode

Run the included test script while NotchPixel is running:

```powershell
.\test-endpoint.ps1
```

It walks the OpenCode card through `start → thinking → working → waiting → done → end`.
You can also send a single event manually:

```powershell
curl.exe -s -m 2 "http://127.0.0.1:47823/agent?source=custom&name=OpenCode&event=working&detail=Running%20tests&session=test-1"
```

You should see an **OpenCode** card appear in the island.

## Notes

- All network calls are fire-and-forget and time out after 2 seconds.
- If NotchPixel is not running, the plugin silently does nothing.
- The plugin listens to OpenCode's event stream (`session.*`, `permission.*`).
  If OpenCode renames an event in a future release, update the list in
  `index.ts`.
