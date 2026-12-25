export function encodingsFor(platform) {
  const common = [
    { id: "ansi", label: "ANSI" },
    { id: "unicode", label: "Unicode" },
    { id: "unicodebe", label: "Unicode big endian" },
  ];
  if (platform === "win32") {
    return [...common, { id: "utf8bom", label: "UTF-8" }];
  }
  return [...common, { id: "utf8", label: "UTF-8" }, { id: "utf8bom", label: "UTF-8 with BOM" }];
}

export const ENCODINGS = encodingsFor(typeof window !== "undefined" && window.padoru ? window.padoru.platform : "win32");
