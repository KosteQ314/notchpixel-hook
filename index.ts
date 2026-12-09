import { Plugin } from "@opencode/plugin";

const ENDPOINT = "http://127.0.0.1:47823/agent";
const SOURCE = "custom";
const NAME = "OpenCode";

type NotchPixelEvent =
  | "start"
  | "thinking"
  | "working"
  | "waiting"
  | "done"
  | "error"
  | "end";

interface SendOptions {
  detail?: string;
  session?: string;
  cwd?: string;
}

/**
 * Fire-and-forget notification to NotchPixel.
 *
 * NotchPixel is optional: if the app is not running or the local endpoint is
 * unreachable, this must never break OpenCode.
 */
async function send(event: NotchPixelEvent, options: SendOptions = {}): Promise<void> {
  const url = new URL(ENDPOINT);
  url.searchParams.set("source", SOURCE);
  url.searchParams.set("name", NAME);
  url.searchParams.set("event", event);
  if (options.detail) url.searchParams.set("detail", options.detail);
  if (options.session) url.searchParams.set("session", options.session);
  if (options.cwd) url.searchParams.set("cwd", options.cwd);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2_000);

  try {
    await fetch(url, { method: "GET", signal: controller.signal });
  } catch {
    // NotchPixel is not running or the endpoint is unreachable — ignore.
  } finally {
    clearTimeout(timer);
  }
}

function asSessionID(value: unknown): string {
  return String(value);
}

export default Plugin.define({
  id: "notchpixel",

  async setup(ctx) {
    const cwd = ctx.location.directory;
    const startedSessions = new Set<string>();
    const queues = new Map<string, Promise<void>>();

    /**
     * Serialize notifications per session so `start` always arrives before
     * `thinking`, `done` never races a pending `working`, and so on.
     */
    const enqueue = (
      sessionID: string,
      event: NotchPixelEvent,
      options: Omit<SendOptions, "session"> = {},
    ): void => {
      const previous = queues.get(sessionID) ?? Promise.resolve();
      const next = previous
        .catch(() => {})
        .then(() => send(event, { ...options, session: sessionID }));
      queues.set(sessionID, next);
      void next.finally(() => {
        if (queues.get(sessionID) === next) queues.delete(sessionID);
      });
    };

    const markStarted = (sessionID: string, detail?: string): void => {
      if (startedSessions.has(sessionID)) return;
      startedSessions.add(sessionID);
      enqueue(sessionID, "start", { cwd, detail });
    };

    const markEnded = (sessionID: string): void => {
      if (!startedSessions.delete(sessionID)) return;
      enqueue(sessionID, "end", { cwd });
    };

    // A user prompt begins a turn. This also covers sessions that existed
    // before the plugin loaded, when no `session.created` event arrives.
    const promptRegistration = await ctx.session.hook("prompt", (event) => {
      const sessionID = asSessionID(event.sessionID);
      markStarted(sessionID);
      enqueue(sessionID, "thinking", { cwd, detail: "Thinking" });
    });

    // Session lifecycle and permission events. These are the main source of
    // truth; they map cleanly onto OpenCode's execution states.
    const controller = new AbortController();

    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({
          signal: controller.signal,
          types: [
            "session.created",
            "session.execution.started",
            "session.execution.succeeded",
            "session.execution.failed",
            "session.execution.interrupted",
            "session.retry.scheduled",
            "session.deleted",
            "permission.asked",
            "permission.replied",
          ],
        })) {
          switch (event.type) {
            case "session.created": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID, "Session started");
              break;
            }

            case "session.execution.started": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID);
              enqueue(sessionID, "working", { cwd, detail: "Working" });
              break;
            }

            case "session.execution.succeeded": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID);
              enqueue(sessionID, "done", { cwd });
              break;
            }

            case "session.execution.failed": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID);
              enqueue(sessionID, "error", { cwd, detail: event.data.error.message });
              break;
            }

            case "session.execution.interrupted": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID);
              enqueue(sessionID, "done", { cwd, detail: "Interrupted" });
              break;
            }

            case "session.retry.scheduled": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID);
              enqueue(sessionID, "error", { cwd, detail: event.data.error.message });
              break;
            }

            case "session.deleted": {
              const sessionID = asSessionID(event.data.sessionID);
              markEnded(sessionID);
              break;
            }

            case "permission.asked": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID);
              enqueue(sessionID, "waiting", {
                cwd,
                detail: event.data.message ?? `Approval needed: ${event.data.action}`,
              });
              break;
            }

            case "permission.replied": {
              const sessionID = asSessionID(event.data.sessionID);
              markStarted(sessionID);
              enqueue(sessionID, "working", { cwd, detail: "Permission answered" });
              break;
            }
          }
        }
      } catch {
        // Aborted during plugin cleanup, or the event stream is unavailable.
      }
    })();

    return async () => {
      controller.abort();
      await promptRegistration.dispose();
      await Promise.all([...queues.values()]);
      await Promise.all(
        [...startedSessions].map((sessionID) =>
          send("end", { session: sessionID, cwd }),
        ),
      );
      startedSessions.clear();
    };
  },
});
