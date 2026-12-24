import { Ionicons } from "@expo/vector-icons";
import { Href, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import Animated from "react-native-reanimated";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ListingRow } from "@/src/components/shop/ListingCards";
import { useShopRoutes } from "@/src/components/shop/routes";
import { AppText, Chip, EmptyState, ErrorState, FadeScroll, Header, LoadingState } from "@/src/components/ui";
import { dealLabel, TYPE_LABEL_PLURAL } from "@/src/data/shopPricing";
import { usePressScale } from "@/src/motion";
import { profileRoute } from "@/src/navigation/routes";
import { useData } from "@/src/store/DataContext";
import { avatar, color, layout, spacing } from "@/src/theme";
import type { ListingType } from "@/src/types/shop";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";

/** A producer's storefront: who they are, their deal and everything they sell. */
export default function Storefront() {
  const { producerId } = useLocalSearchParams<{ producerId: string }>();
  const router = useRouter();
  useStopPreviewOnBlur();
  const routes = useShopRoutes();
  const { getShopProducer, listingsByProducer, loadProfile, profileStatus } = useData();
  const status = profileStatus(String(producerId));
  useEffect(() => { void loadProfile(String(producerId)); }, [loadProfile, producerId]);
  const producer = getShopProducer(String(producerId));
  const items = listingsByProducer(String(producerId));
  const [type, setType] = useState<ListingType | "all">("all");
  const heroPress = usePressScale();
  const types = useMemo(() => Array.from(new Set(items.map((l) => l.type))), [items]);
  const shown = useMemo(() => [...items].filter((l) => type === "all" || l.type === type).sort((a, b) => Number(Boolean(b.local)) - Number(Boolean(a.local)) || b.plays - a.plays), [items, type]);
  const deal = items.find((l) => l.bulkDeal)?.bulkDeal ?? null;
  const back = () => (router.canGoBack() ? router.back() : router.replace(routes.home));

  if (!producer) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <Header title="Shop" onBack={back} />
        {status === "loading" ? <LoadingState label="Loading shop" /> : status === "error" ? (
          <ErrorState title="Couldn't load this shop" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: () => void loadProfile(String(producerId)) }} />
        ) : <EmptyState fill icon="storefront-outline" title="Shop not found" action={{ label: "Browse the Shop", onPress: () => router.replace(routes.home) }} />}
      </SafeAreaView>
    );
  }

  const followers = producer.followers >= 1000 ? `${(producer.followers / 1000).toFixed(1)}k` : String(producer.followers);

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-store">
      <Header title="Shop" onBack={back} />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* The seller's name and avatar open their profile (lane U). */}
        <Pressable
          onPress={() => router.push(profileRoute(producer.id) as Href)}
          accessibilityRole="link"
          accessibilityLabel={`${producer.name}, open profile`}
          onPressIn={heroPress.onPressIn}
          onPressOut={heroPress.onPressOut}
          testID="store-profile"
        >
          <Animated.View style={[styles.hero, heroPress.style]}>
          <View style={[styles.avatar, { backgroundColor: producer.color }]}>
            <AppText variant="title" style={styles.initial}>{producer.name.charAt(0)}</AppText>
          </View>
          <View style={styles.flex}>
            <AppText variant="heading">{producer.name}</AppText>
            <AppText variant="meta" tone="secondary">{producer.handle}{producer.location ? `  ·  ${producer.location}` : ""}</AppText>
            <AppText variant="meta" tone="secondary">{followers} followers  ·  {items.length} for sale</AppText>
          </View>
          <Ionicons name="chevron-forward" size={16} color={color.outline} />
          </Animated.View>
        </Pressable>
        <AppText variant="body" tone="secondary" style={styles.gutter}>{producer.bio}</AppText>
        {deal ? (
          <View style={styles.deal}>
            <Ionicons name="pricetag-outline" size={16} color={color.primary} />
            <AppText variant="meta">{dealLabel(deal)} across their shop</AppText>
          </View>
        ) : null}
        {types.length > 1 ? (
          <FadeScroll contentContainerStyle={styles.chips}>
            <Chip label="All" role="tab" selected={type === "all"} onPress={() => setType("all")} />
            {types.map((t) => <Chip key={t} label={TYPE_LABEL_PLURAL[t]} role="tab" selected={type === t} onPress={() => setType(t)} />)}
          </FadeScroll>
        ) : null}
        <View>
          {shown.length ? shown.map((l, i) => <ListingRow key={l.id} listing={l} index={i} showProducer={false} />) : (
            <EmptyState icon="pricetag-outline" title="Nothing for sale yet" />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  body: { paddingBottom: layout.scrollEnd, gap: spacing.md },
  gutter: { paddingHorizontal: layout.gutter },
  hero: { flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingHorizontal: layout.gutter, paddingTop: spacing.sm },
  avatar: { width: avatar.xl, height: avatar.xl, borderRadius: avatar.xl / 2, alignItems: "center", justifyContent: "center" },
  initial: { color: color.text },
  deal: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: layout.gutter },
  chips: { gap: spacing.sm, paddingHorizontal: layout.gutter, paddingVertical: spacing.xs },
});
