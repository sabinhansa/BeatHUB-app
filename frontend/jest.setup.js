/* global jest */
jest.mock(
  "@react-native-async-storage/async-storage",
  () => require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
require("react-native-gesture-handler/jestSetup");

jest.mock("react-native-keyboard-controller", () => require("react-native-keyboard-controller/jest"));

// Minimal media mocks (lane S): players are inert objects with the methods the feed calls.
jest.mock("expo-video", () => {
  const React = require("react");
  const { View } = require("react-native");
  const createPlayer = () => ({
    loop: false, muted: false, currentTime: 0, duration: 0, timeUpdateEventInterval: 0, playing: false,
    play: jest.fn(function play() { this.playing = true; }),
    pause: jest.fn(function pause() { this.playing = false; }),
    replace: jest.fn(), release: jest.fn(),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  });
  return {
    useVideoPlayer: (_source, setup) => {
      const ref = React.useRef(null);
      if (!ref.current) { ref.current = createPlayer(); setup?.(ref.current); }
      return ref.current;
    },
    createVideoPlayer: () => createPlayer(),
    VideoView: (props) => React.createElement(View, { testID: props.testID }),
  };
});

// ---- lane P: expo-audio mock (Shop previews). Lead: merge with any other lane's expo-audio mock. ----
jest.mock("expo-audio", () => {
  const players = [];
  const createAudioPlayer = jest.fn((source, options) => {
    const player = {
      source,
      options,
      playing: false,
      loop: false,
      currentTime: 0,
      duration: 0,
      isLoaded: true,
      play: jest.fn(() => { player.playing = true; }),
      pause: jest.fn(() => { player.playing = false; }),
      seekTo: jest.fn(async (sec) => { player.currentTime = sec; }),
      replace: jest.fn((next) => { player.source = next; }),
      remove: jest.fn(),
      addListener: jest.fn(() => ({ remove: jest.fn() })),
    };
    players.push(player);
    return player;
  });
  return {
    __players: players,
    createAudioPlayer,
    setAudioModeAsync: jest.fn(async () => undefined),
    useAudioPlayer: jest.fn((source, options) => {
      const React = require("react");
      const ref = React.useRef(null);
      if (!ref.current) ref.current = createAudioPlayer(source, options);
      return ref.current;
    }),
    setIsAudioActiveAsync: jest.fn(async () => undefined),
    useAudioPlayerStatus: jest.fn(() => ({ playing: false, currentTime: 0, duration: 0, isLoaded: true })),
  };
});
// ---- end lane P ----
