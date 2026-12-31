"use client";

import { useEffect, useState } from "react";
import type { Order } from "@/types/order";
import { api } from "@/lib/api/client";
import { openPrivateAttachment } from "@/lib/api/attachment-preview";
import { AttachmentRow } from "@/components/ui/attachment-group";

type DrawingVersion = { assetId: string; name: string; size: number; mimeType: string; sha256: string;
  uploadedAt: string; uploadedBy: string; active: boolean };

export function DrawingAttachments({ order, onReplace }: { order: Order; onReplace?: (file: File) => Promise<string> }) {
  const [versions, setVersions] = useState<DrawingVersion[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (order.lockVersion === undefined) return;
    let current = true;
    api<{ data: { versions: DrawingVersion[] } }>(`/projects/${encodeURIComponent(order.id)}/drawing-versions`)
      .then((response) => { if (current) { setVersions(response.data.versions); setError(""); } })
      .catch(() => { if (current) setError("Drawing versions could not be loaded."); });
    return () => { current = false; };
  }, [order.id, order.lockVersion]);
  if (order.lockVersion === undefined || (!versions.length && !error)) return null;
  const open = (item: DrawingVersion, preview: boolean) => {
    const path = `/projects/${encodeURIComponent(order.id)}/drawings/${encodeURIComponent(item.assetId)}`;
    void openPrivateAttachment(path, item.name, preview).catch(() => setError("Drawing file could not be opened."));
  };
  return <div className="attachment-version-list" aria-label="Drawing versions">
    {versions.map((version) => <AttachmentRow key={version.assetId}
      item={{ id: version.assetId, name: version.name, size: version.size, mimeType: version.mimeType,
        status: version.active ? "Current" : "Previous version" }}
      onPreview={() => open(version, true)} onDownload={() => open(version, false)}
      onReplace={version.active && onReplace ? (file) => {
        void onReplace(file).then((message) => { if (message) setError(message); });
      } : undefined} />)}
    {error ? <p className="project-form-error" role="alert">{error}</p> : null}
  </div>;
}
