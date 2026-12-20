// Native file handling for the WebView bridge.
//
// The web app "downloads" files by clicking an <a download href="blob:...">.
// A WebView can't save those by itself, so the injected bridge script reads
// the Blob in base64 chunks and posts them here; this module writes them to
// the app's cache and then opens, shares or saves them with native APIs.

import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { Directory, File, Paths } from "expo-file-system";
import { STORAGE_KEYS } from "../config";

const FLAG_GRANT_READ_URI_PERMISSION = 1;

function downloadsDir() {
  return new Directory(Paths.cache, "hrs-downloads");
}

/** Clears files left over from earlier sessions so the cache can't grow forever. */
export function clearDownloadCache() {
  try {
    const dir = downloadsDir();
    if (dir.exists) dir.delete();
  } catch {
    // Not critical — the OS also clears the cache directory under storage pressure.
  }
}

export function sanitizeFileName(name, fallback = "download") {
  const cleaned = String(name || "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

/** "text/csv;charset=utf-8;" → "text/csv" */
export function baseMimeType(mimeType) {
  return String(mimeType || "application/octet-stream").split(";")[0].trim().toLowerCase() || "application/octet-stream";
}

const transfers = new Map();

/**
 * Starts receiving a file from the web page. Each transfer gets its own
 * folder so the file keeps its real name (which apps show when sharing).
 */
export function beginTransfer({ id, name, mimeType }) {
  const folder = new Directory(downloadsDir(), sanitizeFileName(id, String(Date.now())));
  folder.create({ intermediates: true, idempotent: true });
  const fileName = sanitizeFileName(name);
  const file = new File(folder, fileName);
  if (file.exists) file.delete();
  file.create();
  transfers.set(id, { file, folder, name: fileName, mimeType: baseMimeType(mimeType) });
}

/** Appends one base64 chunk. Chunks are whole 3-byte groups, so they decode independently. */
export function appendChunk(id, base64) {
  const transfer = transfers.get(id);
  if (!transfer) throw new Error("Unknown transfer");
  if (base64) transfer.file.write(base64, { encoding: "base64", append: true });
}

/** @returns {{ uri: string, contentUri?: string, name: string, mimeType: string }} */
export function finishTransfer(id) {
  const transfer = transfers.get(id);
  transfers.delete(id);
  if (!transfer) throw new Error("Unknown transfer");
  const { file, name, mimeType } = transfer;
  return {
    uri: file.uri,
    contentUri: Platform.OS === "android" ? file.contentUri : undefined,
    name,
    mimeType,
  };
}

export function abortTransfer(id) {
  const transfer = transfers.get(id);
  transfers.delete(id);
  try {
    transfer?.folder?.delete();
  } catch {
    // ignore
  }
}

export async function shareFile(file) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error("Sharing isn't available on this device.");
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: file.mimeType,
    dialogTitle: file.name,
  });
}

/**
 * Android: hands the file to whichever installed app can view it (PDF
 * viewer, Sheets, gallery…). Falls back to the share sheet if none can.
 * iOS callers show FilePreviewModal instead.
 */
export async function openFileWithSystemViewer(file) {
  try {
    await IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
      data: file.contentUri,
      type: file.mimeType,
      flags: FLAG_GRANT_READ_URI_PERMISSION,
    });
  } catch {
    await shareFile(file);
  }
}

async function pickAndRememberAndroidFolder() {
  const dir = await Directory.pickDirectoryAsync();
  await AsyncStorage.setItem(STORAGE_KEYS.androidSaveDirUri, dir.uri);
  return dir;
}

async function rememberedAndroidFolder() {
  try {
    const uri = await AsyncStorage.getItem(STORAGE_KEYS.androidSaveDirUri);
    if (!uri) return null;
    const dir = new Directory(uri);
    return dir.exists ? dir : null;
  } catch {
    return null;
  }
}

/**
 * Saves a copy where the user can find it later.
 * Android: into a folder they choose once (e.g. Downloads) — remembered for next time.
 * iOS: the share sheet, where "Save to Files" lives.
 * @returns {Promise<string|null>} a short description of where it went, or null if cancelled
 */
export async function saveFileToDevice(file, { chooseNewFolder = false } = {}) {
  if (Platform.OS !== "android") {
    await shareFile(file);
    return null;
  }

  let dir = chooseNewFolder ? null : await rememberedAndroidFolder();
  if (!dir) {
    try {
      dir = await pickAndRememberAndroidFolder();
    } catch {
      return null; // picker dismissed
    }
  }

  const source = new File(file.uri);
  const bytes = await source.bytes();
  let target;
  try {
    target = dir.createFile(file.name, file.mimeType);
  } catch {
    // Permission for the remembered folder was revoked — ask again once.
    dir = await pickAndRememberAndroidFolder();
    target = dir.createFile(file.name, file.mimeType);
  }
  target.write(bytes);
  return decodeURIComponent(dir.uri.split("%3A").pop() || "the folder you chose");
}
