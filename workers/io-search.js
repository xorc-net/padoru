const { parentPort } = require("worker_threads");
const iconv = require("iconv-lite");

function detectEncoding(buf) {
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return "utf8bom";
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return "utf16le";
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return "utf16be";
  let zeros = 0;
  const n = Math.min(buf.length, 512);
  for (let i = 1; i < n; i += 2) if (buf[i] === 0) zeros++;
  if (n > 16 && zeros > n / 6) return "utf16le";
  return "ansi";
}

function decode(buf, encoding, stripBom) {
  const enc = !encoding || encoding === "auto" ? detectEncoding(buf) : encoding;
  const strip = stripBom !== false;
  if (enc === "utf8" || enc === "utf8bom") {
    const start = strip && buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? 3 : 0;
    return { text: buf.slice(start).toString("utf8"), encoding: enc };
  }
  if (enc === "utf16le" || enc === "unicode") {
    const start = strip && buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe ? 2 : 0;
    return { text: iconv.decode(buf.slice(start), "utf16-le"), encoding: "unicode" };
  }
  if (enc === "utf16be" || enc === "unicodebe") {
    const start = strip && buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff ? 2 : 0;
    return { text: iconv.decode(buf.slice(start), "utf16-be"), encoding: "unicodebe" };
  }
  return { text: iconv.decode(buf, "windows-1252"), encoding: "ansi" };
}

function encode(text, encoding) {
  if (encoding === "unicode") {
    return Buffer.concat([Buffer.from([0xff, 0xfe]), iconv.encode(text, "utf16-le")]);
  }
  if (encoding === "unicodebe") {
    return Buffer.concat([Buffer.from([0xfe, 0xff]), iconv.encode(text, "utf16-be")]);
  }
  if (encoding === "utf8bom") {
    return Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, "utf8")]);
  }
  if (encoding === "utf8") {
    return Buffer.from(text, "utf8");
  }
  return iconv.encode(text, "windows-1252");
}

function canAnsi(text) {
  const encoded = iconv.encode(text, "windows-1252");
  return iconv.decode(encoded, "windows-1252") === text;
}

parentPort.on("message", (msg) => {
  try {
    if (msg.type === "decode") {
      const buf = Buffer.from(msg.buffer);
      parentPort.postMessage({ id: msg.id, ok: true, ...decode(buf, msg.encoding, msg.stripBom) });
    } else if (msg.type === "encode") {
      const out = encode(msg.text, msg.encoding);
      parentPort.postMessage({ id: msg.id, ok: true, buffer: out });
    } else if (msg.type === "canAnsi") {
      parentPort.postMessage({ id: msg.id, ok: true, can: canAnsi(msg.text) });
    } else if (msg.type === "find") {
      const hay = msg.matchCase ? msg.text : msg.text.toLowerCase();
      const needle = msg.matchCase ? msg.query : msg.query.toLowerCase();
      let idx = -1;
      if (!needle) {
        parentPort.postMessage({ id: msg.id, ok: true, index: -1 });
        return;
      }
      if (msg.dir === "up") {
        idx = hay.lastIndexOf(needle, Math.max(0, msg.from - 1));
      } else {
        idx = hay.indexOf(needle, msg.from);
      }
      parentPort.postMessage({ id: msg.id, ok: true, index: idx });
    }
  } catch (err) {
    parentPort.postMessage({ id: msg.id, ok: false, error: String(err && err.message ? err.message : err) });
  }
});
