import { Ionicons } from "@expo/vector-icons";
import { Href, useRouter } from "expo-router";
import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import { haptic, PressableScale } from "@/src/components/shop/common";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button } from "@/src/components/ui";
import type { PurchaseRecord } from "@/src/contracts/commerce";
import { paymentError, refundText, shortDate } from "@/src/data/commerceText";
import { messagesWithPath } from "@/src/navigation/routes";
import { openDownload } from "@/src/services/paymentPage";
import { useData } from "@/src/store/DataContext";
import { codeStyle, color, layout, radius, spacing } from "@/src/theme";
import type { Purchase } from "@/src/types/shop";

interface LivePurchaseProps {
  purchase: Purchase;
  record: PurchaseRecord;
  /** What to do next with it, such as recording over the beat. */
  action?: React.ReactNode;
  /** What was bought and what the license allows. */
  children: React.ReactNode;
}

/** What the buyer can do with one purchase on a live session: files, license, delivery and canceling. */
export function LivePurchase({ purchase, record, action, children }: LivePurchaseProps) {
  const router = useRouter();
  const { commerce } = useData();
  const { showToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const act = async (key: string, run: () => Promise<void>, done?: string) => {
    if (busy || !commerce) return;
    haptic();
    setBusy(key);
    try {
      await run();
      if (done) showToast(done, "success");
    } catch (cause) {
      showToast(paymentError(cause), "error");
    }
    setBusy(null);
  };
  const save = (file: string | "licence") => act(file, async () => openDownload(await commerce!.download(record.id, file)));

  const { service, licence } = record;
  const gone = record.status === "refunded" || record.status === "refunding";
  return (
    <>
      {gone ? (
        <View style={styles.card} testID="purchase-refunded">
          <AppText variant="bodyStrong">{record.status === "refunding" ? "Your refund is on its way" : "Refunded"}</AppText>
          <AppText variant="meta" tone="secondary">
            {refundText(record.refundReason)}{record.status === "refunding" ? " Banks usually take 5 to 10 days." : ""}{licence ? " The license has ended." : ""}
          </AppText>
        </View>
      ) : null}

      {service && !gone ? (
        <View style={styles.card} testID="purchase-service">
          <AppText variant="bodyStrong">
            {service.acceptedAt ? "Delivered and accepted" : service.deliveredAt ? `Delivered ${shortDate(service.deliveredAt)}` : `Due ${service.dueAt ? shortDate(service.dueAt) : "soon"}`}
          </AppText>
          <AppText variant="meta" tone="secondary" selectable>
            {service.note ?? (record.canCancel ? "The creator is late. You can cancel and get your money back." : "Agree on the details in a message.")}
          </AppText>
          {service.deliveredAt && !service.acceptedAt ? (
            <Button label="Accept delivery" loading={busy === "accept"} onPress={() => void act("accept", () => commerce!.acceptDelivery(record.id), "Accepted. The creator gets paid.")} testID="purchase-accept" />
          ) : null}
          {!service.acceptedAt && purchase.producerId ? (
            <Button label={`Message ${purchase.producerName}`} icon="chatbubble-outline" variant="secondary" onPress={() => router.push(messagesWithPath(purchase.producerId) as Href)} testID="purchase-message" />
          ) : null}
        </View>
      ) : null}

      {(!gone && record.files.length > 0) || licence ? (
        <View style={styles.group}>
          <AppText variant="heading">Files</AppText>
          {(gone ? [] : purchase.files).map((file) => (
            <FileRow key={file.id} name={file.name} detail={`${file.format}  ·  ${file.sizeMb} MB`} busy={busy === file.id} onPress={() => void save(file.id!)} />
          ))}
          {licence ? <FileRow name="License agreement" detail={`PDF${licence.voided ? "  ·  Ended" : ""}`} busy={busy === "licence"} onPress={() => void save("licence")} testID="purchase-licence" /> : null}
        </View>
      ) : null}
      {gone ? null : action}
      {children}

      {record.canCancel ? (
        asking ? (
          <View style={styles.card}>
            <AppText variant="bodyStrong">Cancel this purchase?</AppText>
            <AppText variant="meta" tone="secondary">You get your money back{licence ? " and the license ends" : ""}.</AppText>
            <View style={styles.row}>
              <Button label="Keep it" variant="secondary" onPress={() => setAsking(false)} />
              <Button label="Cancel and refund" variant="danger" loading={busy === "cancel"} onPress={() => void act("cancel", () => commerce!.cancelPurchase(record.id))} testID="purchase-cancel-confirm" />
            </View>
          </View>
        ) : (
          <View style={styles.group}>
            {!service ? <AppText variant="meta" tone="muted">You can cancel until you download a file.</AppText> : null}
            <Button label="Cancel purchase" variant="danger" onPress={() => setAsking(true)} testID="purchase-cancel" />
          </View>
        )
      ) : null}
      <AppText variant="meta" tone="muted">
        Order <AppText variant="meta" tone="secondary" style={codeStyle}>{record.orderId.slice(-6).toUpperCase()}</AppText>
        {licence ? <>, license <AppText variant="meta" tone="secondary" style={codeStyle}>{licence.number}</AppText></> : null}
      </AppText>
    </>
  );
}

function FileRow({ name, detail, busy, onPress, testID }: { name: string; detail: string; busy: boolean; onPress: () => void; testID?: string }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={`Download ${name}`} accessibilityState={{ busy }} style={styles.file} testID={testID}>
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>{name}</AppText>
        <AppText variant="meta" tone="secondary">{busy ? "Getting your link…" : detail}</AppText>
      </View>
      <Ionicons name="download-outline" size={22} color={busy ? color.outline : color.text} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  group: { gap: spacing.sm },
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  file: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: Math.max(60, layout.minTouch), paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
});
