import type { RelayAgentActivityAggregateState } from "@t3tools/contracts/relay";
import { msg } from "gt-react-native";

import { m, type MessageResolver } from "../i18n/messages";

import type { AgentActivityProps, AgentActivityText } from "./AgentActivity";

// The widget only refreshes while the app is open, so after this long it stops
// claiming an agent is still working. Matches the Live Activity's stale date.
export const AGENT_ACTIVITY_WIDGET_STALE_AFTER_MS = 10 * 60_000;

export type AgentActivityWidgetSource =
  | { readonly kind: "signed-out" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "loading" }
  | { readonly kind: "snapshot"; readonly aggregate: RelayAgentActivityAggregateState | null };

function countTable(maxCount: number, format: (count: number) => string) {
  return Object.fromEntries(
    Array.from({ length: maxCount }, (_, index) => [String(index + 1), format(index + 1)]),
  );
}

/** Translated widget copy, with count tables for counts up to `maxCount`. */
export function agentActivityText(
  maxCount: number,
  resolve: MessageResolver = m,
): AgentActivityText {
  return {
    outOfDate: resolve(msg("Out of date")),
    failed: resolve(msg("Failed", { $context: "agent work status" })),
    done: resolve(msg("Done", { $context: "agent work status" })),
    workFailed: resolve(msg("Agent work failed")),
    workCompleted: resolve(msg("Agent work completed")),
    statusOutOfDate: resolve(msg("Agent status out of date")),
    approval: resolve(msg("Approval", { $context: "agent waits for an approval" })),
    input: resolve(msg("Input", { $context: "agent waits for user input" })),
    noActiveAgents: resolve(msg("No active agents")),
    activeAgents: countTable(maxCount, (count) =>
      resolve(
        msg("{count, plural, one {{count} active agent} other {{count} active agents}}", {
          count,
        }),
      ),
    ),
    active: countTable(maxCount, (count) =>
      resolve(
        msg("{count, plural, one {{count} active} other {{count} active}}", {
          count,
          $context: "number of agents working",
        }),
      ),
    ),
    needAttention: countTable(maxCount, (count) =>
      resolve(
        msg("{count, plural, one {{count} needs attention} other {{count} need attention}}", {
          count,
        }),
      ),
    ),
    needYou: countTable(maxCount, (count) =>
      resolve(msg("{count, plural, one {{count} needs you} other {{count} need you}}", { count })),
    ),
    working: resolve(msg("Working", { $context: "agent work status" })),
    starting: resolve(msg("Starting", { $context: "agent work status" })),
    needsApproval: resolve(msg("Needs approval")),
    needsReply: resolve(msg("Needs your reply")),
    approve: resolve(
      msg("Approve", { $context: "Dynamic Island: an agent waits for an approval" }),
    ),
    reply: resolve(msg("Reply", { $context: "Dynamic Island: an agent waits for an answer" })),
    waitingForYou: resolve(msg("waiting for you", { $context: "caption under a timer" })),
    runTime: resolve(msg("run time", { $context: "caption under a finished run's duration" })),
    sinceLastUpdate: resolve(msg("since last update", { $context: "caption under a timer" })),
    noUpdate: resolve(msg("No update", { $context: "agent status unknown" })),
    noUpdateFromComputer: resolve(msg("No update from your computer")),
    wasWorking: resolve(msg("Was working", { $context: "last known agent status" })),
    more: countTable(maxCount, (count) =>
      resolve(msg("{count, plural, one {+{count} more} other {+{count} more}}", { count })),
    ),
    requestKinds: {
      command: resolve(msg("wants to run a command")),
      "file-change": resolve(msg("wants to edit files")),
      "file-read": resolve(msg("wants to read files")),
      permission: resolve(msg("asks for permission")),
      user_input: resolve(msg("has a question")),
    },
  };
}

export function agentActivityWidgetTimeline(
  source: AgentActivityWidgetSource,
  now: number,
  resolve: MessageResolver = m,
) {
  const updatedAt = new Date(now).toISOString();
  if (source.kind !== "snapshot" || !source.aggregate) {
    const props: AgentActivityProps = {
      text: agentActivityText(0, resolve),
      title: "T3 Code",
      subtitle:
        source.kind === "signed-out"
          ? resolve(msg("Sign in to {product} to see agents", { product: "T3 Connect" }))
          : source.kind === "unavailable"
            ? resolve(msg("Couldn't reach {product}", { product: "T3 Connect" }))
            : source.kind === "loading"
              ? resolve(msg("Loading agents…"))
              : resolve(msg("No active agents")),
      activeCount: 0,
      updatedAt,
      activities: [],
    };
    return [{ date: new Date(now), props }];
  }

  const { aggregate } = source;
  const props: AgentActivityProps = {
    text: agentActivityText(Math.max(aggregate.activeCount, aggregate.activities.length), resolve),
    title: aggregate.title,
    subtitle: aggregate.subtitle,
    activeCount: aggregate.activeCount,
    updatedAt: aggregate.updatedAt,
    activities: aggregate.activities,
  };
  const hasInFlightRows = props.activities.some(
    (row) => row.phase !== "completed" && row.phase !== "failed",
  );
  if (!hasInFlightRows) {
    return [{ date: new Date(now), props }];
  }
  const staleProps: AgentActivityProps = {
    ...props,
    activities: props.activities.map((row) =>
      row.phase === "completed" || row.phase === "failed"
        ? row
        : { ...row, phase: "stale", status: resolve(msg("Out of date")) },
    ),
  };
  return [
    { date: new Date(now), props },
    { date: new Date(now + AGENT_ACTIVITY_WIDGET_STALE_AFTER_MS), props: staleProps },
  ];
}
