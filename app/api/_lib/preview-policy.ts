export function normalizedMimeType(value: string): string {
  return value.split(";", 1)[0].trim().toLowerCase() || "application/octet-stream";
}

export function isTextPreview(value: string): boolean {
  const mimeType = normalizedMimeType(value);
  return (
    (mimeType.startsWith("text/") && mimeType !== "text/html") ||
    mimeType === "application/json" ||
    mimeType === "application/javascript" ||
    mimeType === "application/xml"
  );
}

export function isPreviewableMimeType(value: string): boolean {
  const mimeType = normalizedMimeType(value);
  if (mimeType === "image/svg+xml" || mimeType === "text/html") return false;
  return (
    mimeType.startsWith("image/") ||
    mimeType.startsWith("video/") ||
    mimeType.startsWith("audio/") ||
    mimeType === "application/pdf" ||
    isTextPreview(mimeType)
  );
}
