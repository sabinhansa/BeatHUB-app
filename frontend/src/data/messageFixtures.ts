import { avatarTones } from "@/src/theme/palette";
// Messages fixtures (lane M). One people directory built from the feed profiles and the Shop
// storefronts, so a name reads the same in the feed, the Shop and the inbox. Nobody carries an
// artist or producer role: everyone is one profile type. Seeded threads are written relative to
// "now" so the demo always looks recent. All names are fictional; no em dashes in copy.
import { FIXTURE_BEATS, FIXTURE_DEMOS, FIXTURE_PROFILES } from "@/src/data/sandboxFixtures";
import { artworkFor, SHOP_LISTINGS, SHOP_PRODUCERS } from "@/src/data/shopFixtures";
import { enabledTiers, formatPrice, priceLabel, TYPE_LABEL } from "@/src/data/shopPricing";
import type { ChatMessage, ChatProfile, ChatThread, MessageAttachment } from "@/src/types/messages";
import type { LicenseTierId, Listing, ServicePackageId } from "@/src/types/shop";

/** Avatar fills for feed profiles that have no storefront. Muted, flat, light text stays readable. */
const PROFILE_COLORS: Record<string, string> = {
  profile_bo: avatarTones[1],
  profile_cy: avatarTones[2],
  profile_dee: avatarTones[0],
};

/** Everyone you can message. Storefront data wins where a feed profile also sells in the Shop; other handles follow the Shop style (@adanightshift). */
export const CHAT_PEOPLE: ChatProfile[] = (() => {
  const byId = new Map<string, ChatProfile>();
  for (const p of FIXTURE_PROFILES) {
    byId.set(p.id, { id: p.id, name: p.displayName, handle: `@${p.displayName.toLowerCase().replace(/[^a-z0-9]/g, "")}`, color: PROFILE_COLORS[p.id] ?? avatarTones[0] });
  }
  for (const s of SHOP_PRODUCERS) byId.set(s.id, { id: s.id, name: s.name, handle: s.handle, color: s.color });
  return [...byId.values()];
})();

export function chatProfile(id: string): ChatProfile | undefined {
  return CHAT_PEOPLE.find((p) => p.id === id);
}

/** Initials for an avatar: "Ada Nightshift" -> "AN", "Kaiyo" -> "K". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?")[0]).toUpperCase();
}

const listingById = (id: string | null): Listing | undefined => SHOP_LISTINGS.find((l) => l.id === id);

// Attachment builders. Each snapshots what the card shows; ids keep it linked to the real item.

export function beatAttachment(beatId: string, listing: Listing | undefined = listingById(beatId)): MessageAttachment | null {
  const beat = FIXTURE_BEATS.find((b) => b.id === beatId);
  const title = beat?.title ?? listing?.title;
  if (!title) return null;
  const byline = beat?.author.displayName ?? listing?.producerName ?? "";
  return { kind: "beat", beatId, title, byline, artwork: listing?.artwork ?? artworkFor(title.length) };
}

export function listingAttachment(listing: Listing): MessageAttachment {
  return {
    kind: "listing",
    listingId: listing.id,
    listingType: listing.type,
    title: listing.title,
    byline: listing.producerName,
    artwork: listing.artwork,
    priceLabel: priceLabel(listing),
  };
}

export function demoAttachment(
  demo: { id: string; title: string; beatId: string | null; beatTitle?: string; byline: string },
  listing: Listing | undefined = listingById(demo.beatId),
): MessageAttachment {
  const beatTitle = demo.beatTitle ?? FIXTURE_BEATS.find((b) => b.id === demo.beatId)?.title ?? listing?.title ?? "a beat";
  return { kind: "demo", demoId: demo.id, title: demo.title, beatTitle, byline: demo.byline, artwork: listing?.artwork ?? artworkFor(beatTitle.length) };
}

/** A demo from the feed (fixture posts), for sharing a feed demo into a chat. */
export function feedDemoAttachment(demoId: string): MessageAttachment | null {
  const demo = FIXTURE_DEMOS.find((d) => d.id === demoId);
  if (!demo) return null;
  return demoAttachment({ id: demo.id, title: demo.title, beatId: demo.beatId, byline: demo.author.displayName });
}

export function offerAttachment(listing: Listing, tierId: LicenseTierId, priceCents: number): MessageAttachment | null {
  const tier = enabledTiers(listing).find((t) => t.id === tierId);
  if (!tier) return null;
  return {
    kind: "offer",
    listingId: listing.id,
    title: listing.title,
    artwork: listing.artwork,
    tierId,
    tierName: tier.name,
    priceCents,
    listCents: tier.priceCents,
    state: "pending",
  };
}

export function serviceRequestAttachment(listing: Listing, packageId: ServicePackageId): MessageAttachment | null {
  const pkg = listing.packages?.find((p) => p.id === packageId);
  if (!pkg) return null;
  return {
    kind: "service_request",
    listingId: listing.id,
    title: listing.title,
    artwork: listing.artwork,
    packageId,
    packageName: pkg.name,
    priceCents: pkg.priceCents,
    deliveryDays: pkg.deliveryDays,
  };
}

