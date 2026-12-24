import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { CartSheet } from "@/src/components/shop/CartSheet";
import { CartButton, SectionTitle } from "@/src/components/shop/common";
import { activeFilterCount, applyFilters, CATEGORIES, DEFAULT_FILTERS } from "@/src/components/shop/filters";
import { FilterSheet } from "@/src/components/shop/FilterSheet";
import { ListingRow, ListingTile, ServiceCard } from "@/src/components/shop/ListingCards";
import { useShopRoutes } from "@/src/components/shop/routes";
import { SortPopover } from "@/src/components/shop/SortPopover";
import { AppText, Button, Chip, EmptyState, ErrorState, FadeScroll, Header, IconButton, LoadingState, SearchField } from "@/src/components/ui";
import { useScrollToTopOnTabPress } from "@/src/navigation/useScrollToTopOnTabPress";
import { useData } from "@/src/store/DataContext";
import { color, layout, radius, spacing } from "@/src/theme";
import type { ShopFilters, ShopSort } from "@/src/types/shop";
import { useStopPreviewOnBlur } from "@/src/components/shop/preview";

const KIT_TYPES = new Set(["drum_kit", "sample_pack", "loop", "midi_kit", "preset"]);
const FOR_YOU_GENRES = new Set(["R&B", "Lo-fi", "Afrobeat", "Pluggnb"]);

