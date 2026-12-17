"""In-memory builders for style packages (no Pillow, no files on disk)."""

from __future__ import annotations

import io
import json
import struct
import zipfile
import zlib
from typing import Any

PNG_SIG = b"\x89PNG\r\n\x1a\n"


def chunk(ctype: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + ctype + body + struct.pack(">I", zlib.crc32(ctype + body) & 0xFFFFFFFF)


def make_png(
    w: int,
    h: int,
    *,
    apng: bool = False,
    bad_crc: bool = False,
    extra_chunks: bytes = b"",
    raw_override: bytes | None = None,
    declared: tuple[int, int] | None = None,
) -> bytes:
    """RGBA 8-bit PNG. `declared` lies about the size in IHDR; `raw_override` replaces the pixels."""
    dw, dh = declared or (w, h)
    ihdr = chunk(b"IHDR", struct.pack(">IIBBBBB", dw, dh, 8, 6, 0, 0, 0))
    raw = raw_override if raw_override is not None else (b"\x00" + b"\x00\x00\x00\x00" * w) * h
    idat = chunk(b"IDAT", zlib.compress(raw, 9))
    actl = chunk(b"acTL", struct.pack(">II", 2, 0)) if apng else b""
    out = PNG_SIG + ihdr + actl + extra_chunks + idat + chunk(b"IEND", b"")
    if bad_crc:
        out = out[:-1] + bytes([out[-1] ^ 0xFF])
    return out


def riff(chunks: list[tuple[bytes, bytes]]) -> bytes:
    body = b"WEBP"
    for fourcc, data in chunks:
        body += fourcc + struct.pack("<I", len(data)) + data + (b"\x00" if len(data) & 1 else b"")
    return b"RIFF" + struct.pack("<I", len(body)) + body


def vp8l(w: int, h: int) -> tuple[bytes, bytes]:
    bits = (w - 1) | ((h - 1) << 14)
    return b"VP8L", b"\x2f" + struct.pack("<I", bits) + b"\x00" * 8


def vp8(w: int, h: int) -> tuple[bytes, bytes]:
    return b"VP8 ", b"\x10\x02\x00" + b"\x9d\x01\x2a" + struct.pack("<HH", w, h) + b"\x00" * 6


def vp8x(w: int, h: int, flags: int = 0) -> tuple[bytes, bytes]:
    return b"VP8X", bytes([flags, 0, 0, 0]) + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little")


def make_webp(w: int, h: int, *, lossy: bool = False) -> bytes:
    return riff([vp8(w, h) if lossy else vp8l(w, h)])


def make_apng(
    w: int, h: int, frames: int = 3, *, delay_cs: int = 10, extra_chunks: bytes = b"", declared: int | None = None
) -> bytes:
    """Animated PNG: acTL, one fcTL per frame, IDAT for frame 0 and fdAT for the rest."""
    ihdr = chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    raw = zlib.compress((b"\x00" + b"\x00\x00\x00\x00" * w) * h, 9)
    out = PNG_SIG + ihdr + chunk(b"acTL", struct.pack(">II", declared or frames, 0)) + extra_chunks
    seq = 0
    for i in range(frames):
        fctl = struct.pack(">IIIIIHHBB", seq, w, h, 0, 0, delay_cs, 100, 0, 0)
        seq += 1
        out += chunk(b"fcTL", fctl)
        if i == 0:
            out += chunk(b"IDAT", raw)
        else:
            out += chunk(b"fdAT", struct.pack(">I", seq) + raw)
            seq += 1
    return out + chunk(b"IEND", b"")


def make_gif(
    w: int,
    h: int,
    frames: int = 3,
    *,
    delay_cs: int = 10,
    comment: bytes | None = None,
    loop: bool = True,
    frame_rect: tuple[int, int, int, int] | None = None,
) -> bytes:
    out = b"GIF89a" + struct.pack("<HHBBB", w, h, 0, 0, 0)
    if loop:
        out += b"\x21\xff\x0bNETSCAPE2.0\x03\x01\x00\x00\x00"
    if comment is not None:
        out += b"\x21\xfe" + bytes([len(comment)]) + comment + b"\x00"
    left, top, fw, fh = frame_rect or (0, 0, w, h)
    for _ in range(frames):
        out += b"\x21\xf9\x04\x00" + struct.pack("<H", delay_cs) + b"\x00\x00"
        out += b"\x2c" + struct.pack("<HHHHB", left, top, fw, fh, 0x80) + b"\x00\x00\x00\xff\xff\xff"
        out += b"\x02\x02\x44\x01\x00"
    return out + b"\x3b"


def make_webp_anim(w: int, h: int, frames: int = 3, *, duration_ms: int = 100, extra: list | None = None) -> bytes:
    anim = (b"ANIM", b"\x00" * 4 + b"\x00\x00")
    parts = [vp8x(w, h, flags=0x02 | 0x10), anim]
    for _ in range(frames):
        fourcc, payload = vp8l(w, h)
        nested = fourcc + struct.pack("<I", len(payload)) + payload + (b"\x00" if len(payload) & 1 else b"")
        head = (0).to_bytes(3, "little") * 2 + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little")
        parts.append((b"ANMF", head + duration_ms.to_bytes(3, "little") + b"\x00" + nested))
    parts += extra or []
    return riff(parts)


def make_zip(members: dict[str, bytes], *, symlink: str | None = None, encrypted: bool = False) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in members.items():
            zf.writestr(name, data)
        if symlink:
            zi = zipfile.ZipInfo(symlink)
            zi.external_attr = 0o120777 << 16
            zf.writestr(zi, "target")
    raw = buf.getvalue()
    if encrypted:  # set the "encrypted" bit in every central-directory header
        out = bytearray(raw)
        pos = 0
        while (pos := out.find(b"PK\x01\x02", pos)) != -1:
            out[pos + 8] |= 0x01
            pos += 4
        raw = bytes(out)
    return raw


def manifest(**over: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "format": 1,
        "id": "mi-estilo",
        "name": "Mi estilo",
        "author": "Tester",
        "description": "Estilo de prueba",
        "license": "MIT",
        "characters": [
            {
                "id": "zorro",
                "name": "Zorro",
                "alt": "Un zorro naranja con gafas",
                "frame": {"w": 64, "h": 64},
                "portrait": "characters/zorro/portrait.png",
                "icon": "characters/zorro/icon.png",
                "states": {"working": {"file": "characters/zorro/working.png", "frames": 4, "fps": 8}},
            }
        ],
    }
    base.update(over)
    return base


def style_files(m: dict[str, Any] | None = None) -> dict[str, bytes]:
    """A valid package matching `manifest()`."""
    return {
        "style.json": json.dumps(m or manifest()).encode(),
        "characters/zorro/portrait.png": make_png(64, 64),
        "characters/zorro/icon.png": make_png(64, 64),
        "characters/zorro/working.png": make_png(256, 64),
        "LICENCIA.txt": b"MIT",
    }


def with_manifest(files: dict[str, bytes], m: dict[str, Any]) -> dict[str, bytes]:
    return {**files, "style.json": json.dumps(m).encode()}
