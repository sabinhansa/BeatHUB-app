import { readFileSync } from "node:fs";

export const seedProducer = "18000000-0000-4000-8000-000000000001";
export const seedArtist = "18000000-0000-4000-8000-000000000002";
export const seedProfiles = [
  {
    id: seedProducer,
    handle: "paper_kick",
    name: "Paper Kick",
    role: "producer",
  },
  {
    id: seedArtist,
    handle: "velvet_meter",
    name: "Velvet Meter",
    role: "artist",
  },
];

export function testerCount(value = "6") {
  if (!/^(?:[2-9]|[1-9][0-9]|100)$/.test(String(value)))
    throw new Error("--testers must be an integer from 2 through 100.");
  return Number(value);
}

export function playgroundIdentities(count) {
  const profiles = [...seedProfiles];
  for (let ordinal = 3; ordinal <= testerCount(count); ordinal++) {
    const number = String(ordinal).padStart(3, "0");
    profiles.push({
      id: `37000000-0000-4000-8000-000000000${number}`,
      handle: `playground_${number}`,
      name: `Playground Tester ${number}`,
      role: ordinal % 2 ? "artist" : "producer",
    });
  }
  profiles.push(
    {
      id: "37000000-0000-4000-8000-000000000901",
      handle: "playground_owner",
      name: "Playground Owner",
      role: "producer",
      access: "owner",
    },
    {
      id: "37000000-0000-4000-8000-000000000902",
      handle: "playground_revoked",
      name: "Revoked Tester",
      role: "artist",
      access: "revoked",
    },
    {
      handle: "playground_outside",
      name: "Never Invited",
      role: "artist",
      access: "never invited",
    },
  );
  return profiles.map((profile) => ({
    access: "admitted",
    ...profile,
    email: `${profile.handle}@example.com`,
  }));
}

/** The people of the seeded demo catalog. Each can sign in like any admitted tester. */
export function catalogIdentities() {
  const { profiles } = JSON.parse(
    readFileSync(
      new URL("../supabase/seed/catalog.json", import.meta.url),
      "utf8",
    ),
  );
  return profiles.map(({ id, handle, displayName, role }) => ({
    id,
    handle,
    name: displayName,
    role,
    access: "admitted",
    email: `${handle}@example.com`,
  }));
}
