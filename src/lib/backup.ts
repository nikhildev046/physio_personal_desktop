// Mobile-compatible backup. Produces a .zip containing physio-backup.json
// ({ app:'PhysioApp', version:2, patients, sessions, plans, payments, templates }),
// which the mobile app can import directly (and vice-versa).
import JSZip from "jszip";
import { save, open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { exportAll, importAll } from "../db/database";
import type { Backup } from "../types";

const JSON_NAME = "physio-backup.json";
function stamp() { return new Date().toISOString().slice(0, 10); }

// Export → prompt for a save location, write a mobile-compatible zip.
// Returns the saved path, or null if the user cancelled.
export async function exportBackup(): Promise<string | null> {
  const data = await exportAll();
  const zip = new JSZip();
  zip.file(JSON_NAME, JSON.stringify(data, null, 2));
  const bytes = await zip.generateAsync({ type: "uint8array" });

  const path = await save({
    defaultPath: `physio-backup-${stamp()}.zip`,
    filters: [{ name: "PhysioApp backup", extensions: ["zip"] }],
  });
  if (!path) return null;
  await invoke("write_file_bytes", { path, contents: Array.from(bytes) });
  return path;
}

// Import → pick a .zip or .json backup and replace all data.
// Returns counts, or null if cancelled.
export async function importBackup(): Promise<{ patients: number; sessions: number } | null> {
  const selected = await open({
    multiple: false,
    filters: [{ name: "PhysioApp backup", extensions: ["zip", "json"] }],
  });
  if (!selected) return null;
  const sel = Array.isArray(selected) ? selected[0] : selected;
  const path = typeof sel === "string" ? sel : (sel as { path: string }).path;

  const raw: number[] = await invoke("read_file_bytes", { path });
  const bytes = new Uint8Array(raw);

  let data: Backup;
  if (path.toLowerCase().endsWith(".json")) {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } else {
    const zip = await JSZip.loadAsync(bytes);
    const jsonFile = Object.values(zip.files).find((f) => /\.json$/i.test(f.name));
    if (!jsonFile) throw new Error("The zip has no .json backup inside.");
    data = JSON.parse(await jsonFile.async("string"));
  }
  return importAll(data);
}
