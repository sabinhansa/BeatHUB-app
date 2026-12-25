# Media lane handoff

Implementation is complete on `claude/project-thread-ms4way`, based on `feature/next-level`. No workers are active. The contract, limits, verification and open phone checks are in [Media pipeline](../media-pipeline.md).

Since then: pickers opened from a sheet work on iOS (`SheetModal`), the offline demo posts real files (`deviceMedia.ts`), and a live build without the worker says that posting is not switched on. None of this has run on an iPhone yet.

## Agreed with other lanes

- Payments: masters are in `beat-masters`, read through `media_master_v1`. Payments links listing options to masters and signs downloads. The app sets `Listing.masterPath` when a listing is published, and `toListingInput` does not send it yet.
- Database: `private.sandbox_storage_read_v1` keeps its listing branch, and `private.post_media_json_v1` returns the video and poster.

## Next actions

1. The Database lane applies the migration to the hosted project. Then deploy the worker with `ingest/fly.toml` once the owner has a Fly.io account.
2. Build `ingest/Dockerfile` somewhere that can reach the Alpine package host, and check that its FFmpeg converts an HDR video.
3. Run the iPhone checks.
