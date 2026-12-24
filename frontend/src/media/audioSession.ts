/**
 * Pass this to every expo-audio player. By default expo-audio switches off the phone's whole audio
 * session shortly after any of its players pauses, unless another expo-audio player is playing. It
 * doesn't know about expo-video, so on iPhone pausing a beat silenced the video that had just started.
 */
export const SHARED_SESSION = { keepAudioSessionActive: true } as const;
