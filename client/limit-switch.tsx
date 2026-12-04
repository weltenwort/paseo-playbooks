import { useRpc, useTranslation } from "@getpaseo/plugin/client";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { setLimitSwitchRpc } from "../shared/contracts";
import { messages } from "./i18n";
import { semanticColor } from "./semantic-colors";
import { DETAIL_MAX_WIDTH, TEXT } from "./spacing";
import type { Theme } from "./theme";

/**
 * The per-project switch of a limit (ADR 2026-12-01-project-limit-switches): a line saying whether the limit applies to the project, with a link
 * to turn it off or back on. A manual switch with no expiry; the limits stay in the defaults, so turning it on again restores them as they were.
 */
export function LimitSwitch(props: { theme: Theme; projectId: string; kind: "burnRate" | "offHours"; off: boolean; onChanged: () => void }) {
  const { theme, projectId, kind, off, onChanged } = props;
  const { t } = useTranslation(messages);
  const setSwitch = useRpc(setLimitSwitchRpc);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const muted = theme.colors.foregroundMuted;
  const state = t(`limitSwitch.${kind}${off ? "Off" : "On"}`);
  return (
    <View style={{ gap: 2, maxWidth: DETAIL_MAX_WIDTH }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <Text style={{ color: off ? semanticColor(theme, "paused") : theme.colors.foreground, ...TEXT.body, fontWeight: "600" }}>{state}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t(off ? "limitSwitch.turnOn" : "limitSwitch.turnOff")}: ${state}`}
          disabled={busy}
          hitSlop={6}
          onPress={() => {
            setBusy(true);
            setError(null);
            setSwitch({ projectId, kind, off: !off })
              .then(onChanged)
              .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : String(failure)))
              .finally(() => setBusy(false));
          }}
        >
          <Text style={{ color: theme.colors.accent, fontSize: 12, opacity: busy ? 0.5 : 1 }}>{t(off ? "limitSwitch.turnOn" : "limitSwitch.turnOff")}</Text>
        </Pressable>
      </View>
      <Text style={{ color: muted, ...TEXT.small }}>{t(`limitSwitch.${kind}Hint`)}</Text>
      {error ? <Text style={{ color: muted, ...TEXT.small }}>{t("limitSwitch.failed", { error })}</Text> : null}
    </View>
  );
}
