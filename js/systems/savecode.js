// Portable save-code encoding. Base64URL keeps the code copy/paste friendly;
// the short FNV checksum catches truncated or corrupted codes. This is
// encoding, not secret encryption — anyone can decode it.

const PREFIX = 'OD3D1.';
const VERSION = 1;

function checksum(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(text) {
  let b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Encode any JSON-friendly object (settings, best scores, run snapshot). */
export function encodeSave(payload) {
  const data = { ...payload, v: VERSION, ts: Date.now() };
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  return PREFIX + bytesToBase64Url(bytes) + '.' + checksum(json);
}

/** Decode and verify a save code. Throws a user-readable Error on failure. */
export function decodeSave(code) {
  if (typeof code !== 'string') throw new Error('存檔碼格式錯誤');
  const text = code.trim().replace(/\s+/g, '');
  if (!text.startsWith(PREFIX)) throw new Error('不是有效的存檔碼（缺少 OD3D1 前綴）');
  const rest = text.slice(PREFIX.length);
  const dot = rest.lastIndexOf('.');
  if (dot <= 0 || dot === rest.length - 1) throw new Error('存檔碼格式錯誤');
  const payload = rest.slice(0, dot);
  const sum = rest.slice(dot + 1);
  let json;
  try {
    json = new TextDecoder().decode(base64UrlToBytes(payload));
  } catch {
    throw new Error('存檔碼不是有效的 Base64');
  }
  if (checksum(json) !== sum) throw new Error('存檔碼損壞或檢查碼不符');
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('存檔碼內容不是有效的 JSON');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('存檔碼內容錯誤');
  if (data.v !== VERSION) throw new Error(`不支援的存檔版本（${data.v ?? '?'}）`);
  return data;
}
