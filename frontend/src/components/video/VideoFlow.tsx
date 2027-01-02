import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";

import { PickBeatScreen } from "@/src/components/record/PickBeatScreen";
import { AppText, ModalSheet, SheetRow } from "@/src/components/ui";
import { CoverPages } from "@/src/components/ui/CoverPages";
import { CaptureStep, Clip } from "@/src/components/video/CaptureStep";
import { EditStep } from "@/src/components/video/EditStep";
import { PostStep } from "@/src/components/video/PostStep";
import { useToast } from "@/src/components/ToastProvider";
import { useBeatInfo } from "@/src/hooks/useBeatInfo";
import { useBeatSound } from "@/src/media/useBeatSound";
import { EMPTY_RIGHTS, rightsIssue, toDeclaration } from "@/src/safety/rights";
import { MediaUploadError } from "@/src/repositories/mediaUploads";
import { useData } from "@/src/store/DataContext";
import { color, layout, spacing } from "@/src/theme";
import { cameraModule } from "@/src/video/camera";
import { dropVideoDraft, loadVideoDraft, saveVideoDraft } from "@/src/video/drafts";
import { newProject, tagBeat, titleOf, uploadOptions, VideoProject } from "@/src/video/edit";
import { stillAt } from "@/src/video/frames";
import { uuid } from "@/src/utils/uuid";

export interface VideoFlowProps {
  userId: string;
  /** The beat the video starts with. */
  beatId?: string;
  onClose: () => void;
  onPosted: (postId: string) => void;
}

const STEPS = ["capture", "edit", "post"] as const;
type Step = (typeof STEPS)[number];

const COVER_PIXELS = 480;

/**
 * Posting a video: film or pick it, finish it, say what it is and post. The beat can be chosen in any
 * step and stays tagged on the post. Leaving with work in hand offers to keep it as a draft.
 */
