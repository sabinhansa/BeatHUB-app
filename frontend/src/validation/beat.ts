import { BeatDraftInput } from "@/src/types";

export type BeatValidationErrors = Partial<Record<keyof BeatDraftInput, string>>;

export function validateBeatDraft(input: BeatDraftInput, submitting: boolean): BeatValidationErrors {
  const errors: BeatValidationErrors = {};
  const bpm = Number(input.bpm);
  const price = Number(input.price);

  if (!input.title.trim()) errors.title = "Add a beat title.";
  else if (input.title.trim().length > 80) errors.title = "Keep the title under 80 characters.";
  if (!submitting) {
    // A draft may leave BPM empty, but a value must be sensible.
    if (input.bpm.trim() && (!Number.isFinite(bpm) || bpm < 40 || bpm > 260)) errors.bpm = "Use a BPM between 40 and 260.";
    return errors;
  }

  if (!input.genre) errors.genre = "Choose a genre.";
  if (!input.mood.trim()) errors.mood = "Describe the mood.";
  if (!Number.isFinite(bpm) || bpm < 40 || bpm > 260) errors.bpm = "Use a BPM between 40 and 260.";
  if (!input.key.trim()) errors.key = "Add the musical key.";
  if (!Number.isFinite(price) || price < 0) errors.price = "Use a valid non-negative price.";
  if (!input.coverAdded) errors.coverAdded = "Add cover art before submitting.";
  if (!input.audioAdded) errors.audioAdded = "Add a preview before submitting.";
  if (!input.rightsConfirmed) errors.rightsConfirmed = "Confirm that you control the rights.";

  return errors;
}

export function firstBeatValidationMessage(errors: BeatValidationErrors): string | null {
  return Object.values(errors)[0] ?? null;
}
