import type { SubscriptionEvent } from "@getpaseo/plugin";
import { useRpc, useSubscription, type PluginButtonContentProps } from "@getpaseo/plugin/client";
import { TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { confirmTitle, MAX_TITLE_LENGTH, previewTitle } from "../shared/title-rpc.ts";

type AgentPopoverProps = Extract<PluginButtonContentProps, { context: "agent" }>;
type Preview = SubscriptionEvent<typeof previewTitle>;

export function SessionTitlePopover(props: PluginButtonContentProps) {
  return props.context === "agent"
    ? <TitleEditor key={`${props.workspaceId}:${props.agentId}`} {...props} />
    : null;
}

function TitleEditor({ agentId, workspaceId, theme, close }: AgentPopoverProps) {
  const colors = theme.colors;
  const saveTitle = useRpc(confirmTitle);
  const toast = useToast();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  const loading = useSubscription(previewTitle, { agentId, workspaceId, attempt: retry }, (result) => {
    setValue((result.suggestion ?? result.currentTitle ?? "").slice(0, MAX_TITLE_LENGTH));
    setPreview(result);
  });
  const loadError = loading.status === "error" ? loading.error.message
    : loading.status === "closed" && !preview ? "Could not load a title suggestion." : null;
  const displayedError = error ?? loadError;

  async function save() {
    const title = value.trim();
    if (!preview || !title || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await saveTitle({
        agentId, workspaceId, title, currentTitle: preview.currentTitle, sidebarTitle: preview.sidebarTitle,
      });
      if (preview.sidebarTitle !== null && !result.sidebarUpdated) {
        toast.show("Session title saved. The sidebar title needs a separate update.", { variant: "warning" });
      } else {
        toast.show("Session title saved.", { variant: "success" });
      }
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the session title.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const retryAvailable = !preview && loadError !== null;
  const actionDisabled = !retryAvailable && (!preview || !value.trim() || saving);

  return (
    <View style={styles.body}>
      <Text style={[styles.label, { color: colors.foreground }]}>Session title</Text>
      {preview ? (
        <TextInput
          accessibilityLabel="Session title"
          value={value}
          onChangeText={(text) => { setValue(text); setError(null); }}
          editable={!saving}
          maxLength={MAX_TITLE_LENGTH}
          placeholder="Enter a title"
          placeholderTextColor={colors.foregroundMuted}
          selectTextOnFocus
          style={[styles.input, { color: colors.foreground, backgroundColor: colors.surface1, borderColor: colors.border }]}
        />
      ) : loadError ? null : (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.foregroundMuted }}>Finding a title...</Text>
      )}
      {preview?.notice && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.foregroundMuted }}>{preview.notice}</Text>
      )}
      {preview?.sidebarTitle != null && (
        <Text style={{ color: colors.foregroundMuted }}>This also renames the sidebar entry for this workspace.</Text>
      )}
      {displayedError && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{displayedError}</Text>}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={close} disabled={saving} style={styles.button}>
          <Text style={{ color: colors.foreground }}>Cancel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: actionDisabled, busy: saving }}
          disabled={actionDisabled}
          onPress={retryAvailable ? () => setRetry((attempt) => attempt + 1) : save}
          style={[styles.button, { backgroundColor: colors.accent, opacity: actionDisabled ? 0.55 : 1 }]}
        >
          <Text style={{ color: colors.accentForeground }}>
            {retryAvailable ? "Retry" : saving ? "Saving..." : "Confirm"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 10 },
  label: { fontSize: 15, fontWeight: "600" },
  input: { paddingHorizontal: 10, paddingVertical: 8, minHeight: 42, borderRadius: 8, borderWidth: 1 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  button: { paddingHorizontal: 13, paddingVertical: 8, minHeight: 36, justifyContent: "center", borderRadius: 8 },
});