/** Short service name for previews: "Mixing and mastering" -> "Mixing". */
export function serviceShortName(title: string): string {
  return title.split(/\s+and\s+|,/i)[0].trim();
}

/** The type prefix an inbox preview shows for a shared item: "Beat: Last Train Out". */
export function attachmentPreview(a: MessageAttachment): string {
  switch (a.kind) {
    case "beat":
      return `Beat: ${a.title}`;
    case "listing":
      return `${TYPE_LABEL[a.listingType]}: ${a.title}`;
    case "demo":
      return `Demo: ${a.title}`;
    case "offer":
      return `Offer: ${formatPrice(a.priceCents)} for ${a.title}`;
    case "service_request":
      return `Service request: ${serviceShortName(a.title)}, ${a.packageName} package`;
  }
}

// Seeded threads ------------------------------------------------------------------------------

type SeedLine = [from: "me" | "them", minutesAgo: number, text: string | null, attachment?: MessageAttachment | null];

const must = <T,>(value: T | null | undefined, what: string): T => {
  if (value === null || value === undefined) throw new Error(`Message fixture is missing ${what}`);
  return value;
};

function thread(viewerId: string, peerId: string, now: number, lines: SeedLine[], opts: { unread?: number; muted?: boolean } = {}): ChatThread {
  const id = `th_${peerId}`;
  const messages: ChatMessage[] = lines.map(([from, minutesAgo, text, attachment], index) => ({
    id: `${id}_m${index + 1}`,
    threadId: id,
    senderId: from === "me" ? viewerId : peerId,
    text,
    attachment: attachment ?? undefined,
    createdAt: new Date(now - minutesAgo * 60_000).toISOString(),
    status: "read",
  }));
  // Everything is read except the last `unread` messages from the peer.
  const unread = opts.unread ?? 0;
  const fromPeer = messages.filter((m) => m.senderId === peerId);
  const firstUnread = unread > 0 ? fromPeer[fromPeer.length - unread] : undefined;
  const lastReadAt = firstUnread ? new Date(Date.parse(firstUnread.createdAt) - 1000).toISOString() : messages[messages.length - 1]?.createdAt ?? null;
  // The viewer's newest own messages after the peer's last reply are only delivered.
  const lastPeer = fromPeer[fromPeer.length - 1];
  for (const m of messages) {
    if (m.senderId === viewerId && lastPeer && m.createdAt > lastPeer.createdAt) m.status = "delivered";
  }
  return { id, peerId, messages, muted: opts.muted ?? false, lastReadAt };
}

const HOUR = 60;
const DAY = 24 * HOUR;

/**
 * Eight conversations that cover the app: an exclusive negotiation, a mixing request, a demo
 * collab, a beat request, shared kits and a pack split. Ordered newest first.
 */
