import { useRpc, useTranslation } from "@getpaseo/plugin/client";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { readRichImageRpc } from "../shared/contracts";
import { parseRich, type ImageSource, type RichBlock } from "../shared/rich";
import { messages } from "./i18n";
import type { Theme } from "./theme";

const IMAGE_HEIGHT = 280;

/**
 * Markdown with the images and tables of `shared/rich.ts`: what a sub-agent wrote is parsed there, and only what it lets
 * through is drawn. Everything else goes to the host's Markdown, already defanged.
 */
export function RichMarkdown({ theme, children }: { theme: Theme; children: string }) {
  const blocks = useMemo(() => parseRich(children), [children]);
  if (blocks.length === 1 && blocks[0]!.kind === "markdown") return <Markdown>{blocks[0]!.text}</Markdown>;
  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, index) => (
        <BlockView key={index} theme={theme} block={block} />
      ))}
    </View>
  );
}

function BlockView({ theme, block }: { theme: Theme; block: RichBlock }) {
  switch (block.kind) {
    case "markdown":
      return <Markdown>{block.text}</Markdown>;
    case "image":
      return <ImageView theme={theme} alt={block.alt} source={block.source} />;
    case "table":
      return <TableView theme={theme} block={block} />;
  }
}

const REASONS = { scheme: "reasonScheme", "too-large": "reasonTooLarge", format: "reasonFormat", invalid: "reasonInvalid" } as const;

function Note({ theme, text }: { theme: Theme; text: string }) {
  return <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontStyle: "italic" }}>{text}</Text>;
}

function Picture({ theme, uri, alt, onError }: { theme: Theme; uri: string; alt: string; onError: () => void }) {
  const { t } = useTranslation(messages);
  return (
    <Image
      source={{ uri }}
      accessibilityLabel={t("project_manager.rich.alt", { alt })}
      resizeMode="contain"
      onError={onError}
      style={{ width: "100%", height: IMAGE_HEIGHT, borderRadius: 6, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1 }}
    />
  );
}

function ImageView({ theme, alt, source }: { theme: Theme; alt: string; source: ImageSource }) {
  const { t } = useTranslation(messages);
  const [failed, setFailed] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const failure = (reason: string) => <Note theme={theme} text={t("project_manager.rich.failed", { reason })} />;
  if (failed) return failure(t("project_manager.rich.reasonRead"));
  switch (source.kind) {
    case "blocked":
      return failure(t(`project_manager.rich.${REASONS[source.reason]}`));
    case "data":
      return <Picture theme={theme} uri={source.uri} alt={alt} onError={() => setFailed(true)} />;
    case "local":
      return <LocalImage theme={theme} path={source.path} alt={alt} />;
    case "remote":
      return confirmed ? (
        <Picture theme={theme} uri={source.uri} alt={alt} onError={() => setFailed(true)} />
      ) : (
        <View style={{ gap: 4, alignItems: "flex-start" }}>
          <Pressable accessibilityRole="button" onPress={() => setConfirmed(true)} style={{ borderRadius: 7, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Text style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: "600" }}>{t("project_manager.rich.load", { host: source.host })}</Text>
          </Pressable>
          <Note theme={theme} text={alt ? `${alt} · ${t("project_manager.rich.loadHint")}` : t("project_manager.rich.loadHint")} />
        </View>
      );
  }
}

/** An image on the host: the server reads it (under its allowed roots) and sends it back as a data URL. */
function LocalImage({ theme, path, alt }: { theme: Theme; path: string; alt: string }) {
  const { t } = useTranslation(messages);
  const read = useRpc(readRichImageRpc);
  const [state, setState] = useState<{ status: "loading" } | { status: "ready"; uri: string } | { status: "error" }>({ status: "loading" });
  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    read({ path })
      .then((result) => live && setState({ status: "ready", uri: result.dataUrl }))
      .catch(() => live && setState({ status: "error" }));
    return () => {
      live = false;
    };
    // `read` changes identity between renders; the path alone decides when to read again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  if (state.status === "loading") return <Note theme={theme} text={t("project_manager.rich.loading")} />;
  if (state.status === "error") return <Note theme={theme} text={t("project_manager.rich.failed", { reason: t("project_manager.rich.reasonRead") })} />;
  return <Picture theme={theme} uri={state.uri} alt={alt} onError={() => setState({ status: "error" })} />;
}

function TableView({ theme, block }: { theme: Theme; block: Extract<RichBlock, { kind: "table" }> }) {
  const { t } = useTranslation(messages);
  const { header, align, rows } = block;
  const cell = (text: string, column: number, head: boolean, key: string) => (
    <View key={key} style={{ minWidth: 90, maxWidth: 280, paddingHorizontal: 8, paddingVertical: 4, borderRightWidth: 1, borderColor: theme.colors.border, backgroundColor: head ? theme.colors.surface1 : "transparent" }}>
      <Text selectable style={{ color: theme.colors.foreground, fontSize: 12, fontWeight: head ? "700" : "400", textAlign: align[column] ?? "left" }}>{text}</Text>
    </View>
  );
  return (
    <View style={{ gap: 4 }}>
      <ScrollView horizontal>
        <View style={{ borderWidth: 1, borderColor: theme.colors.border, borderRadius: 6, overflow: "hidden" }}>
          <View style={{ flexDirection: "row" }}>{header.map((text, column) => cell(text, column, true, `h${column}`))}</View>
          {rows.map((row, index) => (
            <View key={index} style={{ flexDirection: "row", borderTopWidth: 1, borderColor: theme.colors.border }}>
              {row.map((text, column) => cell(text, column, false, `${index}-${column}`))}
            </View>
          ))}
        </View>
      </ScrollView>
      {block.truncated ? <Note theme={theme} text={t("project_manager.rich.tableTruncated")} /> : null}
    </View>
  );
}
