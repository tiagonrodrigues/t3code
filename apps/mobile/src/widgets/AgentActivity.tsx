import { HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import type { ComponentProps } from "react";
import {
  accessibilityElement,
  accessibilityLabel,
  activityBackgroundTint,
  font,
  foregroundStyle,
  frame,
  layoutPriority,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  multilineTextAlignment,
  padding,
  resizable,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import {
  createLiveActivity,
  type LiveActivityComponent,
  type LiveActivityLayout,
} from "expo-widgets";

type LiveActivityEnvironment = Parameters<LiveActivityComponent<AgentActivityProps>>[1];

export type AgentActivityPhase =
  | "starting"
  | "running"
  | "waiting_for_approval"
  | "waiting_for_input"
  | "completed"
  | "failed"
  | "stale";

export interface AgentActivityRowProps {
  readonly environmentId: string;
  readonly threadId: string;
  readonly projectTitle: string;
  readonly threadTitle: string;
  readonly modelTitle: string;
  readonly phase: AgentActivityPhase;
  readonly status: string;
  readonly updatedAt: string;
  readonly deepLink: string;
  /** ISO times the phone counts from on its own; older relays omit them. */
  readonly runStartedAt?: string;
  readonly waitingSince?: string;
  readonly requestKind?: string;
  readonly runEndedAt?: string;
  readonly branch?: string;
}

/**
 * Copy for the widget extension, which runs without the app's catalogs. Count-keyed tables hold
 * one string per count. Live Activities updated by push have none and fall back to English.
 */
export interface AgentActivityText {
  readonly outOfDate: string;
  readonly failed: string;
  readonly done: string;
  readonly workFailed: string;
  readonly workCompleted: string;
  readonly statusOutOfDate: string;
  readonly approval: string;
  readonly input: string;
  readonly noActiveAgents: string;
  readonly activeAgents: Readonly<Record<string, string>>;
  readonly active: Readonly<Record<string, string>>;
  readonly needAttention: Readonly<Record<string, string>>;
  readonly needYou: Readonly<Record<string, string>>;
  readonly working?: string;
  readonly starting?: string;
  readonly needsApproval?: string;
  readonly needsReply?: string;
  readonly approve?: string;
  readonly reply?: string;
  readonly waitingForYou?: string;
  readonly runTime?: string;
  readonly sinceLastUpdate?: string;
  readonly noUpdate?: string;
  readonly wasWorking?: string;
  readonly more?: Readonly<Record<string, string>>;
  readonly requestKinds?: Readonly<Record<string, string>>;
}

export interface AgentActivityProps {
  readonly text?: AgentActivityText;
  readonly title: string;
  readonly subtitle: string;
  readonly activeCount: number;
  readonly updatedAt: string;
  readonly activities: ReadonlyArray<AgentActivityRowProps>;
}

// Widget serialization excludes module helpers; use only imported view/modifier factories.
function AgentActivity(
  props: AgentActivityProps,
  environment: LiveActivityEnvironment,
): LiveActivityLayout {
  "widget";

  const text = props.text;
  // Hierarchical foregrounds inherit system tint and vibrancy.
  type Foreground = Parameters<typeof foregroundStyle>[0];
  const primaryForeground = { type: "hierarchical", style: "primary" } as const;
  const secondaryForeground = { type: "hierarchical", style: "secondary" } as const;
  const monochrome =
    environment.widgetRenderingMode === "accented" || environment.widgetRenderingMode === "vibrant";
  const stale = environment.isStale;

  // iPhone uses dark Live Activity material, macOS light; choose the web palette variant by color scheme.
  const isLightScheme = environment.colorScheme === "light";
  const phaseTint = (phase: AgentActivityPhase | undefined): Foreground => {
    if (environment.isLuminanceReduced) {
      return secondaryForeground;
    }
    if (monochrome) {
      return primaryForeground;
    }
    switch (phase) {
      case "waiting_for_approval":
        return isLightScheme ? "#d97706" : "#fcd34d";
      case "waiting_for_input":
        return isLightScheme ? "#4f46e5" : "#a5b4fc";
      case "failed":
        return isLightScheme ? "#dc2626" : "#fca5a5";
      case "completed":
        return isLightScheme ? "#059669" : "#6ee7b7";
      case "stale":
        return secondaryForeground;
      case "starting":
      case "running":
      default:
        return isLightScheme ? "#0284c7" : "#7dd3fc";
    }
  };

  // English fallbacks: Live Activities updated by push carry no translated text.
  const copy = {
    working: text?.working ?? "Working",
    starting: text?.starting ?? "Starting",
    needsApproval: text?.needsApproval ?? "Needs approval",
    needsReply: text?.needsReply ?? "Needs your reply",
    approval: text?.approval ?? "Approval",
    input: text?.input ?? "Input",
    approve: text?.approve ?? "Approve",
    reply: text?.reply ?? "Reply",
    failed: text?.failed ?? "Failed",
    done: text?.done ?? "Done",
    waitingForYou: text?.waitingForYou ?? "waiting for you",
    runTime: text?.runTime ?? "run time",
    sinceLastUpdate: text?.sinceLastUpdate ?? "since last update",
    noUpdate: text?.noUpdate ?? "No update",
    wasWorking: text?.wasWorking ?? "Was working",
    more: (count: number) => text?.more?.[String(count)] ?? `+${count} more`,
    requestKind: (kind: string) =>
      text?.requestKinds?.[kind] ??
      (
        {
          command: "wants to run a command",
          "file-change": "wants to edit files",
          "file-read": "wants to read files",
          permission: "asks for permission",
          user_input: "has a question",
        } as Readonly<Record<string, string>>
      )[kind] ??
      "wants to use a tool",
  };

  const isAttention = (phase: AgentActivityPhase) =>
    phase === "waiting_for_approval" || phase === "waiting_for_input";
  const isTerminal = (phase: AgentActivityPhase) => phase === "completed" || phase === "failed";
  // An expired card no longer knows whether in-flight work still runs; finished rows stay true.
  const shownPhase = (phase: AgentActivityPhase): AgentActivityPhase =>
    stale && !isTerminal(phase) ? "stale" : phase;
  const phasePriority = (phase: AgentActivityPhase): number => {
    if (isAttention(phase)) return 0;
    if (phase === "failed") return 1;
    if (phase === "running" || phase === "starting") return 2;
    return 3;
  };
  const ordered = [...props.activities].sort(
    (a, b) => phasePriority(a.phase) - phasePriority(b.phase),
  );
  const hero = ordered[0];
  const others = ordered.slice(1);
  const heroPhase = hero ? shownPhase(hero.phase) : "running";
  const tint = phaseTint(heroPhase);
  const allDone = props.activeCount === 0;

  const toDate = (iso: string | undefined): Date | null => {
    if (!iso) return null;
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const formatDuration = (start: Date, end: Date): string => {
    const total = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = String(total % 60).padStart(2, "0");
    return hours > 0
      ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
      : `${minutes}:${seconds}`;
  };

  // A live clock counts up on the phone from `since`; a frozen one is a finished run's length.
  type Clock =
    | { readonly since: Date; readonly caption: string }
    | { readonly frozen: string; readonly caption: string };
  const clockFor = (row: AgentActivityRowProps | undefined): Clock | null => {
    if (!row) return null;
    if (stale && !isTerminal(row.phase)) {
      const since = toDate(props.updatedAt);
      return since ? { since, caption: copy.sinceLastUpdate } : null;
    }
    if (isAttention(row.phase)) {
      const since = toDate(row.waitingSince);
      return since ? { since, caption: copy.waitingForYou } : null;
    }
    if (isTerminal(row.phase)) {
      const start = toDate(row.runStartedAt);
      const end = toDate(row.runEndedAt);
      return start && end ? { frozen: formatDuration(start, end), caption: copy.runTime } : null;
    }
    const since = toDate(row.runStartedAt);
    return since ? { since, caption: "" } : null;
  };
  // Timer text claims all offered width in a Live Activity, so every clock gets a fixed frame.
  const renderClock = (clock: Clock, size: number, color: Foreground, width: number) =>
    "since" in clock ? (
      <Text
        date={clock.since}
        dateStyle="timer"
        modifiers={[
          font({ weight: "semibold", size }),
          monospacedDigit(),
          foregroundStyle(color),
          multilineTextAlignment("trailing"),
          lineLimit(1),
          minimumScaleFactor(0.7),
          frame({ width, alignment: "trailing" }),
        ]}
      />
    ) : (
      <Text
        modifiers={[
          font({ weight: "semibold", size }),
          monospacedDigit(),
          foregroundStyle(color),
          lineLimit(1),
        ]}
      >
        {clock.frozen}
      </Text>
    );

  const phaseLabel = (phase: AgentActivityPhase): string => {
    switch (phase) {
      case "waiting_for_approval":
        return copy.needsApproval;
      case "waiting_for_input":
        return copy.needsReply;
      case "failed":
        return copy.failed;
      case "completed":
        return copy.done;
      case "stale":
        return copy.noUpdate;
      case "starting":
        return copy.starting;
      case "running":
      default:
        return copy.working;
    }
  };
  const shortLabel = (phase: AgentActivityPhase): string => {
    switch (phase) {
      case "waiting_for_approval":
        return copy.approval;
      case "waiting_for_input":
        return copy.input;
      case "stale":
        return copy.noUpdate;
      default:
        return phaseLabel(phase);
    }
  };
  const requestLabel = (kind: string | undefined): string | null =>
    kind ? copy.requestKind(kind) : null;
  const metaFor = (row: AgentActivityRowProps): string => {
    const request = isAttention(row.phase) && !stale ? requestLabel(row.requestKind) : null;
    if (request) return `${row.projectTitle} · ${request}`;
    return row.branch ? `${row.projectTitle} · ${row.branch}` : row.projectTitle;
  };

  // Widget taps target the containing app, so its production scheme is safe in every build.
  const deepLinkRow = ordered.find((row) => isAttention(row.phase)) ?? hero;
  const deepLink =
    deepLinkRow && deepLinkRow.deepLink.startsWith("/") && !deepLinkRow.deepLink.startsWith("//")
      ? `t3code://${deepLinkRow.deepLink.slice(1)}`
      : null;
  const linkModifiers = deepLink ? [widgetURL(deepLink)] : [];

  type SFName = NonNullable<ComponentProps<typeof Image>["systemName"]>;
  const phaseSymbol = (phase: AgentActivityPhase): SFName => {
    switch (phase) {
      case "waiting_for_approval":
        return "exclamationmark.circle.fill";
      case "waiting_for_input":
        return "questionmark.circle.fill";
      case "failed":
        return "xmark.octagon.fill";
      case "completed":
        return "checkmark.circle.fill";
      case "starting":
        return "circle.dotted";
      case "stale":
        return "clock.arrow.circlepath";
      case "running":
      default:
        // Matches the thread list's Working indicator.
        return "circle.dashed";
    }
  };

  // SF Symbols, like the logo, ignore frame/foregroundStyle applied directly to
  // the image; size + tint them through a container the resizable symbol fills.
  const renderGlyph = (
    systemName: SFName,
    size: number,
    color: Foreground,
    modifiers: typeof linkModifiers = [],
  ) => (
    <HStack
      modifiers={[frame({ width: size, height: size }), foregroundStyle(color), ...modifiers]}
    >
      <Image systemName={systemName} modifiers={[resizable()]} />
    </HStack>
  );
  const renderLogo = (height: number, color: Foreground, modifiers: typeof linkModifiers = []) => (
    <HStack
      modifiers={[frame({ width: height * 1.5, height }), foregroundStyle(color), ...modifiers]}
    >
      <Image assetName="T3Mark" modifiers={[resizable()]} />
    </HStack>
  );

  const heroClock = clockFor(hero);
  const heroClockColor = heroPhase === "stale" ? secondaryForeground : tint;

  const renderOtherRow = (row: AgentActivityRowProps) => {
    const phase = shownPhase(row.phase);
    const color = phaseTint(phase);
    const clock = phase === "stale" ? null : clockFor(row);
    return (
      <HStack spacing={7} alignment="center">
        {renderGlyph(phaseSymbol(phase), 12, color)}
        <Text
          modifiers={[
            font({ weight: "medium", size: 13 }),
            foregroundStyle(primaryForeground),
            lineLimit(1),
          ]}
        >
          {row.threadTitle}
        </Text>
        {/* Bare texts share shrinkage proportionally; frames here would prevent balanced truncation. */}
        <Text modifiers={[font({ size: 11 }), foregroundStyle(secondaryForeground), lineLimit(1)]}>
          {row.projectTitle}
        </Text>
        <Spacer minLength={8} />
        {phase === "stale" ? (
          <Text
            modifiers={[
              font({ size: 12 }),
              foregroundStyle(secondaryForeground),
              layoutPriority(1),
            ]}
          >
            {copy.wasWorking}
          </Text>
        ) : clock && !isAttention(row.phase) ? (
          renderClock(clock, 13, color, 58)
        ) : (
          <Text
            modifiers={[
              font({ weight: "semibold", size: 12 }),
              foregroundStyle(color),
              layoutPriority(1),
            ]}
          >
            {shortLabel(phase)}
          </Text>
        )}
      </HStack>
    );
  };
  const renderOthers = (maxRows: number) => {
    const shown = others.length > maxRows ? others.slice(0, maxRows - 1) : others;
    const hidden = others.length - shown.length;
    return (
      <VStack alignment="leading" spacing={5}>
        {shown[0] ? renderOtherRow(shown[0]) : null}
        {shown[1] ? renderOtherRow(shown[1]) : null}
        {shown[2] ? renderOtherRow(shown[2]) : null}
        {hidden > 0 ? (
          <Text modifiers={[font({ size: 12 }), foregroundStyle(secondaryForeground)]}>
            {copy.more(hidden)}
          </Text>
        ) : null}
      </VStack>
    );
  };

  const heroTitle = hero ? (
    <Text
      modifiers={[
        font({ weight: "semibold", size: 16 }),
        foregroundStyle(primaryForeground),
        lineLimit(1),
      ]}
    >
      {hero.threadTitle}
    </Text>
  ) : null;
  const heroMeta = hero ? (
    <Text modifiers={[font({ size: 13 }), foregroundStyle(secondaryForeground), lineLimit(1)]}>
      {metaFor(hero)}
    </Text>
  ) : null;

  // The compact Island stays one glance: a live clock while agents work, a word when they need you or end.
  const compactWord =
    heroPhase === "waiting_for_approval"
      ? copy.approve
      : heroPhase === "waiting_for_input"
        ? copy.reply
        : heroPhase === "failed"
          ? copy.failed
          : allDone
            ? copy.done
            : null;
  const compactAccessibility = hero ? `${phaseLabel(heroPhase)}, ${hero.threadTitle}` : "";

  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={0}
        modifiers={[
          padding({ all: 14 }),
          // A clear tint reveals iOS 26's glass material; older hosts keep the standard surface.
          activityBackgroundTint(environment.isLiquidGlassAvailable ? "clear" : null),
          ...linkModifiers,
        ]}
      >
        <HStack spacing={12} alignment="top">
          <VStack alignment="leading" spacing={3}>
            <HStack spacing={6} alignment="center">
              {renderGlyph(phaseSymbol(heroPhase), 15, tint)}
              <Text
                modifiers={[
                  font({ weight: "semibold", size: 13 }),
                  foregroundStyle(tint),
                  lineLimit(1),
                ]}
              >
                {phaseLabel(heroPhase)}
              </Text>
            </HStack>
            {heroTitle}
            {heroMeta}
          </VStack>
          <Spacer minLength={8} />
          {heroClock ? (
            <VStack alignment="trailing" spacing={1}>
              {renderClock(heroClock, 26, heroClockColor, 104)}
              {heroClock.caption ? (
                <Text
                  modifiers={[
                    font({ size: 11 }),
                    foregroundStyle(secondaryForeground),
                    lineLimit(1),
                  ]}
                >
                  {heroClock.caption}
                </Text>
              ) : null}
            </VStack>
          ) : (
            renderLogo(14, primaryForeground)
          )}
        </HStack>
        {others.length > 0 ? (
          <VStack alignment="leading" spacing={0} modifiers={[padding({ top: 10 })]}>
            {renderOthers(3)}
          </VStack>
        ) : null}
      </VStack>
    ),
    bannerSmall: (
      <VStack alignment="leading" spacing={4} modifiers={[padding({ all: 10 })]}>
        <HStack spacing={6} alignment="center">
          {renderGlyph(phaseSymbol(heroPhase), 13, tint)}
          <Text
            modifiers={[
              font({ weight: "semibold", size: 12 }),
              foregroundStyle(tint),
              lineLimit(1),
            ]}
          >
            {shortLabel(heroPhase)}
          </Text>
          <Spacer minLength={6} />
          {heroClock ? renderClock(heroClock, 12, heroClockColor, 52) : null}
        </HStack>
        {heroTitle}
      </VStack>
    ),
    compactLeading: renderLogo(14, tint, linkModifiers),
    compactTrailing: (
      <HStack
        modifiers={[
          accessibilityElement("ignore"),
          accessibilityLabel(compactAccessibility),
          ...linkModifiers,
        ]}
      >
        {heroPhase === "stale" ? (
          renderGlyph(phaseSymbol("stale"), 14, secondaryForeground)
        ) : compactWord ? (
          <Text
            modifiers={[
              font({ weight: "semibold", size: 13 }),
              foregroundStyle(tint),
              lineLimit(1),
              minimumScaleFactor(0.6),
            ]}
          >
            {compactWord}
          </Text>
        ) : heroClock ? (
          renderClock(heroClock, 13, tint, 50)
        ) : (
          renderGlyph(phaseSymbol(heroPhase), 14, tint)
        )}
      </HStack>
    ),
    minimal:
      heroClock && "since" in heroClock && !isAttention(heroPhase) && heroPhase !== "stale"
        ? renderClock(heroClock, 11, tint, 34)
        : renderGlyph(phaseSymbol(heroPhase), 14, tint, linkModifiers),
    expandedLeading: (
      <HStack spacing={6} alignment="center" modifiers={[padding({ leading: 4, vertical: 4 })]}>
        {renderGlyph(phaseSymbol(heroPhase), 15, tint)}
        <Text
          modifiers={[font({ weight: "semibold", size: 13 }), foregroundStyle(tint), lineLimit(1)]}
        >
          {shortLabel(heroPhase)}
        </Text>
      </HStack>
    ),
    expandedCenter: null,
    expandedTrailing: heroClock ? (
      <HStack modifiers={[padding({ trailing: 4, vertical: 4 })]}>
        {renderClock(heroClock, 17, heroClockColor, 72)}
      </HStack>
    ) : null,
    expandedBottom: (
      <VStack
        alignment="leading"
        spacing={2}
        modifiers={[
          padding({ vertical: 2, horizontal: 8 }),
          // A lone agent's title would otherwise center; keep the Island's leading edge.
          frame({ maxWidth: 1000, alignment: "leading" }),
          ...linkModifiers,
        ]}
      >
        {heroTitle}
        {heroMeta}
        {others.length > 0 ? (
          <VStack alignment="leading" spacing={0} modifiers={[padding({ top: 8 })]}>
            {renderOthers(2)}
          </VStack>
        ) : null}
      </VStack>
    ),
  };
}

export default createLiveActivity<AgentActivityProps>("AgentActivity", AgentActivity);
