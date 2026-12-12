/*
 * Native EXIF / GPS inspector and stripper for JPEG, PNG and WebP.
 * Plain JavaScript, no third-party code, no network access.
 *
 *   ExifTool.inspect(arrayBuffer) -> what metadata the file carries
 *   ExifTool.stripGps(arrayBuffer) -> copy of the file with GPS data erased
 *
 * stripGps works in place on a copy: GPS values are zeroed, nothing is
 * re-encoded, so the picture and the file size stay exactly the same.
 */
(function (root) {
  'use strict';

  const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  const EXIF_ID = 'Exif\0\0';
  const XMP_ID = 'http://ns.adobe.com/xap/1.0/\0';
  const MAX_IFD_ENTRIES = 512;

  // ---------- byte helpers ----------
  function str(u8, start, len) {
    let s = '';
    const end = Math.min(u8.length, start + len);
    for (let i = start; i < end; i++) s += String.fromCharCode(u8[i]);
    return s;
  }
  const u32be = (u8, o) => ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0;
  const u32le = (u8, o) => ((u8[o + 3] << 24) | (u8[o + 2] << 16) | (u8[o + 1] << 8) | u8[o]) >>> 0;

  let crcTable = null;
  function crc32(u8, start, end) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[n] = c >>> 0;
      }
    }
    let c = 0xFFFFFFFF;
    for (let i = start; i < end; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  // ---------- format detection and container scan ----------
  function detect(u8) {
    if (u8.length > 3 && u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'jpeg';
    if (u8.length > 8 && u8[0] === 0x89 && str(u8, 1, 3) === 'PNG') return 'png';
    if (u8.length > 12 && str(u8, 0, 4) === 'RIFF' && str(u8, 8, 4) === 'WEBP') return 'webp';
    return 'other';
  }

  // Each part: { kind: 'exif' | 'xmp', start, end } (end exclusive).
  // PNG parts also carry crcFrom / crcAt so the chunk CRC can be rewritten.
  function scanJpeg(u8) {
    const parts = [];
    let p = 2;
    while (p + 4 <= u8.length) {
      if (u8[p] !== 0xFF) { p++; continue; }
      const m = u8[p + 1];
      if (m === 0xFF) { p++; continue; }
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { p += 2; continue; }
      if (m === 0xD9 || m === 0xDA) break;
      const len = (u8[p + 2] << 8) | u8[p + 3];
      const s = p + 4;
      const e = p + 2 + len;
      if (len < 2 || e > u8.length) break;
      if (m === 0xE1) {
        if (str(u8, s, EXIF_ID.length) === EXIF_ID) parts.push({ kind: 'exif', start: s + EXIF_ID.length, end: e });
        else if (str(u8, s, XMP_ID.length) === XMP_ID) parts.push({ kind: 'xmp', start: s + XMP_ID.length, end: e });
      }
      p = e;
    }
    return parts;
  }

  function scanPng(u8) {
    const parts = [];
    let p = 8;
    while (p + 12 <= u8.length) {
      const len = u32be(u8, p);
      const type = str(u8, p + 4, 4);
      const ds = p + 8;
      const de = ds + len;
      if (de + 4 > u8.length) break;
      if (type === 'eXIf') parts.push({ kind: 'exif', start: ds, end: de, crcFrom: p + 4, crcAt: de });
      else if (type === 'iTXt' && str(u8, ds, 17) === 'XML:com.adobe.xmp') parts.push({ kind: 'xmp', start: ds, end: de, crcFrom: p + 4, crcAt: de });
      if (type === 'IEND') break;
      p = de + 4;
    }
    return parts;
  }

  function scanWebp(u8) {
    const parts = [];
    let p = 12;
    while (p + 8 <= u8.length) {
      const type = str(u8, p, 4);
      const len = u32le(u8, p + 4);
      const ds = p + 8;
      const de = ds + len;
      if (de > u8.length) break;
      if (type === 'EXIF') parts.push({ kind: 'exif', start: ds, end: de });
      else if (type === 'XMP ') parts.push({ kind: 'xmp', start: ds, end: de });
      p = de + (len & 1);
    }
    return parts;
  }

  function scan(u8, format) {
    if (format === 'jpeg') return scanJpeg(u8);
    if (format === 'png') return scanPng(u8);
    if (format === 'webp') return scanWebp(u8);
    return [];
  }

  // ---------- TIFF / EXIF ----------
  function parseTiff(u8, s, e) {
    if (str(u8, s, EXIF_ID.length) === EXIF_ID) s += EXIF_ID.length;
    if (e - s < 8) return null;
    let le;
    if (u8[s] === 0x49 && u8[s + 1] === 0x49) le = true;
    else if (u8[s] === 0x4D && u8[s + 1] === 0x4D) le = false;
    else return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint16(s + 2, le) !== 42) return null;
    return { u8, dv, le, s, e, ifd0: s + dv.getUint32(s + 4, le) };
  }

  const u16 = (t, o) => t.dv.getUint16(o, t.le);
  const u32 = (t, o) => t.dv.getUint32(o, t.le);

  function readIfd(t, off) {
    const out = [];
    if (off < t.s || off + 2 > t.e) return out;
    const n = Math.min(u16(t, off), MAX_IFD_ENTRIES);
    for (let i = 0; i < n; i++) {
      const eo = off + 2 + i * 12;
      if (eo + 12 > t.e) break;
      const type = u16(t, eo + 2);
      const count = u32(t, eo + 4);
      const size = (TYPE_SIZE[type] || 0) * count;
      const value = size <= 4 ? eo + 8 : t.s + u32(t, eo + 8);
      out.push({
        tag: u16(t, eo), type, count, size, entry: eo, value,
        valid: size > 0 && value >= t.s && value + size <= t.e
      });
    }
    return out;
  }

  function readAscii(t, en) {
    if (!en.valid || en.type !== 2) return '';
    let s = '';
    for (let i = 0; i < en.size; i++) {
      const c = t.u8[en.value + i];
      if (!c) break;
      s += String.fromCharCode(c);
    }
    return s.trim();
  }

  function readRationals(t, en) {
    if (!en.valid || (en.type !== 5 && en.type !== 10)) return [];
    const out = [];
    for (let i = 0; i < Math.min(en.count, 8); i++) {
      const num = t.dv.getUint32(en.value + i * 8, t.le);
      const den = t.dv.getUint32(en.value + i * 8 + 4, t.le);
      out.push(den ? num / den : NaN);
    }
    return out;
  }

  function readNumber(t, en) {
    if (!en.valid) return null;
    if (en.type === 3) return t.dv.getUint16(en.value, t.le);
    if (en.type === 4) return t.dv.getUint32(en.value, t.le);
    if (en.type === 1) return t.u8[en.value];
    return null;
  }

  function dmsToDecimal(a) {
    if (!a.length || a.some(isNaN)) return null;
    return a[0] + (a[1] || 0) / 60 + (a[2] || 0) / 3600;
  }

  function gpsPointer(t) {
    const en = readIfd(t, t.ifd0).find((x) => x.tag === 0x8825);
    const ptr = en ? readNumber(t, en) : null;
    return ptr != null && ptr >= 8 ? ptr : null;
  }

  function parseExif(u8, start, end) {
    const t = parseTiff(u8, start, end);
    if (!t) return null;
    const info = {};
    const r = { info, gpsFields: 0, lat: null, lon: null, alt: null };
    let exifPtr = null;
    let gpsPtr = null;

    readIfd(t, t.ifd0).forEach((en) => {
      switch (en.tag) {
        case 0x010F: info.make = readAscii(t, en); break;
        case 0x0110: info.model = readAscii(t, en); break;
        case 0x0131: info.software = readAscii(t, en); break;
        case 0x0132: info.dateTime = readAscii(t, en); break;
        case 0x8769: exifPtr = readNumber(t, en); break;
        case 0x8825: gpsPtr = readNumber(t, en); break;
        default:
      }
    });

    if (exifPtr != null && exifPtr >= 8) {
      readIfd(t, t.s + exifPtr).forEach((en) => {
        switch (en.tag) {
          case 0x9003: info.dateTaken = readAscii(t, en); break;
          case 0xA434: info.lens = readAscii(t, en); break;
          case 0xA431: info.serial = readAscii(t, en); break;
          case 0xA430: info.owner = readAscii(t, en); break;
          default:
        }
      });
    }

    if (gpsPtr != null && gpsPtr >= 8) {
      const g = readIfd(t, t.s + gpsPtr);
      r.gpsFields = g.length;
      let latRef = '', lonRef = '', lat = null, lon = null, altRef = 0, alt = null;
      g.forEach((en) => {
        switch (en.tag) {
          case 1: latRef = readAscii(t, en); break;
          case 2: lat = dmsToDecimal(readRationals(t, en)); break;
          case 3: lonRef = readAscii(t, en); break;
          case 4: lon = dmsToDecimal(readRationals(t, en)); break;
          case 5: altRef = readNumber(t, en) || 0; break;
          case 6: { const a = readRationals(t, en); alt = a.length && !isNaN(a[0]) ? a[0] : null; break; }
          default:
        }
      });
      if (lat != null && lon != null) {
        if (/^S/i.test(latRef)) lat = -lat;
        if (/^W/i.test(lonRef)) lon = -lon;
        // 0,0 is what many cameras write when they had no satellite fix.
        const inRange = Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
        if (inRange && (lat !== 0 || lon !== 0)) {
          r.lat = lat;
          r.lon = lon;
          if (alt != null) r.alt = altRef === 1 ? -alt : alt;
        }
      }
    }
    return r;
  }

  // Zero every GPS entry (and its out-of-line values), then make the IFD empty.
  function wipeGps(t, ifdOff) {
    if (ifdOff < t.s || ifdOff + 2 > t.e) return false;
    const total = Math.min(u16(t, ifdOff), MAX_IFD_ENTRIES);
    if (!total) return false;
    readIfd(t, ifdOff).forEach((en) => {
      if (en.valid && en.size > 4) t.u8.fill(0, en.value, en.value + en.size);
    });
    t.u8.fill(0, ifdOff + 2, Math.min(t.e, ifdOff + 2 + total * 12 + 4));
    t.dv.setUint16(ifdOff, 0, t.le);
    return true;
  }

  // ---------- XMP ----------
  function bytesToString(u8, s, e) {
    let out = '';
    for (let i = s; i < e; i += 8192) out += String.fromCharCode.apply(null, u8.subarray(i, Math.min(e, i + 8192)));
    return out;
  }

  const XMP_GPS_PATTERNS = [
    /\s+exif:GPS\w+\s*=\s*(?:"[^"]*"|'[^']*')/g,
    /<exif:GPS(\w+)>[^<]*<\/exif:GPS\1\s*>/g,
    /<exif:GPS\w+(?:\s[^>]*)?\/>/g
  ];

  function xmpValue(text, name) {
    const m = new RegExp('exif:' + name + '\\s*=\\s*"([^"]*)"').exec(text) ||
              new RegExp('<exif:' + name + '>([^<]*)<').exec(text);
    return m ? m[1].trim() : null;
  }

  // XMP writes coordinates as "DDD,MM.mmk" or "DDD,MM,SSk" (k = N/S/E/W).
  function parseXmpCoord(s) {
    if (!s) return null;
    const m = /^(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?(?:,(\d+(?:\.\d+)?))?\s*([NSEW])?$/i.exec(s);
    if (!m) return null;
    let v = parseFloat(m[1]) + (m[2] ? parseFloat(m[2]) / 60 : 0) + (m[3] ? parseFloat(m[3]) / 3600 : 0);
    if (m[4] && /[SW]/i.test(m[4])) v = -v;
    return v;
  }

  function parseXmp(u8, start, end) {
    const text = bytesToString(u8, start, end);
    const r = { present: /exif:GPS\w+/.test(text), lat: null, lon: null };
    if (r.present) {
      const lat = parseXmpCoord(xmpValue(text, 'GPSLatitude'));
      const lon = parseXmpCoord(xmpValue(text, 'GPSLongitude'));
      if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0)) {
        r.lat = lat;
        r.lon = lon;
      }
    }
    return r;
  }

  // Overwrite GPS properties with spaces; the XML stays valid and the length is unchanged.
  function blankXmpGps(u8, start, end) {
    const text = bytesToString(u8, start, end);
    let n = 0;
    XMP_GPS_PATTERNS.forEach((re) => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text)) !== null) {
        u8.fill(0x20, start + m.index, start + m.index + m[0].length);
        n++;
        if (m[0].length === 0) re.lastIndex++;
      }
    });
    return n;
  }

  // ---------- public API ----------
  function inspect(buffer) {
    const u8 = new Uint8Array(buffer);
    const format = detect(u8);
    const res = {
      format,
      hasExif: false,
      hasXmp: false,
      info: {},
      gps: { found: false, hasFields: false, lat: null, lon: null, alt: null, source: null }
    };
    if (format === 'other') return res;

    scan(u8, format).forEach((part) => {
      try {
        if (part.kind === 'exif') {
          const x = parseExif(u8, part.start, part.end);
          if (!x) return;
          res.hasExif = true;
          Object.keys(x.info).forEach((k) => { if (x.info[k] && !res.info[k]) res.info[k] = x.info[k]; });
          if (x.gpsFields) res.gps.hasFields = true;
          if (x.lat != null && !res.gps.found) {
            res.gps.found = true;
            res.gps.lat = x.lat; res.gps.lon = x.lon; res.gps.alt = x.alt; res.gps.source = 'EXIF';
          }
        } else {
          res.hasXmp = true;
          const x = parseXmp(u8, part.start, part.end);
          if (x.present) res.gps.hasFields = true;
          if (x.lat != null && !res.gps.found) {
            res.gps.found = true;
            res.gps.lat = x.lat; res.gps.lon = x.lon; res.gps.source = 'XMP';
          }
        }
      } catch (err) {
        // A damaged metadata block must never break the page; skip it.
      }
    });
    if (res.gps.found) res.gps.hasFields = true;
    return res;
  }

  function stripGps(buffer) {
    const src = new Uint8Array(buffer);
    const format = detect(src);
    const data = new Uint8Array(src);
    let changed = false;

    scan(data, format).forEach((part) => {
      let touched = false;
      try {
        if (part.kind === 'exif') {
          const t = parseTiff(data, part.start, part.end);
          const ptr = t ? gpsPointer(t) : null;
          if (ptr != null) touched = wipeGps(t, t.s + ptr);
        } else {
          touched = blankXmpGps(data, part.start, part.end) > 0;
        }
      } catch (err) {
        touched = false;
      }
      if (touched) {
        changed = true;
        if (part.crcAt !== undefined) {
          const c = crc32(data, part.crcFrom, part.crcAt);
          data[part.crcAt] = c >>> 24;
          data[part.crcAt + 1] = (c >>> 16) & 0xFF;
          data[part.crcAt + 2] = (c >>> 8) & 0xFF;
          data[part.crcAt + 3] = c & 0xFF;
        }
      }
    });
    return { format, changed, data };
  }

  const api = { inspect, stripGps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ExifTool = api;
})(typeof window !== 'undefined' ? window : this);
