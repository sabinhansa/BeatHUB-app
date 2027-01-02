import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

import { RecordOver } from "@/src/components/shop/RecordOver";
import type { BeatLoad } from "@/src/hooks/useBeatInfo";
import type { Listing } from "@/src/types/shop";

let mockLoad: BeatLoad;
const mockPush = jest.fn();
jest.mock("@/src/hooks/useBeatInfo", () => ({ useBeatInfo: () => ({ load: mockLoad, retry: jest.fn() }) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const listing = { id: "beat-1", type: "beat" } as Listing;

describe("Record over it on a listing", () => {
  beforeEach(() => mockPush.mockClear());

  it("is there while the beat loads, so the licenses below do not move, and opens the recorder", () => {
    mockLoad = { status: "loading" };
    render(<RecordOver listing={listing} />);
    fireEvent.press(screen.getByTestId("listing-record"));
    expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ params: expect.objectContaining({ id: "beat-1" }) }));
  });

  it("goes away when the beat cannot be opened", () => {
    mockLoad = { status: "missing" };
    render(<RecordOver listing={listing} />);
    expect(screen.queryByTestId("listing-record")).toBeNull();
  });
});
