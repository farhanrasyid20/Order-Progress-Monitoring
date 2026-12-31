import { apiBlob } from "./client";

export function canPreviewAttachment(mimeType?: string) {
  return mimeType === "application/pdf" || ['image/png','image/jpeg','image/webp','image/gif','image/bmp'].includes(mimeType ?? '');
}

export async function openAttachmentBlob(blob: Blob, name: string, preview = true, openedTab?: Window | null) {
  const url = URL.createObjectURL(blob);
  if (preview && canPreviewAttachment(blob.type)) {
    const tab = openedTab ?? window.open("", "_blank");
    if (!tab) { URL.revokeObjectURL(url); throw new Error("Preview tab was blocked."); }
    tab.opener = null;
    tab.location.href = url;
  } else {
    openedTab?.close();
    const link = document.createElement("a"); link.href = url; link.download = name;
    document.body.appendChild(link); link.click(); link.remove();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function openPrivateAttachment(path: string, name: string, preview = true) {
  const tab = preview ? window.open("", "_blank") : null;
  try {
    const blob = await apiBlob(path + (preview ? "?preview=1" : ""));
    await openAttachmentBlob(blob, name, preview, tab);
  } catch (error) { tab?.close(); throw error; }
}
