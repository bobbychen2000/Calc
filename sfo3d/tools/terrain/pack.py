"""The .bin container of data/terrain/ (read by js/world/terrain_data.js): gzip( 'SFT1' | u32 length | JSON header | sections ).
Section encodings: 'h16' height grid: q = round((y + 50) / 0.05) as uint16, predicted from the west, north and north-west neighbours
(q - (w + n - nw)), high and low bytes in separate planes; 'u8' | 'i16' | 'u16' | 'u32' | 'f32' plain little-endian arrays."""
import gzip, json, os, struct
import numpy as np
HQ, H0 = 0.05, -50.0


def quant(y): return np.clip(np.round((np.asarray(y, np.float64) - H0) / HQ), 0, 65535).astype(np.uint16)
def dequant(q): return q.astype(np.float64) * HQ + H0


def enc_h16(y):
    q = quant(y).astype(np.int64); p = np.zeros_like(q); p[0, 1:] = q[0, :-1]; p[1:, 0] = q[:-1, 0]; p[1:, 1:] = q[1:, :-1] + q[:-1, 1:] - q[:-1, :-1]
    d = (q - p) & 0xFFFF; d = np.where(d >= 32768, ((65536 - d) * 2 - 1), d * 2).astype(np.uint16)     # zigzag: small residuals in the low byte
    return (d >> 8).astype(np.uint8).tobytes() + (d & 255).astype(np.uint8).tobytes()


def dec_h16(b, nz, nx):
    n = nz * nx; a = np.frombuffer(b, np.uint8, 2 * n); d = (a[:n].astype(np.int64) << 8 | a[n:]).reshape(nz, nx); d = np.where(d & 1, -((d + 1) >> 1), d >> 1)
    q = np.cumsum(np.cumsum(d, 0), 1) & 0xFFFF; return q.astype(np.uint16)


DT = {'u8': np.uint8, 'i16': np.int16, 'u16': np.uint16, 'u32': np.uint32, 'i32': np.int32, 'f32': np.float32}


def write(path, meta, sections):
    """sections: [(name, enc, array, extra dict)]"""
    H = {**meta, 'sections': []}; B = b''; parts = []; o = 0
    for name, enc, a, extra in sections:
        b = enc_h16(a) if enc == 'h16' else np.ascontiguousarray(a, DT[enc]).tobytes(); pad = -len(b) % 4; H['sections'].append({'name': name, 'enc': enc, 'shape': list(a.shape), 'off': o, 'len': len(b), **extra}); parts.append(b + b'\0' * pad); o += len(b) + pad
    j = json.dumps(H, separators=(',', ':')).encode(); j += b' ' * (-(len(j) + 8) % 4)
    raw = b'SFT1' + struct.pack('<I', len(j)) + j + b''.join(parts); os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f: f.write(gzip.compress(raw, 9, mtime=0))
    print(os.path.basename(path), os.path.getsize(path), 'bytes (raw', len(raw), ')'); return os.path.getsize(path)


def read(path):
    raw = gzip.decompress(open(path, 'rb').read()); assert raw[:4] == b'SFT1'; n = struct.unpack('<I', raw[4:8])[0]; H = json.loads(raw[8:8 + n]); S = {}
    for s in H['sections']:
        b = raw[8 + n + s['off']:8 + n + s['off'] + s['len']]; S[s['name']] = dec_h16(b, *s['shape']) if s['enc'] == 'h16' else np.frombuffer(b, DT[s['enc']]).reshape(s['shape'])
    return H, S
