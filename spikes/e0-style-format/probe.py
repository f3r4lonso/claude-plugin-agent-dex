"""E0 spike: can style packages be validated safely with the standard library only?

Proves, without Pillow or any new dependency, that Agent Dex can:
  * identify the real image type from the bytes (not the extension),
  * read width/height from PNG and WebP headers without decoding pixels,
  * reject animated images, SVG, GIF and unknown types,
  * reject decompression bombs and oversized sheets before decoding,
  * check that a sheet is an exact horizontal strip (frame_w * frames x frame_h),
  * reject unsafe zip members (path traversal, absolute paths, symlinks, too many
    files, declared or real size above the limits, extreme compression ratio).

Run:  python probe.py        (prints a table and exits non-zero if a case misbehaves)
Nothing is written to disk; every sample is built in memory.
"""

from __future__ import annotations

import io
import re
import struct
import sys
import zipfile
import zlib
from dataclasses import dataclass

# ---- frozen limits (style format v1) ------------------------------------------------
MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_PACKAGE_BYTES = 12 * 1024 * 1024
MAX_FILES = 200
MAX_RATIO = 100  # uncompressed / compressed, per zip member
FRAME_MIN, FRAME_MAX = 64, 512
FRAMES_MAX = 24
MAX_SHEET_W = FRAME_MAX * FRAMES_MAX  # 12288
MAX_SHEET_H = FRAME_MAX
PNG_SIG = b"\x89PNG\r\n\x1a\n"
SAFE_NAME = re.compile(r"^[a-z0-9][a-z0-9._-]*$")
ALLOWED_EXT = {".png", ".webp", ".json", ".txt", ".md"}


