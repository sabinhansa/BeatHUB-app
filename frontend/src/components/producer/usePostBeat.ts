import { useRef, useState } from "react";

import type { BeatFiles } from "@/src/components/producer/BeatMediaFields";
import type { LicenseOptions } from "@/src/components/shop/LicenseEditor";
import type { Post } from "@/src/contracts/m1";
import type { RightsDeclaration } from "@/src/contracts/safety";
import { artworkFor } from "@/src/data/shopFixtures";
import { defaultServicePackages } from "@/src/data/shopPricing";
import { uploadMessage } from "@/src/repositories/mediaUploads";
import { useData } from "@/src/store/DataContext";
import { uuid } from "@/src/utils/uuid";
import type { BeatDraftInput } from "@/src/types";
import type { LicenseTier, ListingDraft } from "@/src/types/shop";

export interface SaleTerms {
  licenses: LicenseTier[];
  options: LicenseOptions;
}

const tagsOf = (text: string) => [...new Set(text.split(/[\s,#]+/).map((tag) => tag.trim().toLowerCase()).filter(Boolean))];

/** Uploads a beat's files, posts it, and puts it on sale when `sale` is set. Safe to repeat after a failure. */
export function usePostBeat() {
  const { media, publishListing, declareListingRights } = useData();
  /** Null when nothing is running. */
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const postId = useRef(uuid());
  const posted = useRef<Post | null>(null);
  const listing = useRef<ListingDraft | null>(null);

  const post = async (form: BeatDraftInput, files: BeatFiles, sale: SaleTerms | null, rights: RightsDeclaration): Promise<Post | null> => {
    const { sound, cover, video } = files;
    if (!media || !sound || progress !== null) return null;
    setError(null);
    setProgress(0);
    const steps = 1 + Number(cover !== null) + Number(video !== null);
    let done = 0;
    const track = (fraction: number) => setProgress((done + fraction) / steps);
    try {
      const upload = await media.upload("master", sound.file, { previewStartSec: files.previewStartSec, previewLengthSec: files.previewLengthSec }, track);
      if (!upload.preview) throw new Error("The preview is missing");
      done += 1;
      const art = cover ? (await media.upload("cover", cover, {}, track)).cover : null;
      if (cover) done += 1;
      const clip = video ? await media.upload("video", video, {}, track) : null;

      const title = form.title.trim();
      posted.current ??= await media.postBeat({
        id: postId.current,
        title,
        caption: form.description.trim() || null,
        audio: upload.preview,
        cover: art,
        video: clip && { video: clip.video, poster: clip.poster },
        bpm: Number(form.bpm),
        musicalKey: form.key.trim() || null,
        genre: form.genre,
        mood: form.mood.trim(),
        tags: tagsOf(form.tags),
        rights,
      });
      if (sale) {
        // One object for every attempt: the Shop recognises it and updates the same listing.
        listing.current = Object.assign(listing.current ?? {}, {
          type: "beat", title, fileName: sound.file.name, tags: form.tags, bpm: form.bpm, musicalKey: form.key, genre: form.genre, mood: form.mood.trim(),
          description: form.description, artwork: artworkFor(0), previewStart: files.previewStartSec, previewLengthSec: files.previewLengthSec,
          licenses: sale.licenses, price: "", packages: defaultServicePackages(), ...sale.options, upload, postId: posted.current.id,
        } satisfies ListingDraft);
        const { id } = await publishListing(listing.current);
        await declareListingRights(id, rights);
        await media.linkListing(posted.current.id, id);
      }
      return posted.current;
    } catch (cause) {
      setError(posted.current ? "Your beat is posted, but it isn't in the Shop yet. Try again." : uploadMessage(cause));
      return null;
    } finally {
      setProgress(null);
    }
  };
  return { available: media !== null, progress, error, post };
}
