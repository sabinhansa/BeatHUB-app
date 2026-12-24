// Sends one file as the body of a PUT request, reporting progress. Phones stream it from disk, so a
// 50 MB beat never has to fit in memory. The web sends the picked file through XMLHttpRequest,
// because fetch cannot report upload progress.
import { Platform } from "react-native";

import type { LocalFile } from "@/src/media/files";

export interface TransportReply {
  status: number;
  body: string;
}

export interface TransportRequest {
  url: string;
  headers: Record<string, string>;
  file: LocalFile;
  /** 0 to 1. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Rejects when no answer arrived. Any HTTP status resolves. */
export type Transport = (request: TransportRequest) => Promise<TransportReply>;

const cancelled = () => Object.assign(new Error("Upload cancelled"), { name: "AbortError" });

const sendNative: Transport = async ({ url, headers, file, onProgress, signal }) => {
  const { createUploadTask, FileSystemUploadType } = await import("expo-file-system/legacy");
  if (signal?.aborted) throw cancelled();
  const task = createUploadTask(
    url,
    file.uri,
    { httpMethod: "PUT", uploadType: FileSystemUploadType.BINARY_CONTENT, headers },
    ({ totalBytesSent, totalBytesExpectedToSend }) => {
      if (totalBytesExpectedToSend > 0) onProgress?.(totalBytesSent / totalBytesExpectedToSend);
    },
  );
  const stop = () => { void task.cancelAsync().catch(() => undefined); };
  signal?.addEventListener("abort", stop);
  try {
    const reply = await task.uploadAsync();
    if (!reply) throw cancelled();
    return { status: reply.status, body: reply.body };
  } finally {
    signal?.removeEventListener("abort", stop);
  }
};

const sendWeb: Transport = async ({ url, headers, file, onProgress, signal }) => {
  const blob = await (await fetch(file.uri)).blob();
  if (signal?.aborted) throw cancelled();
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) request.setRequestHeader(name, value);
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(event.loaded / event.total); };
    request.onload = () => resolve({ status: request.status, body: request.responseText });
    request.onerror = () => reject(new Error("Upload connection failed"));
    request.onabort = () => reject(cancelled());
    signal?.addEventListener("abort", () => request.abort());
    request.send(blob);
  });
};

export const sendFile: Transport = (request) => (Platform.OS === "web" ? sendWeb : sendNative)(request);
