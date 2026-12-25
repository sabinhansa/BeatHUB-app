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
    replace: jest.fn(), replaceAsync: jest.fn(async () => undefined), release: jest.fn(),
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
  const mic = { permission: { granted: true, canAskAgain: true }, recording: false, startedAt: 0, headStartMs: 2000 };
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
    // The microphone: `__mic` scripts the permission and interruptions. A take is already `headStartMs`
    // long when it starts, so tests that don't care about its length need not wait.
    __mic: mic,
    RecordingPresets: { HIGH_QUALITY: { extension: ".m4a" } },
    requestRecordingPermissionsAsync: jest.fn(async () => mic.permission),
    useAudioRecorder: jest.fn(() => {
      const React = require("react");
      const ref = React.useRef(null);
      ref.current ??= {
        uri: null,
        prepareToRecordAsync: jest.fn(async () => undefined),
        record: jest.fn(() => { mic.startedAt = Date.now() - mic.headStartMs; mic.recording = true; }),
        stop: jest.fn(async () => { mic.recording = false; ref.current.uri = "file:///cache/take.m4a"; }),
        getStatus: () => ({ isRecording: mic.recording, durationMillis: Date.now() - mic.startedAt, metering: -20 }),
      };
      return ref.current;
    }),
    useAudioPlayerStatus: jest.fn(() => ({ playing: false, currentTime: 0, duration: 0, isLoaded: true })),
  };
});
// ---- end lane P ----

// Files on the device: downloads succeed, and a moved or downloaded file exists.
jest.mock("expo-file-system/legacy", () => {
  const present = new Set();
  return {
    __present: present,
    cacheDirectory: "file:///cache/",
    documentDirectory: "file:///documents/",
    FileSystemUploadType: { BINARY_CONTENT: 0 },
    makeDirectoryAsync: jest.fn(async () => undefined),
    deleteAsync: jest.fn(async (uri) => { for (const file of [...present]) if (file.startsWith(uri)) present.delete(file); }),
    copyAsync: jest.fn(async ({ to }) => { present.add(to); }),
    moveAsync: jest.fn(async ({ to }) => { present.add(to); }),
    getInfoAsync: jest.fn(async (uri) => ({ exists: present.has(uri) })),
    downloadAsync: jest.fn(async (_url, uri) => { present.add(uri); return { uri, status: 200 }; }),
    createUploadTask: jest.fn(),
  };
});
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })) }));

// iOS tells a Modal when its window is really gone, a moment after `visible` turns false. React
// Native's own mock never does, and sheets wait for it before they open anything else.
jest.mock("react-native/Libraries/Modal/Modal", () => {
  const React = require("react");
  const { default: Modal } = jest.requireActual("react-native/jest/mocks/Modal");
  return {
    __esModule: true,
    default: function MockModal(props) {
      const { visible = true } = props;
      const shown = React.useRef(visible);
      const latest = React.useRef(props);
      latest.current = props;
      React.useEffect(() => {
        const dismissed = shown.current && !visible;
        shown.current = visible;
        if (dismissed) latest.current.onDismiss?.();
      }, [visible]);
      return React.createElement(Modal, props);
    },
  };
});
