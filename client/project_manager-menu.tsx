import { useRpc, useTranslation } from "@getpaseo/plugin/client";
import { Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { listProjectManagersRpc, openProjectManagerRpc } from "../shared/contracts";
import { messages } from "./i18n";
import { semanticColor } from "./semantic-colors";
import type { Theme } from "./theme";

const managerKey = ["playbooks", "project-managers"] as const;

export function ProjectManagerMenu({ theme, compact, projects, openAgent }: {
  theme: Theme;
  compact: boolean;
  projects: readonly { projectId: string; label: string }[];
  openAgent: (agentId: string) => void | Promise<void>;
}) {
  const { t, locale } = useTranslation(messages);
  const toast = useToast();
  const client = useQueryClient();
  const list = useRpc(listProjectManagersRpc);
  const open = useRpc(openProjectManagerRpc);
  const [expanded, setExpanded] = useState(false);
  const managers = useQuery({
    queryKey: managerKey,
    queryFn: () => list({}),
    enabled: expanded,
    refetchInterval: 5_000,
  });
  const conversation = useMutation({
    mutationFn: async (projectId: string) => {
      const result = await open({ projectId });
      void client.invalidateQueries({ queryKey: managerKey });
      await openAgent(result.agentId);
    },
    onError: (error) => toast.error(t("cards.ppm.openFailed", { error: error.message })),
  });
  const statuses = new Map(managers.data?.managers.map(({ projectId, status }) => [projectId, status]));
  const rows = [...projects].sort((a, b) =>
    Number(statuses.has(b.projectId)) - Number(statuses.has(a.projectId)) ||
    a.label.localeCompare(b.label, locale) ||
    a.projectId.localeCompare(b.projectId),
  );
  const { colors } = theme;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("cards.ppm.name")}
        accessibilityState={{ expanded, busy: conversation.isPending }}
        disabled={conversation.isPending}
        onPress={() => setExpanded(!expanded)}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 8, borderWidth: 1, borderColor: expanded ? colors.accent : colors.border, paddingHorizontal: 10, paddingVertical: 6 }}
      >
        <Icon name="Bot" size={16} color={colors.foregroundMuted} />
        <Text style={{ color: colors.foregroundMuted, fontSize: 12, fontWeight: "600" }}>{t(compact ? "cards.ppm.short" : "cards.ppm.name")}</Text>
        <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={14} color={colors.foregroundMuted} />
      </Pressable>
      {expanded ? (
        <View accessibilityRole="menu" style={{ position: "absolute", top: 36, right: -40, zIndex: 20, width: 250, padding: 4, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface2, elevation: 6 }}>
          <ScrollView style={{ maxHeight: 300 }} keyboardShouldPersistTaps="handled">
            {managers.isPending || managers.isError || rows.length === 0 ? (
              <Text style={{ padding: 10, color: colors.foregroundMuted }}>
                {t(managers.isPending ? "cards.ppm.loading" : managers.isError ? "cards.ppm.listFailed" : "cards.ppm.empty")}
              </Text>
            ) : null}
            {!managers.isPending && rows.map((project, index) => {
              const status = statuses.get(project.projectId);
              const divider = !status && index > 0 && statuses.has(rows[index - 1]!.projectId);
              return (
                <View key={project.projectId} style={divider ? { borderTopWidth: 1, borderColor: colors.border, marginTop: 4, paddingTop: 4 } : undefined}>
                  <Pressable
                    accessibilityRole="menuitem"
                    accessibilityLabel={status ? t("cards.ppm.projectStatus", { project: project.label, status: t(`cards.ppm.${status}`) }) : project.label}
                    onPress={() => {
                      setExpanded(false);
                      conversation.mutate(project.projectId);
                    }}
                    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 6, backgroundColor: pressed ? colors.surface1 : "transparent" })}
                  >
                    <Text numberOfLines={1} style={{ color: colors.foreground, flex: 1 }}>{project.label}</Text>
                    {status ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: status === "idle" ? colors.foregroundMuted : semanticColor(theme, status === "attention" ? "done" : status) }} /> : null}
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}
