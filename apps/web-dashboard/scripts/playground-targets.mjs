export const playground = Object.freeze({
  id: "beathub-playground",
  api: 54721,
  db: 54722,
  shadow: 54720,
  mail: 54724,
  ingest: 54725,
});

export const verification = Object.freeze({
  id: "beathub-playground-verify",
  api: 44731,
  db: 44732,
  shadow: 44730,
  mail: 44734,
  ingest: 44735,
});

export const sandbox = Object.freeze({
  id: "beathub-m1-local",
  api: 54621,
  mail: 54624,
});

export const localUrl = (port) => `http://127.0.0.1:${port}`;
