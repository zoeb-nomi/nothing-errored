import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { chromiumPath, NO_BROWSER } from './harness.ts';

/** Stops with one clear line when no Chromium is available, instead of Playwright's long launch failure. */
export default function globalSetup(): void {
  if (chromiumPath()) return;
  if (!existsSync(chromium.executablePath())) throw new Error(NO_BROWSER);
}
