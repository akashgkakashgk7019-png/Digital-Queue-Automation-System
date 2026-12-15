import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

const ENV_CANDIDATE_FILES = ['.env.local', '.env'];

let loadedDotenvFiles: string[] = [];

/**
 * Loads server-side environment variables from .env.local and .env (if present)
 * WITHOUT overriding real OS/container-injected secrets (e.g. AI Studio Secrets or Cloud Run).
 * Must be imported before any route or database module.
 */
export function loadServerEnvironment(): string[] {
  const cwd = process.cwd();
  const loaded: string[] = [];

  for (const filename of ENV_CANDIDATE_FILES) {
    const fullPath = path.resolve(cwd, filename);
    if (fs.existsSync(fullPath)) {
      const result = dotenv.config({ path: fullPath, override: false, quiet: true });
      if (!result.error) {
        loaded.push(filename);
      }
    }
  }

  loadedDotenvFiles = loaded;
  return loaded;
}

export function getLoadedDotenvFiles(): string[] {
  return [...loadedDotenvFiles];
}

// Execute immediately upon module import at server startup
loadServerEnvironment();
