import type { LiveActivityLayout } from "expo-widgets";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@expo/ui/swift-ui", () => ({
  HStack: "HStack",
  Image: "Image",
  Spacer: "Spacer",
  Text: "Text",
  VStack: "VStack",
}));

vi.mock("@expo/ui/swift-ui/modifiers", () => {
  const modifier = (value: unknown) => value;
  return {
    accessibilityElement: modifier,
    accessibilityLabel: modifier,
    activityBackgroundTint: modifier,
    font: modifier,
    foregroundStyle: modifier,
    frame: modifier,
    layoutPriority: modifier,
    lineLimit: modifier,
    minimumScaleFactor: modifier,
    monospacedDigit: modifier,
    multilineTextAlignment: modifier,
    padding: modifier,
    resizable: modifier,
    widgetURL: modifier,
  };
});

// Hand back the layout function so the test can render it with a chosen environment.
vi.mock("expo-widgets", () => ({
  createLiveActivity: (_name: string, layout: unknown) => layout,
}));

import AgentActivity, {
  type AgentActivityProps,
  type AgentActivityRowProps,
} from "./AgentActivity";

const render = AgentActivity as unknown as (
  props: AgentActivityProps,
  environment: unknown,
) => LiveActivityLayout;

function row(overrides: Partial<AgentActivityRowProps>): AgentActivityRowProps {
  return {
    environmentId: "env-1",
    threadId: "thread-1",
    projectTitle: "Project",
    threadTitle: "Thread",
    modelTitle: "Model",
    phase: "running",
    status: "Working",
    updatedAt: "2026-01-01T00:00:00.000Z",
    deepLink: "/threads/env-1/thread-1",
    ...overrides,
  };
}

const darkEnvironment = {
  colorScheme: "dark",
  isLuminanceReduced: false,
  isLiquidGlassAvailable: false,
  isStale: false,
  widgetRenderingMode: "fullColor",
};

describe("AgentActivity", () => {
  it("counts a working agent's time on the phone in the compact Island", () => {
    const layout = render(
      {
        title: "Agents",
        subtitle: "",
        activeCount: 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
        activities: [row({ runStartedAt: "2026-01-01T00:00:00.000Z" })],
      },
      darkEnvironment,
    );
    const compactTrailing = JSON.stringify(layout.compactTrailing);
    expect(compactTrailing).toContain('"dateStyle":"timer"');
    expect(compactTrailing).toContain('"date":"2026-01-01T00:00:00.000Z"');
  });

  it("leads with the agent that needs approval and counts how long it has waited", () => {
    const layout = render(
      {
        title: "Agents",
        subtitle: "",
        activeCount: 2,
        updatedAt: "2026-01-01T00:10:00.000Z",
        activities: [
          row({ runStartedAt: "2026-01-01T00:00:00.000Z" }),
          row({
            threadId: "thread-2",
            threadTitle: "Migrate auth",
            phase: "waiting_for_approval",
            status: "Approval",
            requestKind: "command",
            waitingSince: "2026-01-01T00:07:00.000Z",
          }),
        ],
      },
      darkEnvironment,
    );
    const banner = JSON.stringify(layout.banner);
    expect(banner.indexOf("Migrate auth")).toBeLessThan(banner.indexOf('"children":"Thread"'));
    expect(banner).toContain("Project · wants to run a command");
    expect(banner).toContain('"date":"2026-01-01T00:07:00.000Z"');
    expect(JSON.stringify(layout.compactTrailing)).toContain('"children":"Approve"');
  });

  it("shows a finished run's length frozen", () => {
    const layout = render(
      {
        title: "Agents",
        subtitle: "",
        activeCount: 0,
        updatedAt: "2026-01-01T00:20:00.000Z",
        activities: [
          row({
            phase: "completed",
            status: "Done",
            runStartedAt: "2026-01-01T00:00:00.000Z",
            runEndedAt: "2026-01-01T00:18:42.000Z",
          }),
        ],
      },
      darkEnvironment,
    );
    const banner = JSON.stringify(layout.banner);
    expect(banner).toContain('"children":"18:42"');
    expect(banner).not.toContain('"dateStyle":"timer"');
  });

  it("says how long the computer has been silent once the activity is stale", () => {
    const layout = render(
      {
        title: "Agents",
        subtitle: "",
        activeCount: 2,
        updatedAt: "2026-01-01T00:00:00.000Z",
        activities: [row({}), row({ threadId: "thread-2", phase: "starting" })],
      },
      { ...darkEnvironment, isStale: true },
    );
    const banner = JSON.stringify(layout.banner);
    expect(banner).toContain("No update");
    expect(banner).toContain("since last update");
    expect(banner).toContain("Was working");
    expect(JSON.stringify(layout.expandedLeading)).not.toContain('"children":"2"');
  });
});
