// Files a person picks or records on this device, before they are uploaded.
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";

export interface LocalFile {
  uri: string;
  name: string;
  mimeType: string;
  /** Null when the picker did not say. */
  bytes: number | null;
}

const AUDIO_TYPES: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  webm: "audio/webm",
  zip: "application/zip",
};
/** Pickers name the same format differently on iOS, Android and the web, so the extension decides first. */
const MIME_ALIASES: Record<string, string> = {
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
  "audio/m4a": "audio/mp4",
  "audio/x-m4a": "audio/mp4",
  "application/x-zip-compressed": "application/zip",
  "image/jpg": "image/jpeg",
};

const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";

export function mimeOf(name: string, reported?: string | null): string {
  const clean = reported?.split(";")[0].trim().toLowerCase() ?? "";
  return AUDIO_TYPES[extensionOf(name)] ?? MIME_ALIASES[clean] ?? clean;
}

/** Opens the Files picker for a beat, or for a kit when `zip` is set. Null when the person cancels. */
export async function pickSound({ zip = false }: { zip?: boolean } = {}): Promise<LocalFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: zip ? ["application/zip", "application/x-zip-compressed"] : "audio/*",
    copyToCacheDirectory: true,
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  return { uri: asset.uri, name: asset.name, mimeType: mimeOf(asset.name, asset.mimeType), bytes: asset.size ?? null };
}

/** Thrown when the person has not allowed photos, so the screen can point to Settings. */
export class PhotosDeniedError extends Error {
  constructor() {
    super("photos permission denied");
    this.name = "PhotosDeniedError";
  }
}

async function pickFromLibrary(options: ImagePicker.ImagePickerOptions): Promise<ImagePicker.ImagePickerAsset | null> {
  const result = await ImagePicker.launchImageLibraryAsync(options);
  return result.canceled ? null : result.assets?.[0] ?? null;
}

const libraryName = (asset: ImagePicker.ImagePickerAsset, extension: string) => asset.fileName ?? `library.${extension}`;

/** `quality` below 1 makes iOS convert HEIC photos to JPEG, which is what the server accepts. */
export async function pickCover(): Promise<LocalFile | null> {
  const asset = await pickFromLibrary({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9 });
  return asset && imageFile(asset);
}

export function imageFile(asset: ImagePicker.ImagePickerAsset): LocalFile {
  const png = asset.mimeType === "image/png";
  return { uri: asset.uri, name: libraryName(asset, png ? "png" : "jpg"), mimeType: png ? "image/png" : "image/jpeg", bytes: asset.fileSize ?? null };
}

/** A picked photo when only its address was kept. */
export function photoFile(uri: string): LocalFile {
  const png = /^data:image\/png|\.png$/i.test(uri);
  return { uri, name: png ? "photo.png" : "photo.jpg", mimeType: png ? "image/png" : "image/jpeg", bytes: null };
}

export const MAX_VIDEO_SECONDS = 60;

/** iPhone clips are HEVC by default. The preset exports H.264 at 720p, which also keeps the upload small. */
export async function pickVideo(): Promise<LocalFile | null> {
  const asset = await pickFromLibrary({
    mediaTypes: ["videos"],
    allowsEditing: true,
    videoMaxDuration: MAX_VIDEO_SECONDS,
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
  });
  if (!asset) return null;
  const quicktime = asset.mimeType === "video/quicktime" || extensionOf(asset.uri) === "mov";
  return { uri: asset.uri, name: libraryName(asset, quicktime ? "mov" : "mp4"), mimeType: quicktime ? "video/quicktime" : "video/mp4", bytes: asset.fileSize ?? null };
}

/** "3.2 MB" */
export function fileSize(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}
