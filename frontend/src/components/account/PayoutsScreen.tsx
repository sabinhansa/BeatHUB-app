import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { FlatList, StyleSheet, TextInput, View } from "react-native";

import { PressableScale } from "@/src/components/shop/common";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, EmptyState, ErrorState, Header, LoadingState, Screen } from "@/src/components/ui";
import type { PayoutSummary, SaleRecord } from "@/src/contracts/commerce";
import { paymentError, payoutText, shortDate } from "@/src/data/commerceText";
import { formatPrice } from "@/src/data/shopPricing";
import { ROUTES } from "@/src/navigation/routes";
import { appReturnUrl, PaymentPage, reservePaymentPage, useTabReturn } from "@/src/services/paymentPage";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing, textStyles } from "@/src/theme";

const money = (cents: number) => (cents === 0 ? "$0" : formatPrice(cents));

const SETUP: Record<PayoutSummary["state"], { title: string; line: string; action: string }> = {
  none: { title: "Set up payouts to start selling", line: "Stripe checks who you are and where to send your money. People can't buy from you before that.", action: "Set up payouts" },
  incomplete: { title: "Finish setting up payouts", line: "Stripe still needs something from you, or is checking what you sent.", action: "Continue on Stripe" },
  ready: { title: "Payouts are on", line: "Stripe sends your money to your bank.", action: "Open Stripe" },
};

/** Live mode only: payout setup, what a seller earned, and every sale with its delivery and refund. */
export function PayoutsScreen() {
  const router = useRouter();
  const { commerce } = useData();
  const { showToast } = useToast();
  const [summary, setSummary] = useState<PayoutSummary | null>(null);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [setting, setSetting] = useState(false);
  const loadingMore = useRef(false);

  const readPayouts = commerce?.payouts;
  const readSales = commerce?.listSales;
  const load = useCallback(async () => {
    if (!readPayouts || !readSales) return;
    setFailure(null);
    try {
      const [next, page] = await Promise.all([readPayouts(), readSales({ limit: 20 })]);
      setSummary(next);
      setSales(page.items);
      setCursor(page.nextCursor);
    } catch (cause) {
      setFailure(paymentError(cause));
    }
  }, [readPayouts, readSales]);
  const latest = useRef(load);
  latest.current = load;
  // Only on arrival: the calls above change whenever a purchase does.
  useFocusEffect(useCallback(() => { void latest.current(); }, []));

  useTabReturn(() => void load());

  const more = async () => {
    if (!cursor || !readSales || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await readSales({ limit: 20, cursor });
      setSales((current) => [...current, ...page.items.filter((item) => !current.some(({ id }) => id === item.id))]);
      setCursor(page.nextCursor);
    } catch (cause) {
      showToast(paymentError(cause), "error");
    }
    loadingMore.current = false;
  };

  const setup = async () => {
    if (!commerce || setting) return;
    setSetting(true);
    let page: PaymentPage | null = null;
    try {
      page = reservePaymentPage();
      await page.open(await commerce.payoutSetup(appReturnUrl()));
      await load();
    } catch (cause) {
      page?.discard();
      showToast(paymentError(cause), "error");
    }
    setSetting(false);
  };

  const replace = (sale: SaleRecord) => {
    setSales((current) => current.map((item) => (item.id === sale.id ? sale : item)));
    void load();
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.artistProfile));
  const card = summary ? SETUP[summary.state] : null;
  return (
    <Screen padded={false} testID="payouts">
      <Header title="Sales and payouts" onBack={back} />
      {failure && !summary ? (
        <ErrorState title="Couldn't load your sales" message={failure} action={{ label: "Try again", onPress: () => void load() }} />
      ) : !summary || !card ? (
        <LoadingState label="Loading your sales…" />
      ) : (
        <FlatList
          data={sales}
          keyExtractor={(sale) => sale.id}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          onEndReached={() => void more()}
          ListHeaderComponent={
            <View style={styles.top}>
              {summary.state === "ready" ? null : (
                <View style={styles.card} testID="payouts-card">
                  <AppText variant="bodyStrong">{card.title}</AppText>
                  <AppText variant="meta" tone="secondary">{card.line}</AppText>
                  <Button label={card.action} icon="open-outline" loading={setting} onPress={() => void setup()} testID="payouts-setup" />
                </View>
              )}
              <View style={styles.balance}>
                <View style={styles.flex} accessible accessibilityLabel={`On its way: ${money(summary.pendingCents)}. Paid out so far: ${money(summary.sentCents)}`}>
                  <AppText variant="meta" tone="secondary">On its way to you</AppText>
                  <AppText variant="title">{money(summary.pendingCents)}</AppText>
                  <AppText variant="meta" tone="secondary">{money(summary.sentCents)} paid out so far</AppText>
                </View>
                {summary.state === "ready" ? <Button label={card.action} icon="open-outline" size="sm" variant="secondary" loading={setting} accessibilityHint={card.line} onPress={() => void setup()} testID="payouts-setup" /> : null}
              </View>
              <AppText variant="meta" tone="muted">
                BeatHUB keeps {summary.feeBps / 100}% of each sale. Files pay out 7 days after the sale, services once the buyer accepts.
              </AppText>
              <AppText variant="heading">Sales</AppText>
            </View>
          }
          ListEmptyComponent={<EmptyState icon="cash-outline" fill={false} title="No sales yet" message="Everything people buy from you shows up here." />}
          renderItem={({ item }) => <Sale sale={item} open={open === item.id} onToggle={() => setOpen(open === item.id ? null : item.id)} onChange={replace} />}
        />
      )}
    </Screen>
  );
}

