import type { SampleAttachmentInput } from "@/types/order";

export const SAMPLE_ATTACHMENT_MAX_BYTES = 1024 * 1024;

export function validateSampleAttachment(file: SampleAttachmentInput): string {
  if (!file || typeof file.name !== "string" || !file.name.trim() || file.name.length > 255 ||
      typeof file.mimeType !== "string" || typeof file.base64 !== "string" ||
      !Number.isInteger(file.size) || file.size < 0 || file.size > SAMPLE_ATTACHMENT_MAX_BYTES) {
    return "Choose one file no larger than 1 MB.";
  }
  const encoded = file.base64;
  if (encoded.length !== Math.ceil(file.size / 3) * 4 ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded) ||
      (encoded.length ? (encoded.length / 4 * 3 - (encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0)) : 0) !== file.size) {
    return "The selected file could not be read. Choose it again.";
  }
  return "";
}

export function readSampleAttachment(file: File): Promise<SampleAttachmentInput> {
  if (file.size > SAMPLE_ATTACHMENT_MAX_BYTES) return Promise.reject(new Error("Choose one file no larger than 1 MB."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The selected file could not be read. Choose it again."));
    reader.onabort = () => reject(new Error("Reading the selected file was cancelled."));
    reader.onload = () => {
      if (typeof reader.result !== "string" || !reader.result.includes(",")) return reject(new Error("The selected file could not be read. Choose it again."));
      const input = { name: file.name, size: file.size, mimeType: file.type, base64: reader.result.slice(reader.result.indexOf(",") + 1) };
      const error = validateSampleAttachment(input);
      if (error) reject(new Error(error)); else resolve(input);
    };
    reader.readAsDataURL(file);
  });
}