export function seedThreads(viewerId: string, now: number = Date.now()): ChatThread[] {
  const lastTrain = must(listingById("beat_fx_24"), "Last Train Out");
  const mixing = must(listingById("svc_mix_master"), "the mixing service");
  const hookPack = must(listingById("vox_hook_pack"), "the hook pack");
  const feature = must(listingById("svc_feature_verse"), "the feature service");
  const lowEnd = must(listingById("kit_low_end_theory"), "the Low End kit");
  const tapeDust = must(listingById("kit_tape_dust"), "Tape Dust");
  const softPads = must(listingById("preset_omni_pads"), "Soft Focus Pads");
  const exclusive = enabledTiers(lastTrain).find((t) => t.id === "exclusive");
  const offerPrice = exclusive ? Math.round((exclusive.priceCents * 0.75) / 5000) * 5000 : 60000;
  const demo = FIXTURE_DEMOS[0];
  const demoAuthor = demo.author;

  const threads = [
    thread(viewerId, "profile_eli", now, [
      ["me", 3 * HOUR, "Is the exclusive on Last Train Out still open?"],
      ["them", 3 * HOUR - 6, "It is. Nobody has leased it yet, so it would be fully yours."],
      ["me", 2 * HOUR, `Could you do ${formatPrice(offerPrice - 15000)}? I want to build the whole EP around it.`],
      ["them", 14, "Meet me in the middle and it is yours. Stems and the project file included."],
      ["them", 13, null, must(exclusive ? offerAttachment(lastTrain, "exclusive", offerPrice) : offerAttachment(lastTrain, "premium", 3999), "the offer")],
    ], { unread: 2 }),
    thread(viewerId, demoAuthor.id, now, [
      ["them", 5 * HOUR, "Wrote this over Last Train Out last night. Want to hear it on one of yours."],
      ["them", 5 * HOUR - 1, null, demoAttachment({ id: demo.id, title: demo.title, beatId: demo.beatId, byline: demoAuthor.displayName })],
      ["me", 4 * HOUR, "This is hard. Your second verse especially. Try this one, it is slower."],
      ["me", 4 * HOUR - 1, null, must(beatAttachment("beat_fx_04"), "Velvet Static")],
      ["them", 52, "Oh this is the one. Recording tonight."],
      ["them", 51, "Can I send you the session tomorrow?"],
    ], { unread: 2 }),
    thread(viewerId, "producer_hollis", now, [
      ["me", 26 * HOUR, "Need a mix on a single dropping next month. What do you need from me?"],
      ["them", 25 * HOUR, "Send stems as 24 bit WAV with no processing on the master bus."],
      ["them", 25 * HOUR - 2, "Book a package when you are ready and I will hold Thursday for you."],
      ["me", 7 * HOUR, null, must(serviceRequestAttachment(mixing, "standard"), "the mixing request")],
    ]),
    thread(viewerId, "profile_dee", now, [
      ["them", 2 * DAY, "Do you have anything around 140 with strings? Writing something dark."],
      ["me", 2 * DAY - 20, "Check this one out."],
      ["me", 2 * DAY - 21, null, must(beatAttachment("beat_fx_23"), "Afterglow")],
    ]),
    thread(viewerId, "producer_nadia", now, [
      ["them", 3 * DAY, "New vocal pack is up. Thought the chops would sit well on your drill stuff."],
      ["them", 3 * DAY - 1, null, listingAttachment(hookPack)],
      ["me", 3 * DAY - 30, "These are clean. Do you do custom hooks too?"],
      ["them", 3 * DAY - 45, null, listingAttachment(feature)],
      ["them", 3 * DAY - 46, "Standard gets you two takes and the stems."],
    ]),
    thread(viewerId, "producer_lowfield", now, [
      ["them", 4 * DAY, null, listingAttachment(lowEnd)],
      ["them", 4 * DAY - 1, "Every 808 in there is labelled by key. Should save you some time."],
      ["me", 4 * DAY - 90, "Grabbed it. The hats are crazy."],
    ]),
    thread(viewerId, "profile_ada", now, [
      ["them", 6 * DAY, "Want to split a pack? My pads, your drums."],
      ["them", 6 * DAY - 2, null, listingAttachment(softPads)],
      ["me", 6 * DAY - 60, "I am in. Let me finish the drill kit first."],
      ["them", 6 * DAY - 75, "No rush. Send me a few loops when you have them."],
    ], { muted: true }),
    thread(viewerId, "profile_dex", now, [
      ["me", 9 * DAY, "Your tape kit is all over my last three beats."],
      ["them", 9 * DAY - 30, "Love to hear it. Vol. 2 is almost done."],
      ["them", 9 * DAY - 31, null, listingAttachment(tapeDust)],
    ]),
  ];
  // The viewer never messages themselves.
  return threads.filter((t) => t.peerId !== viewerId);
}

// Simulated replies --------------------------------------------------------------------------

const pick = <T,>(items: readonly T[], seed: number) => items[Math.abs(seed) % items.length];

/**
 * A short, plain reply from the other profile to what the viewer just sent, so the demo feels
 * alive. Contextual on the shared item, then on a few keywords. No emojis, no em dashes.
 */
export function simulatedReply(sent: { text?: string | null; attachment?: MessageAttachment }, seed: number = Date.now()): string {
  const a = sent.attachment;
  if (a) {
    switch (a.kind) {
      case "beat":
        return pick([`${a.title} is hard. Saving it now.`, `Running ${a.title} in the car tonight. I will tell you how it feels.`, `That bounce on ${a.title} though. Writing to it this week.`], seed);
      case "listing":
        return pick([`Checking out ${a.title} now.`, `${a.title} looks good. Adding it to my list.`], seed);
      case "demo":
        return pick([`Your take on ${a.beatTitle} is better than mine. Keep that hook.`, "Just played it twice. The second half is the one."], seed);
      case "offer":
        return a.priceCents >= a.listCents * 0.8
          ? `${formatPrice(a.priceCents)} works for me. Deal.`
          : `Let me think about ${formatPrice(a.priceCents)}. I will come back to you today.`;
      case "service_request":
        return `Got your ${a.packageName} request. Send the files and I will start within ${Math.max(1, a.deliveryDays - 1)} days.`;
    }
  }
  const text = (sent.text ?? "").toLowerCase();
  if (/\b(price|how much|cost|\$)/.test(text)) return "I can do a better price on two or more. What did you have in mind?";
  if (/\b(stems?|wav|files?)\b/.test(text)) return "Stems are ready. I will send the link after this session.";
  if (/\b(collab|split|together)\b/.test(text)) return "I am down. Let us set up a session this week.";
  if (/\b(thanks|thank you|appreciate)\b/.test(text)) return "Anytime. Tag me when it is out.";
  if (/\?\s*$/.test(text)) return pick(["Good question. Give me an hour and I will check.", "Yes, that works for me."], seed);
  return pick(["Sounds good.", "Love that. Talk soon.", "Bet. Send it over when it is ready.", "On it."], seed);
}
