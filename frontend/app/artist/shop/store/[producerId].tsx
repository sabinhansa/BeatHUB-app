import { Ionicons } from "@expo/vector-icons";
import { Href, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ProfileAvatar } from "@/src/components/profile/ProfileAvatar";
import { ListingRow } from "@/src/components/shop/ListingCards";
import { useShopRoutes } from "@/src/components/shop/routes";
import { useToast } from "@/src/components/ToastProvider";
import { AppText, Button, Chip, EmptyState, ErrorState, FadeScroll, Header, LoadingState, PressableScale } from "@/src/components/ui";
import { formatCount } from "@/src/feed/format";
import { dealLabel, TYPE_LABEL_PLURAL } from "@/src/data/shopPricing";
import { profileRoute } from "@/src/navigation/routes";
import { useApp } from "@/src/store/AppContext";
import { useData } from "@/src/store/DataContext";
import { avatar, color, layout, listingAccent, spacing } from "@/src/theme";
import type { ListingType } from "@/src/types/shop";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";

/** A producer's storefront: who they are, their deal and everything they sell. */
export default function Storefront() {
  const { producerId } = useLocalSearchParams<{ producerId: string }>();
  const router = useRouter();
  useStopPreviewOnBlur();
  const routes = useShopRoutes();
  const { getShopProducer, listingsByProducer, getProfile, isFollowing, loadProfile, profileStatus, setFollowing } = useData();
  const { user } = useApp();
  const { showToast } = useToast();
  const status = profileStatus(String(producerId));
  useEffect(() => { void loadProfile(String(producerId)); }, [loadProfile, producerId]);
  const producer = getShopProducer(String(producerId));
  const items = listingsByProducer(String(producerId));
  const [type, setType] = useState<ListingType | "all">("all");
  const types = useMemo(() => Array.from(new Set(items.map((l) => l.type))), [items]);
  const shown = useMemo(() => [...items].filter((l) => type === "all" || l.type === type).sort((a, b) => Number(Boolean(b.local)) - Number(Boolean(a.local)) || b.plays - a.plays), [items, type]);
  const deal = items.find((l) => l.bulkDeal)?.bulkDeal ?? null;
  const back = () => (router.canGoBack() ? router.back() : router.dismissTo(routes.home));

  if (!producer) {
    return (
      <SafeAreaView style={styles.root} edges={["top"]}>
        <Header title="Shop" onBack={back} />
        {status === "loading" ? <LoadingState label="Loading shop" /> : status === "error" ? (
          <ErrorState title="Couldn't load this shop" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: () => void loadProfile(String(producerId)) }} />
        ) : <EmptyState fill icon="storefront-outline" title="Shop not found" action={{ label: "Browse the Shop", onPress: () => router.dismissTo(routes.home) }} />}
      </SafeAreaView>
    );
  }

  const own = producer.id === user?.id;
  const following = isFollowing(producer.id);

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-store">
      <Header title="Shop" onBack={back} />
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <PressableScale
            onPress={() => router.push(profileRoute(producer.id) as Href)}
            accessibilityRole="link"
            accessibilityLabel={`${producer.name}, open profile`}
            style={[styles.person, styles.flex]}
            testID="store-profile"
          >
            <ProfileAvatar name={producer.name} seed={producer.handle.replace(/^@/, "")} uri={getProfile(producer.id)?.avatarUri} size={avatar.lg} />
            <View style={styles.flex}>
              <AppText variant="heading" numberOfLines={1}>{producer.name}</AppText>
              <AppText variant="meta" tone="secondary" numberOfLines={1}>{formatCount(producer.followers)} {producer.followers === 1 ? "follower" : "followers"}  ·  {items.length} for sale</AppText>
            </View>
          </PressableScale>
          {own ? (
            <Button label="Add" icon="add" size="sm" variant="secondary" accessibilityHint="Posts something new to your shop" onPress={() => router.push(routes.post)} testID="store-add" />
          ) : (
            <Button label={following ? "Following" : "Follow"} size="sm" variant={following ? "secondary" : "primary"} accessibilityHint={following ? `Stops following ${producer.name}` : `Follows ${producer.name}`} onPress={() => setFollowing(producer.id, !following, () => showToast("Couldn't update that follow. Try again.", "error"))} testID="store-follow" />
          )}
        </View>
        {producer.bio ? <AppText variant="body" tone="secondary" numberOfLines={3} style={styles.gutter}>{producer.bio}</AppText> : null}
        {deal ? (
          <View style={styles.deal}>
            <Ionicons name="pricetag-outline" size={16} color={color.keep} />
            <AppText variant="meta">{dealLabel(deal)} across their shop</AppText>
          </View>
        ) : null}
        {types.length > 1 ? (
          <FadeScroll contentContainerStyle={styles.chips}>
            <Chip label="All" role="tab" selected={type === "all"} onPress={() => setType("all")} />
            {types.map((t) => <Chip key={t} label={TYPE_LABEL_PLURAL[t]} accent={listingAccent[t]} role="tab" selected={type === t} onPress={() => setType(t)} />)}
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
  hero: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingHorizontal: layout.gutter, paddingTop: spacing.sm },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: layout.minTouch },
  deal: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: layout.gutter },
  chips: { gap: spacing.sm, paddingHorizontal: layout.gutter, paddingVertical: spacing.xs },
});
