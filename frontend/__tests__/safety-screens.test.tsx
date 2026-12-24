import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";

import { ToastProvider } from "@/src/components/ToastProvider";
import { BlockedPeopleScreen } from "@/src/components/safety/BlockedPeopleScreen";
import { DecisionsScreen } from "@/src/components/safety/DecisionsScreen";
import { LegalScreen } from "@/src/components/safety/LegalScreen";
import { PersonMenu } from "@/src/components/safety/PersonMenu";
import { RightsFields } from "@/src/components/safety/RightsFields";
import { SafetyScreen } from "@/src/components/safety/SafetyScreen";
import type { ModerationDecision } from "@/src/contracts/safety";
import { EMPTY_RIGHTS, rightsIssue, toDeclaration } from "@/src/safety/rights";
import { useData } from "@/src/store/DataContext";
import { createFakeLive } from "./support/fakeLive";
import { Providers } from "./support/providers";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
const mockShare = jest.fn(async (_json: string) => undefined);
jest.mock("@/src/safety/shareData", () => ({ shareData: (json: string) => mockShare(json) }));

const ana = { id: "profile_bo", handle: "bo", displayName: "Bo" };
const decision: ModerationDecision = {
  id: "d1", targetType: "post", targetId: "p1", action: "remove", ground: "copyright", statement: "The melody is from another song.",
  excerpt: "Night Train", strike: true, createdAt: "2026-12-20T10:00:00Z", appeal: null, appealedAt: null, review: null, reviewedAt: null,
  reversedAt: null, appealUntil: "2099-01-01T00:00:00Z",
};

let ready = false;
function Gate({ children }: { children: React.ReactNode }) {
  const { sandboxSession } = useData();
  ready = sandboxSession?.status === "signed_in";
  return ready ? <>{children}</> : null;
}
async function show(ui: React.ReactNode, fake?: ReturnType<typeof createFakeLive>) {
  render(<Providers sandbox={fake?.repository as never}><ToastProvider><Gate>{ui}</Gate></ToastProvider></Providers>);
  await waitFor(() => expect(ready).toBe(true));
}
const live = (items: ModerationDecision[] = []) =>
  createFakeLive({ "cy@example.com": { profileId: "profile_cy" } }, { startSignedInAs: "cy@example.com", decisions: { strikes: items.length, items } });

beforeEach(() => { mockPush.mockClear(); mockShare.mockClear(); });

test("a decision shows its reason and takes one appeal", async () => {
  const fake = live([decision]);
  await show(<DecisionsScreen onBack={jest.fn()} />, fake);
  expect(await screen.findByText("We removed your post")).toBeTruthy();
  expect(screen.getByText("The melody is from another song.")).toBeTruthy();
  expect(screen.getByTestId("decisions-strikes")).toHaveTextContent(/^1 copyright strike in/);
  fireEvent.press(screen.getByTestId("appeal-d1"));
  fireEvent.press(screen.getByTestId("appeal-send-d1"));
  expect(await screen.findByText("Tell us why we should look again.")).toBeTruthy();
  fireEvent.changeText(screen.getByTestId("appeal-message-d1"), " I wrote it. ");
  fireEvent.press(screen.getByTestId("appeal-send-d1"));
  await waitFor(() => expect(screen.getByTestId("decision-state-d1")).toHaveTextContent("Your appeal is being checked"));
  expect(fake.calls.appeal).toEqual([["d1", "I wrote it."]]);
  expect(screen.queryByTestId("appeal-d1")).toBeNull();
});

test("decisions: empty, and an error that can be retried", async () => {
  const fake = live();
  fake.failNext("listDecisions", "network", 3);
  await show(<DecisionsScreen onBack={jest.fn()} />, fake);
  fireEvent.press(await screen.findByTestId("decisions-retry", {}, { timeout: 4000 }));
  expect(await screen.findByTestId("decisions-empty")).toBeTruthy();
});

test("blocking from the menu, and unblocking from the list", async () => {
  const fake = live();
  await show(<><PersonMenu person={ana} visible onClose={jest.fn()} /><BlockedPeopleScreen onBack={jest.fn()} /></>, fake);
  expect(await screen.findByTestId("blocked-empty")).toBeTruthy();
  fireEvent.press(screen.getByTestId("person-block"));
  fireEvent.press(await screen.findByTestId(`unblock-${ana.id}`));
  expect(await screen.findByTestId("blocked-empty")).toBeTruthy();
  await waitFor(() => expect(fake.calls.block).toEqual([[ana.id, true], [ana.id, false]]));
});

test("a live account can download its data; the offline demo only offers what works there", async () => {
  await show(<SafetyScreen onBack={jest.fn()} />, live());
  await act(async () => { fireEvent.press(screen.getByTestId("safety-download")); });
  await waitFor(() => expect(mockShare).toHaveBeenCalledWith("{}"));
  screen.unmount();
  await show(<SafetyScreen onBack={jest.fn()} />);
  expect(screen.getByTestId("safety-blocked")).toBeTruthy();
  expect(screen.queryByTestId("safety-download")).toBeNull();
  expect(screen.queryByTestId("safety-decisions")).toBeNull();
  fireEvent.press(screen.getByTestId("safety-privacy"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/legal/[page]", params: { page: "privacy" } });
});

test("legal pages say that they are drafts", () => {
  render(<Providers><LegalScreen page="terms" onBack={jest.fn()} /></Providers>);
  expect(screen.getByTestId("legal-version")).toHaveTextContent(/A lawyer still has to check this text/);
  expect(screen.getByText("Your music stays yours")).toBeTruthy();
});

test("rights need an answer about samples, and details for any that are used", () => {
  const change = jest.fn();
  render(<RightsFields value={EMPTY_RIGHTS} onChange={change} testID="rights" />);
  fireEvent.press(screen.getByTestId("rights-cleared"));
  expect(change).toHaveBeenCalledWith({ ...EMPTY_RIGHTS, samples: "cleared" });
  expect(rightsIssue(EMPTY_RIGHTS)).toMatch(/Confirm/);
  expect(rightsIssue({ ...EMPTY_RIGHTS, confirmed: true })).toMatch(/samples/);
  expect(rightsIssue({ confirmed: true, samples: "cleared", details: " " })).toMatch(/Name the samples/);
  expect(rightsIssue({ confirmed: true, samples: "none", details: "" })).toBeNull();
  expect(toDeclaration({ confirmed: true, samples: "cleared", details: " Song X " })).toEqual({ samples: "cleared", details: "Song X" });
});