export default function ShopHome() {
  const router = useRouter();
  useStopPreviewOnBlur();
  const routes = useShopRoutes();
  const { listings, cart, shopReady, shopFailed, refreshShop } = useData();
  useFocusEffect(useCallback(() => { void refreshShop(false); }, [refreshShop]));
  const scroll = useRef<ScrollView>(null);
  useScrollToTopOnTabPress(() => scroll.current?.scrollTo({ y: 0, animated: true }));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [filters, setFilters] = useState<ShopFilters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<ShopSort>("popular");
  const [filterOpen, setFilterOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  const filterCount = activeFilterCount(filters);
  const browsing = query.trim() === "" && category === "all" && filterCount === 0;
  const results = useMemo(() => applyFilters(listings, query, category, filters, sort), [category, filters, listings, query, sort]);

  const shelves = useMemo(() => {
    const byPlays = [...listings].sort((a, b) => b.plays - a.plays);
    const byNew = [...listings].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    return {
      trending: byPlays.filter((l) => l.type === "beat").slice(0, 5),
      kits: byNew.filter((l) => KIT_TYPES.has(l.type)).slice(0, 8),
      services: byPlays.filter((l) => l.type === "service"),
      forYou: byNew.filter((l) => (l.type === "beat" && FOR_YOU_GENRES.has(l.genre)) || l.type === "acapella").slice(0, 6),
      fresh: byNew.filter((l) => l.local).slice(0, 4),
    };
  }, [listings]);

  const reset = () => { setQuery(""); setCategory("all"); setFilters(DEFAULT_FILTERS); };

  return (
    <SafeAreaView style={styles.root} edges={["top"]} testID="shop-home">
      {/* Post to Shop lives in the Create menu, so the header keeps two actions. */}
      <Header
        title="Shop"
        right={
          <>
            <IconButton icon="receipt-outline" size={layout.headerIcon} label="Purchases" onPress={() => router.push(routes.purchases)} testID="shop-purchases" />
            <CartButton count={cart.length} onPress={() => setCartOpen(true)} />
          </>
        }
      />

      <View style={styles.searchRow}>
        <SearchField value={query} onChange={setQuery} placeholder="Beats, kits, creators, BPM" label="Search the Shop" style={styles.flex} testID="shop-search" />
        <Pressable
          onPress={() => setFilterOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={filterCount ? `Filters, ${filterCount} on` : "Filters"}
          style={({ pressed }) => [styles.filterBtn, filterCount > 0 && styles.filterOn, pressed && styles.pressed]}
          testID="shop-filter-button"
        >
          <Ionicons name="options-outline" size={20} color={filterCount ? color.onPrimary : color.text} />
          {filterCount ? <AppText variant="count" tone="onPrimary">{filterCount}</AppText> : null}
        </Pressable>
      </View>

      <FadeScroll style={styles.chipsScroll} contentContainerStyle={styles.chips} accessibilityRole="tablist">
        {CATEGORIES.map((c) => (
          <Chip key={c.id} label={c.label} role="tab" selected={category === c.id} onPress={() => setCategory(c.id)} testID={`shop-cat-${c.id}`} />
        ))}
      </FadeScroll>

      {!shopReady && listings.length === 0 ? (
        <LoadingState label="Loading the Shop" />
      ) : shopFailed && listings.length === 0 ? (
        <ErrorState title="Couldn't load the Shop" message="Check your connection and try again." action={{ label: "Try again", icon: "refresh", onPress: () => void refreshShop(true), testID: "shop-retry" }} testID="shop-error" />
      ) : browsing && listings.length === 0 ? (
        <EmptyState fill icon="pricetag-outline" title="Nothing for sale yet" message="List a beat, kit or service and it shows up here." action={{ label: "Post to Shop", icon: "add", onPress: () => router.push(routes.post) }} testID="shop-empty" />
      ) : browsing ? (
        <ScrollView ref={scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {shelves.fresh.length ? (
            <>
              <SectionTitle title="Your new listings" />
              {shelves.fresh.map((l, i) => <ListingRow key={l.id} listing={l} index={i} />)}
            </>
          ) : null}
          <SectionTitle title="Trending beats" action="See all" onAction={() => { setCategory("beats"); setSort("popular"); }} testID="shop-see-beats" />
          {shelves.trending.map((l, i) => <ListingRow key={l.id} listing={l} index={i} rank={i + 1} />)}

          <SectionTitle title="New kits and packs" action="See all" onAction={() => { setCategory("kits"); setSort("newest"); }} />
          <FadeScroll contentContainerStyle={styles.shelf}>
            {shelves.kits.map((l, i) => <ListingTile key={l.id} listing={l} index={i} />)}
          </FadeScroll>

          <SectionTitle title="Services" action="See all" onAction={() => setCategory("services")} />
          <FadeScroll contentContainerStyle={styles.shelf}>
            {shelves.services.map((l, i) => <ServiceCard key={l.id} listing={l} index={i} />)}
          </FadeScroll>

          <SectionTitle title="For you" />
          {shelves.forYou.map((l, i) => <ListingRow key={l.id} listing={l} index={i} />)}
        </ScrollView>
      ) : (
        <ScrollView ref={scroll} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.resultsHead}>
            <AppText variant="meta" tone="secondary" style={styles.flex} accessibilityLiveRegion="polite">
              {results.length} {results.length === 1 ? "result" : "results"}
            </AppText>
            <SortPopover value={sort} onChange={setSort} />
          </View>
          {results.length === 0 ? (
            <EmptyState
              icon="search"
              title="Nothing matches yet"
              message="Try fewer words or loosen a filter."
              action={{ label: "Clear search and filters", onPress: reset }}
            />
          ) : (
            results.map((l, i) => <ListingRow key={l.id} listing={l} index={i} />)
          )}
          {results.length > 0 && filterCount > 0 ? (
            <Button label="Clear filters" variant="ghost" size="sm" onPress={() => setFilters(DEFAULT_FILTERS)} style={styles.clearFilters} />
          ) : null}
        </ScrollView>
      )}

      <FilterSheet
        visible={filterOpen}
        value={filters}
        onClose={() => setFilterOpen(false)}
        onApply={(next) => { setFilters(next); setFilterOpen(false); }}
        countFor={(draft) => applyFilters(listings, query, category, draft, sort).length}
      />
      <CartSheet visible={cartOpen} onClose={() => setCartOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.canvas },
  flex: { flex: 1 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: layout.gutter, paddingTop: spacing.xs },
  filterBtn: { height: layout.minTouch, minWidth: layout.minTouch, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: color.panel, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  filterOn: { backgroundColor: color.primary },
  pressed: { opacity: 0.7 },
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: spacing.sm, paddingHorizontal: layout.gutter, paddingVertical: spacing.md },
  body: { paddingBottom: layout.scrollEnd },
  shelf: { gap: spacing.md, paddingHorizontal: layout.gutter, paddingBottom: spacing.sm },
  resultsHead: { flexDirection: "row", alignItems: "center", paddingHorizontal: layout.gutter },
  clearFilters: { alignSelf: "center", marginTop: spacing.md },
});
