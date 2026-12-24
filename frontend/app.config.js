// Reads app.json and settles push notifications, which depend on who signs the build.
// The push entitlement needs a paid Apple Developer team, and expo-notifications adds it by itself.
// A free Apple ID can't sign it, so it goes in only for builds made with BEATHUB_PUSH=1.
const { withEntitlementsPlist } = require("expo/config-plugins");

const withoutPush = (config) =>
  withEntitlementsPlist(config, (next) => {
    delete next.modResults["aps-environment"];
    return next;
  });

module.exports = ({ config }) => {
  // The Expo project that push tokens belong to. Without it the app never asks for permission.
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  const next = projectId ? { ...config, extra: { ...config.extra, eas: { projectId } } } : config;
  return process.env.BEATHUB_PUSH === "1" ? next : withoutPush(next);
};