export function VideoFlow({ userId, beatId, onClose, onPosted }: VideoFlowProps) {
  const { media, listingsByProducer, loadProfile, track } = useData();
  const { showToast } = useToast();
  const [camera] = useState(cameraModule);
  const [step, setStep] = useState<Step>("capture");
  const [startBeat, setStartBeat] = useState<string | null>(beatId ?? null);
  const [project, setProject] = useState<VideoProject | null>(null);
  const [draft, setDraft] = useState<VideoProject | null>(null);
  const [fromDraft, setFromDraft] = useState(false);
  const [pickingBeat, setPickingBeat] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const afterSheet = useRef<(() => void) | null>(null);

  const currentBeat = project ? project.edit.beatId : startBeat;
  const { load } = useBeatInfo(currentBeat);
  const beat = load.status === "ready" ? load.beat : null;
  const { sound, retry: retrySound } = useBeatSound(beat ?? undefined);

  useEffect(() => {
    let alive = true;
    loadVideoDraft(userId).then((found) => { if (alive) setDraft(found); }, () => undefined);
    return () => { alive = false; };
  }, [userId]);
  // Your own listings, for the product row.
  useEffect(() => { loadProfile(userId); }, [loadProfile, userId]);

  const onClip = ({ file, durationSec, filmed }: Clip) => {
    const started = startBeat ? { id: startBeat, startSec: filmed?.beatStartSec ?? 0 } : null;
    setProject(newProject(file, durationSec, started, filmed?.ownSound ?? true));
    setFromDraft(false);
    postId.current = uuid();
    setStep("edit");
  };
  const openDraft = () => {
    if (!draft) return;
    setProject(draft);
    setFromDraft(true);
    postId.current = uuid();
    setStep("edit");
  };
  const pickBeat = (id: string) => {
    setPickingBeat(false);
    if (project) setProject({ ...project, edit: tagBeat(project.edit, id) });
    else setStartBeat(id);
  };

  // The still on the post page. It follows the cover that was chosen.
  const [cover, setCover] = useState<string | null>(null);
  const uri = project?.file.uri;
  const coverSec = project?.edit.coverSec;
  useEffect(() => {
    if (step !== "post" || !uri || coverSec === undefined) return undefined;
    let alive = true;
    stillAt(uri, coverSec, COVER_PIXELS).then((next) => { if (alive) setCover(next); }, () => undefined);
    return () => { alive = false; };
  }, [coverSec, step, uri]);

  const [rights, setRights] = useState(EMPTY_RIGHTS);
  const [missing, setMissing] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  // One id for one video, so Try again after a lost answer does not post it twice.
  const postId = useRef(uuid());
  const change = (next: VideoProject) => {
    setProject(next);
    setError(null);
  };
  const post = async () => {
    if (!project || progress !== null) return;
    const issue = rightsIssue(rights);
    setMissing(issue);
    if (issue) return;
    if (!media) return setError(new MediaUploadError("unavailable"));
    setError(null);
    setProgress(0);
    const { edit, caption, overlays, productId, file } = project;
    try {
      const { audio, poster, video } = await media.upload("video", file, uploadOptions(edit), setProgress);
      const { id } = await media.postDemo({
        id: postId.current,
        title: titleOf(caption, beat?.title),
        caption: caption.trim() || null,
        beatId: edit.beatId,
        audio,
        video: { video, poster },
        rights: toDeclaration(rights),
        productId,
        overlays,
        edit,
      });
      if (edit.beatId) track("record_saved", { beatId: edit.beatId, posted: true });
      if (fromDraft) await dropVideoDraft(userId).catch(() => undefined);
      showToast("Your video is posted", "success");
      onPosted(id);
    } catch (cause) {
      setError(cause);
      setProgress(null);
    }
  };

  const [savingDraft, setSavingDraft] = useState(false);
  const saveDraft = async () => {
    if (!project || savingDraft) return;
    setSavingDraft(true);
    try {
      await saveVideoDraft(userId, project);
      showToast("Saved. Find it under Create, Post a video.", "success");
      onClose();
    } catch {
      showToast("Couldn't save the draft. Check that your phone has space left.", "error");
      setSavingDraft(false);
    }
  };
  const discard = async () => {
    if (fromDraft) await dropVideoDraft(userId).catch(() => undefined);
    onClose();
  };

  const busy = progress !== null;
  const back = useCallback(() => {
    if (busy) return;
    if (pickingBeat) setPickingBeat(false);
    else if (step === "post") setStep("edit");
    else if (step === "edit") setLeaving(true);
    else onClose();
  }, [busy, onClose, pickingBeat, step]);
  useEffect(() => {
    const press = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => press.remove();
  }, [back]);

  const beatProps = {
    beat,
    beatLoading: currentBeat !== null && load.status === "loading",
    sound,
    onRetrySound: retrySound,
    onPickBeat: () => setPickingBeat(true),
  };
  // Start over drops the project while the editor is still sliding away.
  const lastProject = useRef(project);
  if (project) lastProject.current = project;
  const shown = project ?? lastProject.current;
  const renderStep = (index: number) => {
    const name = STEPS[index];
    const here = name === step && !pickingBeat;
    if (name === "capture") {
      return <CaptureStep {...beatProps} camera={camera} active={here} onClearBeat={() => setStartBeat(null)} hasDraft={draft !== null} onOpenDraft={openDraft} onClip={onClip} onClose={onClose} />;
    }
    if (!shown) return null;
    if (name === "edit") {
      return <EditStep {...beatProps} project={shown} onChange={change} active={here && !leaving} onNext={() => setStep("post")} onClose={() => setLeaving(true)} />;
    }
    return (
      <PostStep
        project={shown}
        onChange={change}
        cover={cover}
        beat={beat}
        listings={listingsByProducer(userId)}
        rights={rights}
        onRights={(next) => { setRights(next); setMissing(null); }}
        rightsIssue={missing}
        progress={progress}
        error={error}
        savingDraft={savingDraft}
        onPickBeat={() => setPickingBeat(true)}
        onBack={() => setStep("edit")}
        onSaveDraft={() => void saveDraft()}
        onPost={() => void post()}
      />
    );
  };
  return (
    <View style={styles.root}>
      <CoverPages
        index={pickingBeat ? 1 : 0}
        keepBelow
        onSwipeBack={() => setPickingBeat(false)}
        testID="video-beat-page"
        renderPage={(index) => (index === 1 ? (
          <PickBeatScreen backLabel="Back" hint="Plays under your video and is tagged on the post" onBack={() => setPickingBeat(false)} onPick={pickBeat} />
        ) : (
          // Leaving the editor asks first, so only the post page can be swiped back.
          <CoverPages index={STEPS.indexOf(step)} renderPage={renderStep} onSwipeBack={step === "post" && !busy && !pickingBeat ? () => setStep("edit") : undefined} testID="video-steps" />
        ))}
      />
      <ModalSheet
        visible={leaving}
        label="Leave this video"
        onRequestClose={() => setLeaving(false)}
        onDismissed={() => { const run = afterSheet.current; afterSheet.current = null; run?.(); }}
        testID="video-leave"
      >
        <View style={styles.leave}>
          <AppText variant="heading">Leave this video?</AppText>
          {draft && !fromDraft ? <AppText variant="caption" tone="secondary">Saving it replaces the draft you already have.</AppText> : null}
        </View>
        <SheetRow icon="download-outline" label="Save draft" onPress={() => { afterSheet.current = () => void saveDraft(); setLeaving(false); }} testID="video-leave-save" />
        <SheetRow icon="refresh-outline" label="Start over" onPress={() => { afterSheet.current = () => { setProject(null); setStep("capture"); }; setLeaving(false); }} testID="video-leave-restart" />
        <SheetRow icon="trash-outline" label="Discard" tone="danger" onPress={() => { afterSheet.current = () => void discard(); setLeaving(false); }} testID="video-leave-discard" />
      </ModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.black },
  leave: { paddingHorizontal: layout.gutter, paddingBottom: spacing.sm, gap: spacing.xs },
});
