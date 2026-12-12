// Feed-owned route builders. The Shop listing route belongs to the marketplace lane; the feed only
// navigates to it (`router.push`), so the path is built here rather than in the shared route map.

/** The Shop listing for a beat: License on a feed post or a detail screen opens it. */
export const shopListingPath = (beatId: string) => `/artist/shop/listing/${encodeURIComponent(beatId)}`;