function Sale({ sale, open, onToggle, onChange }: { sale: SaleRecord; open: boolean; onToggle: () => void; onChange: (sale: SaleRecord) => void }) {
  const { commerce } = useData();
  const { showToast } = useToast();
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"deliver" | "refund" | null>(null);
  const act = async (kind: "deliver" | "refund", run: () => Promise<SaleRecord>, done: string) => {
    if (busy) return;
    setBusy(kind);
    try {
      onChange(await run());
      setAsking(false);
      showToast(done, "success");
    } catch (cause) {
      showToast(paymentError(cause), "error");
    }
    setBusy(null);
  };
  const active = sale.status === "paid" && sale.paidCents > 0;
  const toDeliver = active && sale.service && !sale.service.acceptedAt;
  const buyer = sale.buyer?.displayName ?? "Closed account";
  return (
    <View style={styles.sale}>
      <PressableScale
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${sale.listingTitle}, sold to ${buyer}, you get ${money(sale.shareCents)}, ${payoutText(sale)}`}
        accessibilityState={{ expanded: open }}
        style={styles.row}
        testID={`sale-${sale.id}`}
      >
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={1}>{sale.listingTitle}</AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>{sale.optionName}  ·  {buyer}  ·  {shortDate(sale.purchasedAt)}</AppText>
          <AppText variant="meta" tone={toDeliver && !sale.service?.deliveredAt ? "primary" : "muted"} numberOfLines={1}>{payoutText(sale)}</AppText>
        </View>
        <AppText variant="bodyStrong">{money(sale.shareCents)}</AppText>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color={color.outline} />
      </PressableScale>
      {open ? (
        <View style={styles.card}>
          <AppText variant="meta" tone="secondary">Sold for {money(sale.paidCents)}, BeatHUB fee {money(sale.feeCents)}, you get {money(sale.shareCents)}.</AppText>
          {toDeliver ? (
            <>
              <TextInput
                value={note}
                onChangeText={setNote}
                multiline
                maxLength={2000}
                accessibilityLabel="Message and link for the buyer"
                placeholder="Message and link to the finished work"
                placeholderTextColor={color.outline}
                style={styles.input}
                testID="sale-note"
              />
              <Button label={sale.service?.deliveredAt ? "Send again" : "Mark as delivered"} disabled={!note.trim()} loading={busy === "deliver"} onPress={() => void act("deliver", () => commerce!.deliverService(sale.id, note.trim()), "Sent to the buyer")} testID="sale-deliver" />
            </>
          ) : null}
          {!active ? null : asking ? (
            <View style={styles.actions}>
              <Button label="Keep the sale" variant="secondary" onPress={() => setAsking(false)} />
              <Button label={`Refund ${money(sale.paidCents)}`} variant="danger" loading={busy === "refund"} onPress={() => void act("refund", () => commerce!.refundSale(sale.id), "Refund sent")} testID="sale-refund-confirm" />
            </View>
          ) : (
            <Button label="Refund the buyer" variant="danger" onPress={() => setAsking(true)} testID="sale-refund" />
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, paddingBottom: layout.scrollEnd, gap: spacing.sm },
  top: { gap: spacing.lg, paddingBottom: spacing.xs },
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: color.panel },
  balance: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  sale: { gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 72 },
  actions: { flexDirection: "row", gap: spacing.sm },
  input: { ...textStyles.body, minHeight: 72, padding: spacing.md, borderRadius: radius.md, backgroundColor: color.canvas, color: color.text, textAlignVertical: "top" },
});