class Reject(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass
class Info:
    kind: str
    width: int
    height: int


def sniff(data: bytes) -> Info:
    """Return the real type and size, or raise Reject(code)."""
    if len(data) > MAX_FILE_BYTES:
        raise Reject("file_too_large")
    if data.startswith(PNG_SIG):
        return _png(data)
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return _webp(data)
    head = data[:512].lstrip().lower()
    if head.startswith(b"<?xml") or b"<svg" in head:
        raise Reject("svg_not_allowed")
    if data[:6] in (b"GIF87a", b"GIF89a"):
        raise Reject("gif_not_allowed")
    raise Reject("unknown_image_type")


def _png(data: bytes) -> Info:
    pos, width, height, chunks, idat = 8, 0, 0, 0, 0
    seen_ihdr = False
    while pos + 8 <= len(data):
        length, ctype = struct.unpack(">I4s", data[pos : pos + 8])
        end = pos + 12 + length
        if end > len(data):
            raise Reject("png_truncated")
        chunks += 1
        if chunks > 2000:
            raise Reject("png_too_many_chunks")
        body = data[pos + 8 : pos + 8 + length]
        crc = struct.unpack(">I", data[pos + 8 + length : end])[0]
        if zlib.crc32(ctype + body) & 0xFFFFFFFF != crc:
            raise Reject("png_bad_crc")
        if ctype == b"IHDR":
            if length != 13 or seen_ihdr:
                raise Reject("png_bad_header")
            width, height = struct.unpack(">II", body[:8])
            seen_ihdr = True
        elif ctype == b"acTL":
            raise Reject("animated_not_allowed")  # APNG
        elif ctype == b"IDAT":
            idat += 1
        elif ctype == b"IEND":
            break
        pos = end
    if not seen_ihdr or idat == 0:
        raise Reject("png_incomplete")
    _check_size(width, height)
    return Info("png", width, height)


def _webp(data: bytes) -> Info:
    if len(data) < 30:
        raise Reject("webp_truncated")
    riff_len = struct.unpack("<I", data[4:8])[0]
    if riff_len + 8 > len(data) + 1:
        raise Reject("webp_truncated")
    fourcc = data[12:16]
    if fourcc == b"VP8X":
        flags = data[20]
        if flags & 0x02:  # animation bit
            raise Reject("animated_not_allowed")
        width = 1 + int.from_bytes(data[24:27], "little")
        height = 1 + int.from_bytes(data[27:30], "little")
    elif fourcc == b"VP8 ":
        width = struct.unpack("<H", data[26:28])[0] & 0x3FFF
        height = struct.unpack("<H", data[28:30])[0] & 0x3FFF
    elif fourcc == b"VP8L":
        bits = struct.unpack("<I", data[21:25])[0]
        width, height = (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    else:
        raise Reject("webp_bad_header")
    _check_size(width, height)
    return Info("webp", width, height)


def _check_size(width: int, height: int) -> None:
    if width < 1 or height < 1:
        raise Reject("image_empty")
    if width > MAX_SHEET_W or height > MAX_SHEET_H:
        raise Reject("image_too_large_pixels")  # rejected before any decode


def check_strip(info: Info, frame_w: int, frame_h: int, frames: int) -> None:
    if not (FRAME_MIN <= frame_w <= FRAME_MAX and FRAME_MIN <= frame_h <= FRAME_MAX):
        raise Reject("frame_size_out_of_range")
    if not 1 <= frames <= FRAMES_MAX:
        raise Reject("frames_out_of_range")
    if info.width != frame_w * frames or info.height != frame_h:
        raise Reject("sheet_not_exact_strip")


def check_zip(raw: bytes) -> None:
    if len(raw) > MAX_PACKAGE_BYTES:
        raise Reject("package_too_large")
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except zipfile.BadZipFile:
        raise Reject("not_a_zip") from None
    members = zf.infolist()
    if len(members) > MAX_FILES:
        raise Reject("too_many_files")
    declared = 0
    for m in members:
        name = m.filename
        if name.startswith(("/", "\\")) or ".." in name.replace("\\", "/").split("/") or ":" in name:
            raise Reject("unsafe_path")
        if (m.external_attr >> 16) & 0o170000 == 0o120000:
            raise Reject("symlink_not_allowed")
        if m.is_dir():
            continue
        base = name.replace("\\", "/").rsplit("/", 1)[-1]
        ext = "." + base.rsplit(".", 1)[-1].lower() if "." in base else ""
        if ext not in ALLOWED_EXT or not SAFE_NAME.match(base.lower()):
            raise Reject("file_type_or_name_not_allowed")
        if m.file_size > MAX_FILE_BYTES:
            raise Reject("file_too_large")
        if m.compress_size and m.file_size / m.compress_size > MAX_RATIO and m.file_size > 64 * 1024:
            raise Reject("compression_ratio_suspicious")
        declared += m.file_size
        if declared > MAX_PACKAGE_BYTES:
            raise Reject("package_too_large")
    # Never trust the declared sizes: read with a hard cap.
    real = 0
    for m in members:
        if m.is_dir():
            continue
        with zf.open(m) as fh:
            chunk = fh.read(MAX_FILE_BYTES + 1)
        if len(chunk) > MAX_FILE_BYTES:
            raise Reject("file_too_large")
        real += len(chunk)
        if real > MAX_PACKAGE_BYTES:
            raise Reject("package_too_large")


# ---- sample builders (in memory) ----------------------------------------------------
def _chunk(ctype: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + ctype + body + struct.pack(">I", zlib.crc32(ctype + body) & 0xFFFFFFFF)


def make_png(w: int, h: int, *, apng: bool = False, bad_crc: bool = False) -> bytes:
    ihdr = _chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    row = b"\x00" + b"\x00\x00\x00\x00" * w
    idat_body = zlib.compress(row * h, 9) if w * h <= 4_000_000 else zlib.compress(b"\x00", 9)
    idat = _chunk(b"IDAT", idat_body)
    actl = _chunk(b"acTL", struct.pack(">II", 2, 0)) if apng else b""
    out = PNG_SIG + ihdr + actl + idat + _chunk(b"IEND", b"")
    if bad_crc:
        out = out[:-1] + bytes([out[-1] ^ 0xFF])
    return out


def make_webp_lossless(w: int, h: int, *, animated: bool = False) -> bytes:
    if animated:
        body = b"VP8X" + struct.pack("<I", 10) + bytes([0x02, 0, 0, 0]) + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little")
    else:
        bits = (w - 1) | ((h - 1) << 14)
        payload = b"\x2f" + struct.pack("<I", bits) + b"\x00" * 8
        body = b"VP8L" + struct.pack("<I", len(payload)) + payload
    data = b"WEBP" + body
    return b"RIFF" + struct.pack("<I", len(data)) + data + b"\x00" * 6


def make_zip(members: dict[str, bytes], *, symlink: str | None = None) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, data in members.items():
            zf.writestr(name, data)
        if symlink:
            zi = zipfile.ZipInfo(symlink)
            zi.external_attr = (0o120777 << 16)
            zf.writestr(zi, "target")
    return buf.getvalue()


# ---- cases ---------------------------------------------------------------------------
def _image_case(data: bytes, expect: str | None, strip: tuple[int, int, int] | None = None):
    def run():
        info = sniff(data)
        if strip:
            check_strip(info, *strip)
    return run, expect


def cases():
    yield "PNG tira 4 cuadros 128x128 (válida)", *_image_case(make_png(512, 128), None, (128, 128, 4))
    yield "WebP lossless 6 cuadros 64x64 (válida)", *_image_case(make_webp_lossless(384, 64), None, (64, 64, 6))
    yield "PNG con 5 cuadros declarados y ancho de 4", *_image_case(make_png(512, 128), "sheet_not_exact_strip", (128, 128, 5))
    yield "PNG con alto distinto al cuadro", *_image_case(make_png(512, 100), "sheet_not_exact_strip", (128, 128, 4))
    yield "Cuadro 32x32 (menor de 64)", *_image_case(make_png(128, 32), "frame_size_out_of_range", (32, 32, 4))
    yield "APNG (animado)", *_image_case(make_png(256, 128, apng=True), "animated_not_allowed")
    yield "WebP animado", *_image_case(make_webp_lossless(256, 128, animated=True), "animated_not_allowed")
    yield "PNG con CRC dañado", *_image_case(make_png(256, 128, bad_crc=True), "png_bad_crc")
    yield "PNG 60000x60000 declarado (bomba de píxeles)", *_image_case(make_png(60000, 60000), "image_too_large_pixels")
    yield "SVG con script", *_image_case(b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "svg_not_allowed")
    yield "GIF", *_image_case(b"GIF89a" + b"\x00" * 20, "gif_not_allowed")
    yield "Texto con extensión .png", *_image_case(b"esto no es una imagen", "unknown_image_type")
    yield "Imagen de 3 MB", *_image_case(PNG_SIG + b"\x00" * (3 * 1024 * 1024), "file_too_large")

    ok = make_png(256, 128)
    manifest = b'{"format": 1}'
    yield "ZIP correcto", (lambda: check_zip(make_zip({"style.json": manifest, "characters/zorro/portrait.png": ok}))), None
    yield "ZIP con ../ (path traversal)", (lambda: check_zip(make_zip({"../evil.png": ok}))), "unsafe_path"
    yield "ZIP con ruta absoluta", (lambda: check_zip(make_zip({"/etc/evil.png": ok}))), "unsafe_path"
    yield "ZIP con unidad (C:)", (lambda: check_zip(make_zip({"C:/evil.png": ok}))), "unsafe_path"
    yield "ZIP con enlace simbólico", (lambda: check_zip(make_zip({"style.json": manifest}, symlink="link.png"))), "symlink_not_allowed"
    yield "ZIP con script .py", (lambda: check_zip(make_zip({"style.json": manifest, "run.py": b"print(1)"}))), "file_type_or_name_not_allowed"
    yield "ZIP con .svg", (lambda: check_zip(make_zip({"a.svg": b"<svg/>"}))), "file_type_or_name_not_allowed"
    yield "ZIP con nombre en mayúsculas/espacios", (lambda: check_zip(make_zip({"Mi Retrato.png": ok}))), "file_type_or_name_not_allowed"
    yield "ZIP con 201 archivos", (lambda: check_zip(make_zip({f"f{i}.txt": b"x" for i in range(201)}))), "too_many_files"
    yield "ZIP bomba (1,9 MB de ceros comprimidos a ~2 KB)", (lambda: check_zip(make_zip({"a.txt": b"\x00" * (1_900_000)}))), "compression_ratio_suspicious"
    yield "ZIP de 13 MB", (lambda: check_zip(b"PK" + b"\x00" * (13 * 1024 * 1024))), "package_too_large"
    yield "No es un ZIP", (lambda: check_zip(b"hola")), "not_a_zip"


def main() -> int:
    failures = 0
    width = max(len(name) for name, *_ in cases())
    for name, run, expect in cases():
        try:
            run()
            got = None
        except Reject as exc:
            got = exc.code
        ok = got == expect
        failures += not ok
        print(f"{'OK  ' if ok else 'FAIL'} {name.ljust(width)}  esperado={expect or 'válido'}  obtenido={got or 'válido'}")
    print(f"\n{'Todos los casos se comportan como se espera.' if not failures else f'{failures} caso(s) fallan.'}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
