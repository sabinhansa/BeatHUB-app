import { AppState } from "react-native";

import { createSoundFade } from "@/src/feed/soundFade";
import { SHARED_SESSION } from "@/src/media/audioSession";
import { readyPlayer } from "@/src/media/players";
import { sound } from "@/src/motion/tokens";

const fakePlayer = () => ({ volume: 1, play: jest.fn(), pause: jest.fn() });

beforeEach(() => { jest.useFakeTimers(); });
afterEach(() => {
  jest.useRealTimers();
  AppState.currentState = "active";
});

test("a player that never started is left alone: pausing one can switch off the iPhone's audio session", () => {
  const player = fakePlayer();
  const fade = createSoundFade(player);
  fade.pause();
  fade.cut();
  jest.runAllTimers();
  expect(player.pause).not.toHaveBeenCalled();
});

test("sound rises from silence, and fades out before it pauses", () => {
  const player = fakePlayer();
  const fade = createSoundFade(player);
  fade.play();
  expect(player.play).toHaveBeenCalledTimes(1);
  expect(player.volume).toBe(0);
  jest.advanceTimersByTime(sound.fadeIn + 20);
  expect(player.volume).toBe(1);
  fade.pause();
  jest.advanceTimersByTime(sound.fadeOut / 2);
  expect(player.volume).toBeLessThan(1);
  expect(player.pause).not.toHaveBeenCalled();
  jest.advanceTimersByTime(sound.fadeOut);
  expect(player.pause).toHaveBeenCalledTimes(1);
});

test("coming straight back turns the fade around, so the post is never paused", () => {
  const player = fakePlayer();
  const fade = createSoundFade(player);
  fade.play();
  jest.advanceTimersByTime(sound.fadeIn + 20);
  fade.pause();
  jest.advanceTimersByTime(sound.fadeOut / 2);
  const turned = player.volume;
  fade.play();
  expect(player.volume).toBe(turned);
  jest.runAllTimers();
  expect(player.volume).toBe(1);
  expect(player.pause).not.toHaveBeenCalled();
});

test("leaving the app and sign-out are silent at once", () => {
  const player = fakePlayer();
  const fade = createSoundFade(player);
  fade.play();
  AppState.currentState = "inactive";
  fade.pause();
  expect(player.pause).toHaveBeenCalledTimes(1);
  AppState.currentState = "active";
  fade.play();
  fade.cut();
  expect(player.pause).toHaveBeenCalledTimes(2);
});

test("audio players keep the shared session on", async () => {
  jest.useRealTimers();
  const { createAudioPlayer } = jest.requireMock("expo-audio") as { createAudioPlayer: jest.Mock };
  await readyPlayer({ uri: "file:///a.mp3" });
  expect(createAudioPlayer).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining(SHARED_SESSION));
});
