import type { Page } from "playwright";

/**
 * What a review gallery shows: each screen of the workspace, taken at every review viewport in light and dark.
 * A screen that has no meaning at a viewport (a sheet that only exists below the docked width) is skipped there
 * rather than shot in a misleading state.
 */

export type ReviewViewport = {
  id: string;
  label: string;
  width: number;
  height: number;
  isMobile: boolean;
};

export type ReviewColorScheme = "light" | "dark";

export type ReviewScreen = {
  id: string;
  label: string;
  signedIn: boolean;
  /** Puts the page in the state to shoot. Returns false when the screen does not exist at this viewport. */
  arrange: (page: Page) => Promise<boolean>;
};

export const REVIEW_VIEWPORTS: ReadonlyArray<ReviewViewport> = [
  { id: "desktop", label: "Desktop 1440", width: 1440, height: 900, isMobile: false },
  { id: "ipad-landscape", label: "iPad landscape", width: 1180, height: 820, isMobile: true },
  { id: "ipad-portrait", label: "iPad portrait", width: 820, height: 1180, isMobile: true },
  { id: "ipad-resized-window", label: "iPad resized window (not full screen)", width: 1024, height: 620, isMobile: true },
  { id: "phone", label: "Phone", width: 390, height: 844, isMobile: true },
];

export const REVIEW_COLOR_SCHEMES: ReadonlyArray<ReviewColorScheme> = ["light", "dark"];

async function clickFirstVisible(page: Page, locator: ReturnType<Page["getByRole"]>): Promise<boolean> {
  const visible = locator.filter({ visible: true }).first();
  if ((await visible.count()) === 0) return false;
  await visible.click();
  return true;
}

/** The panel measures itself after it is resized (for example by the Full button), so the layout is read only after this long. */
const LAYOUT_SETTLE_MILLISECONDS = 400;

/** Shows the list of boards: the Boards button opens the bottom sheet where the list is not beside the board. */
async function showBoardPicker(page: Page): Promise<boolean> {
  const toggle = page.getByTestId("board-picker-toggle").filter({ visible: true }).first();
  const besideTheBoard = page.getByTestId("board-picker-side").filter({ visible: true }).first();
  await toggle.or(besideTheBoard).first().waitFor({ state: "visible" });
  await page.waitForTimeout(LAYOUT_SETTLE_MILLISECONDS);
  if (!(await besideTheBoard.isVisible())) await toggle.click();
  await page.getByTestId("board-picker-bot-entry").filter({ visible: true }).first().waitFor({ state: "visible" });
  return true;
}

async function openPlanningChannel(page: Page): Promise<void> {
  const planning = page.getByRole("button", { name: /Planning/ }).filter({ visible: true }).first();
  const openRoster = page.getByRole("button", { name: "Open bots and channels" }).filter({ visible: true }).first();
  await planning.or(openRoster).first().waitFor({ state: "visible" });
  if (!(await planning.isVisible())) await openRoster.click();
  await planning.waitFor({ state: "visible" });
  await planning.click();
  await page.getByText("All 128 tests pass", { exact: false }).filter({ visible: true }).first().waitFor({ state: "visible" });
}

async function openPanelPlugin(page: Page, pluginLabel: string): Promise<void> {
  await openPlanningChannel(page);
  const tab = page.getByRole("tab", { name: pluginLabel }).filter({ visible: true }).first();
  if ((await tab.count()) === 0) {
    await clickFirstVisible(page, page.getByRole("button", { name: "Open conversation inspector" }));
  }
  await tab.waitFor({ state: "visible" });
  await tab.click();
}

export const REVIEW_SCREENS: ReadonlyArray<ReviewScreen> = [
  {
    id: "sign-in",
    label: "Sign in",
    signedIn: false,
    arrange: async (page) => {
      await page.getByRole("button").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "conversation",
    label: "Conversation",
    signedIn: true,
    arrange: async (page) => {
      await openPlanningChannel(page);
      return true;
    },
  },
  {
    id: "roster-sheet",
    label: "Bots and channels sheet",
    signedIn: true,
    arrange: async (page) => {
      await openPlanningChannel(page);
      return clickFirstVisible(page, page.getByRole("button", { name: "Open bots and channels" }));
    },
  },
  {
    id: "panel-files",
    label: "Files panel",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Files");
      await page.getByText("README.md").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-board",
    label: "Board panel",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Board");
      await page.getByTestId("kanbus-board").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-board-full",
    label: "Board panel, full screen",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Board");
      const fillsWorkspace = await clickFirstVisible(page, page.getByRole("button", { name: "Full", exact: true }));
      if (!fillsWorkspace) return false;
      await page.getByTestId("kanbus-board").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-board-picker",
    label: "Board panel, picker open",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Board");
      await page.getByTestId("kanbus-board").filter({ visible: true }).first().waitFor({ state: "visible" });
      return showBoardPicker(page);
    },
  },
  {
    id: "panel-board-picker-full",
    label: "Board panel, picker, full screen",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Board");
      if (!(await clickFirstVisible(page, page.getByRole("button", { name: "Full", exact: true })))) return false;
      return showBoardPicker(page);
    },
  },
  {
    id: "panel-board-bot",
    label: "Board panel, a bot board",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Board");
      await showBoardPicker(page);
      if (!(await clickFirstVisible(page, page.getByRole("button", { name: "Bot board: Pi" })))) return false;
      await page.getByText("Pi's board").filter({ visible: true }).first().waitFor({ state: "visible" });
      await page.getByText("Draft the Kanbus panel plan").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-board-bot-without-board",
    label: "Board panel, a bot with no board yet",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Board");
      await showBoardPicker(page);
      if (!(await clickFirstVisible(page, page.getByRole("button", { name: /Bot board: Scout/ })))) return false;
      await page.getByText("Scout has no board yet").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-board-bot-full",
    label: "Board panel, a bot board, full screen",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Board");
      const fillsWorkspace = await clickFirstVisible(page, page.getByRole("button", { name: "Full", exact: true }));
      if (!fillsWorkspace) return false;
      await showBoardPicker(page);
      if (!(await clickFirstVisible(page, page.getByRole("button", { name: "Bot board: Pi" })))) return false;
      await page.getByText("Draft the Kanbus panel plan").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-costs",
    label: "Costs panel",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Costs");
      await page.getByTestId("cost-summary").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-costs-full",
    label: "Costs panel, full screen",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Costs");
      const fillsWorkspace = await clickFirstVisible(page, page.getByRole("button", { name: "Full", exact: true }));
      if (!fillsWorkspace) return false;
      await page.getByTestId("cost-summary").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
  {
    id: "panel-policy",
    label: "Policy panel",
    signedIn: true,
    arrange: async (page) => {
      await openPanelPlugin(page, "Policy");
      await page.getByText("was stopped from").filter({ visible: true }).first().waitFor({ state: "visible" });
      return true;
    },
  },
];

/** The file name a shot is stored under, the same on the base and the head side. */
export function reviewShotFileName(screenId: string, viewportId: string, colorScheme: ReviewColorScheme): string {
  return `${screenId}--${viewportId}--${colorScheme}.png`;
}
