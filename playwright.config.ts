import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

function detectLocalHeadlessShell(): string | undefined {
  if (process.env.CI) return undefined;
  const cacheDir = path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright');
  if (!fs.existsSync(cacheDir)) return undefined;
  const entries = fs
    .readdirSync(cacheDir)
    .filter((d) => d.startsWith('chromium_headless_shell-'))
    .sort()
    .reverse();
  for (const dir of entries) {
    const candidate = path.join(
      cacheDir,
      dir,
      'chrome-headless-shell-mac-arm64',
      'chrome-headless-shell'
    );
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

const localExecPath = detectLocalHeadlessShell();

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    acceptDownloads: true,
    launchOptions: localExecPath ? { executablePath: localExecPath } : undefined,
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
