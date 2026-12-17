"""Style packages: validate, sanitise, install and read community-made art styles.

A style package is pure data (docs/estilos-formato-v1.md): a `style.json` manifest plus static
PNG/WebP images. Nothing in a package is ever executed. Everything here uses only the standard
library; images are inspected from their headers and (for PNG) a bounded decompression, never
decoded to pixels.

Messages are user-facing Spanish text and never contain absolute paths. Error `code` values are
stable (they are the contract with the API and the UI).
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
import secrets
import shutil
import stat
import struct
import time
import zipfile
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from agent_dex.config import Settings

__all__ = [
    "ImageInfo",
    "InvalidStyle",
    "Report",
    "StyleError",
    "asset_path",
    "get_style",
    "install_style",
    "list_styles",
    "read_folder",
    "read_zip",
    "remove_style",
    "sniff_image",
    "validate_package",
    "verify_installed",
]

log = logging.getLogger("agent_dex.styles")

FORMAT_VERSION = 1

# ---- frozen limits (docs/estilos-formato-v1.md) -------------------------------------
MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_PACKAGE_BYTES = 12 * 1024 * 1024
MAX_MANIFEST_BYTES = 64 * 1024
MAX_FILES = 200
MAX_ZIP_RATIO = 100
RATIO_MIN_BYTES = 64 * 1024
FRAME_MIN, FRAME_MAX = 64, 512
FRAMES_MAX = 24
MAX_SHEET_W = FRAME_MAX * FRAMES_MAX
MAX_SHEET_H = FRAME_MAX
COVER_MAX = 1024
HARD_PIXEL_CAP = 16384  # any header above this is rejected before anything else
MAX_PNG_CHUNKS = 2000
MAX_WEBP_CHUNKS = 1000
MAX_GIF_BLOCKS = 5000
MAX_ANIM_FRAMES = 60
MAX_ANIM_MS = 10_000
MAX_ANIM_PIXELS = 8_000_000  # canvas width x height x frames
MAX_CHARACTERS = 40
MAX_FREE_TIME = 12
RESERVED_IDS = frozenset({"clasico", "classic", "default", "agent-dex"})

STATES = ("working", "training", "resting", "free", "waiting", "error")
PNG_SIG = b"\x89PNG\r\n\x1a\n"
PNG_KEEP = frozenset({b"IHDR", b"PLTE", b"tRNS", b"IDAT", b"IEND"})
PNG_KEEP_ANIM = PNG_KEEP | {b"acTL", b"fcTL", b"fdAT"}
WEBP_KEEP = frozenset({b"VP8X", b"ALPH", b"VP8 ", b"VP8L"})
WEBP_KEEP_ANIM = WEBP_KEEP | {b"ANIM", b"ANMF"}
PNG_SAMPLES = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}

SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
REF_PATH = re.compile(r"^[a-z0-9][a-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)*\.(png|webp)$")
REF_ANIM_PATH = re.compile(r"^[a-z0-9][a-z0-9._-]*(/[a-z0-9][a-z0-9._-]*)*\.(png|webp|gif)$")
MEMBER_SEGMENT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")
ACCENT = re.compile(r"^#[0-9a-fA-F]{6}$")
ALLOWED_EXT = (".png", ".webp", ".gif", ".txt", ".md", ".json")
LICENSE_FILES = ("LICENCIA.txt", "LICENSE.txt", "LICENCIA.md", "LICENSE.md")
EXTRA_OK = {"style.json", "README.md", *LICENSE_FILES}

MESSAGES: dict[str, str] = {
    # package level
    "not_a_zip": "El archivo no es un ZIP válido.",
    "package_too_large": "El paquete pesa más de 12 MB.",
    "too_many_files": "El paquete tiene más de 200 archivos.",
    "unsafe_path": "El paquete contiene una ruta no permitida (con «..», absoluta o con unidad).",
    "symlink_not_allowed": "El paquete contiene un enlace simbólico; no se permiten.",
    "encrypted_not_allowed": "El paquete contiene archivos cifrados; no se permiten.",
    "file_type_or_name_not_allowed": "Un archivo tiene un tipo o un nombre no permitido.",
    "duplicate_file": "El paquete contiene dos archivos con el mismo nombre.",
    "compression_ratio_suspicious": "Un archivo está comprimido de forma sospechosa.",
    "file_too_large": "Un archivo pesa más de 2 MB.",
    "folder_unreadable": "No se pudo leer la carpeta del estilo.",
    # manifest
    "manifest_missing": "Falta el archivo style.json.",
    "manifest_too_large": "El archivo style.json es demasiado grande.",
    "manifest_invalid_json": "El archivo style.json no es un JSON válido.",
    "manifest_invalid": "El manifiesto style.json no cumple el formato.",
    "format_unsupported": "Este estilo usa un formato más nuevo; necesita una versión más reciente de Agent Dex.",
    "style_id_reserved": "Ese identificador está reservado; elige otro.",
    "duplicate_character": "Hay dos personajes con el mismo identificador.",
    "license_file_missing": "La licencia es «custom»: falta el archivo LICENCIA.txt.",
    "non_manifest_json": "Solo se permite style.json como archivo JSON.",
    # references
    "file_missing": "El manifiesto cita un archivo que no está en el paquete.",
    "unreferenced_file": "Hay un archivo que el manifiesto no usa; se ignorará.",
    # images
    "image_unknown_type": "Un archivo no es una imagen PNG o WebP real.",
    "svg_not_allowed": "No se admiten imágenes SVG.",
    "gif_not_allowed": "Los GIF solo se admiten como animación de estado o de tiempo libre.",
    "animated_not_allowed": "Esta imagen debe ser fija (retrato, icono y portada no se animan).",
    "gif_truncated": "Un GIF está incompleto.",
    "gif_bad_header": "Un GIF tiene una estructura no válida.",
    "frames_out_of_range": "Una animación tiene demasiados cuadros (máximo 60) o ninguno.",
    "frames_required": "Una hoja fija necesita indicar cuántos cuadros tiene (campo frames).",
    "animation_size_mismatch": "El tamaño de la animación debe ser igual al del cuadro del personaje.",
    "animated_frames_mismatch": "El número de cuadros indicado no coincide con el de la animación.",
    "animation_too_long": "Una animación dura más de 10 segundos.",
    "animation_too_heavy": "Una animación es demasiado pesada (ancho × alto × cuadros).",
    "image_empty": "Una imagen no tiene tamaño.",
    "image_too_large_pixels": "Una imagen tiene un tamaño en píxeles excesivo.",
    "png_truncated": "Una imagen PNG está incompleta.",
    "png_bad_crc": "Una imagen PNG está dañada (suma de verificación incorrecta).",
    "png_bad_header": "Una imagen PNG tiene una cabecera no válida.",
    "png_incomplete": "Una imagen PNG está incompleta.",
    "png_too_many_chunks": "Una imagen PNG tiene demasiados bloques.",
    "png_bad_data": "Una imagen PNG tiene datos corruptos o desproporcionados.",
    "webp_truncated": "Una imagen WebP está incompleta.",
    "webp_bad_header": "Una imagen WebP tiene una cabecera no válida.",
    "sheet_not_exact_strip": "La hoja no mide exactamente (ancho de cuadro × cuadros) por alto de cuadro.",
    "cover_too_large": "La portada supera 1024 × 1024 píxeles.",
    # store
    "invalid_style": "El estilo no es válido.",
    "confirmation_required": "Falta la confirmación de la persona.",
    "rights_not_accepted": "Falta aceptar que el autor tiene derecho a usar este arte.",
    "name_taken": "Ya hay un estilo instalado con ese identificador.",
    "not_found": "No se encontró el estilo.",
    "write_failed": "No se pudo guardar el estilo; no se instaló nada.",
}


@dataclass(frozen=True)
class Issue:
    code: str
    message: str
    path: str | None = None

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {"code": self.code, "message": self.message}
        if self.path:
            out["path"] = self.path
        return out


def _issue(code: str, path: str | None = None, detail: str | None = None) -> Issue:
    msg = MESSAGES[code]
    if detail:
        msg = f"{msg} ({detail})"
    return Issue(code, msg, path)


class StyleError(Exception):
    """One failure with a stable `code`; `path` is a path inside the package, never on disk."""

    def __init__(self, code: str, path: str | None = None, detail: str | None = None) -> None:
        self.issue = _issue(code, path, detail)
        self.code = code
        self.path = path
        self.message = self.issue.message
        super().__init__(self.message)


class InvalidStyle(StyleError):
    def __init__(self, issues: list[Issue]) -> None:
        super().__init__("invalid_style")
        self.issues = list(issues)


# ======================================================================================
# Images
# ======================================================================================
@dataclass(frozen=True)
class ImageInfo:
    kind: str  # "png" | "webp" | "gif"
    width: int
    height: int
    frames: int = 1
    duration_ms: int = 0
    animated: bool = False


def _png_chunks(data: bytes):
    """Yield (type, body, raw_chunk) for every chunk; verifies lengths and CRCs."""
    pos, count = 8, 0
    while pos + 12 <= len(data):
        length, ctype = struct.unpack(">I4s", data[pos : pos + 8])
        end = pos + 12 + length
        if end > len(data):
            raise StyleError("png_truncated")
        count += 1
        if count > MAX_PNG_CHUNKS:
            raise StyleError("png_too_many_chunks")
        body = data[pos + 8 : pos + 8 + length]
        crc = struct.unpack(">I", data[pos + 8 + length : end])[0]
        if zlib.crc32(ctype + body) & 0xFFFFFFFF != crc:
            raise StyleError("png_bad_crc")
        yield ctype, body, data[pos:end]
        pos = end
        if ctype == b"IEND":
            return
    raise StyleError("png_truncated")


def _png_info(data: bytes, allow_animated: bool = False) -> ImageInfo:
    ihdr: bytes | None = None
    idat = iend = False
    actl: int | None = None
    fctl: list[bytes] = []
    for ctype, body, _ in _png_chunks(data):
        if ctype == b"IHDR":
            if len(body) != 13 or ihdr is not None:
                raise StyleError("png_bad_header")
            ihdr = body
        elif ctype == b"acTL":
            if not allow_animated:
                raise StyleError("animated_not_allowed")
            if len(body) != 8 or actl is not None:
                raise StyleError("png_bad_header")
            actl = struct.unpack(">II", body)[0]
        elif ctype == b"fcTL":
            if len(body) != 26:
                raise StyleError("png_bad_header")
            fctl.append(body)
        elif ctype == b"IDAT":
            idat = True
        elif ctype == b"IEND":
            iend = True
    if ihdr is None or not idat or not iend:
        raise StyleError("png_incomplete")
    width, height = struct.unpack(">II", ihdr[:8])
    if actl is None:
        return ImageInfo("png", width, height)
    if not 1 <= actl <= MAX_ANIM_FRAMES:
        raise StyleError("frames_out_of_range")
    if len(fctl) != actl:
        raise StyleError("png_bad_header")
    total = 0
    for body in fctl:
        fw, fh, fx, fy, num, den = struct.unpack(">IIIIHH", body[4:24])
        if fw < 1 or fh < 1 or fx + fw > width or fy + fh > height:
            raise StyleError("png_bad_header")
        ms = int(1000 * num / (den or 100))
        total += max(ms, 10)
    return ImageInfo("png", width, height, actl, total, True)


def _u24(b: bytes) -> int:
    return int.from_bytes(b, "little")


def _webp_chunks(data: bytes) -> list[tuple[bytes, bytes]]:
    if len(data) < 20:
        raise StyleError("webp_truncated")
    riff_len = struct.unpack("<I", data[4:8])[0]
    end = 8 + riff_len
    if end > len(data) or riff_len < 12:
        raise StyleError("webp_truncated")
    pos, out = 12, []
    while pos + 8 <= end:
        fourcc = data[pos : pos + 4]
        size = struct.unpack("<I", data[pos + 4 : pos + 8])[0]
        body_end = pos + 8 + size
        if body_end > end:
            raise StyleError("webp_truncated")
        out.append((fourcc, data[pos + 8 : body_end]))
        if len(out) > MAX_WEBP_CHUNKS:
            raise StyleError("webp_bad_header")
        pos = body_end + (size & 1)
    return out


def _vp8_dims(body: bytes) -> tuple[int, int]:
    if len(body) < 10 or body[3:6] != b"\x9d\x01\x2a":
        raise StyleError("webp_bad_header")
    return struct.unpack("<H", body[6:8])[0] & 0x3FFF, struct.unpack("<H", body[8:10])[0] & 0x3FFF


def _vp8l_dims(body: bytes) -> tuple[int, int]:
    if len(body) < 5 or body[0] != 0x2F:
        raise StyleError("webp_bad_header")
    bits = struct.unpack("<I", body[1:5])[0]
    return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1


def _webp_info(data: bytes, allow_animated: bool = False) -> ImageInfo:
    chunks = _webp_chunks(data)
    kinds = [c for c, _ in chunks]
    canvas: tuple[int, int] | None = None
    flagged = False
    for fourcc, body in chunks:
        if fourcc == b"VP8X":
            if len(body) < 10:
                raise StyleError("webp_bad_header")
            flagged = bool(body[0] & 0x02)
            canvas = (1 + _u24(body[4:7]), 1 + _u24(body[7:10]))
    if flagged or b"ANIM" in kinds or b"ANMF" in kinds:
        if not allow_animated:
            raise StyleError("animated_not_allowed")
        return _webp_animation(chunks, canvas)
    inner: tuple[int, int] | None = None
    for fourcc, body in chunks:
        if fourcc == b"VP8 ":
            inner = _vp8_dims(body)
        elif fourcc == b"VP8L":
            inner = _vp8l_dims(body)
    if inner is None:
        raise StyleError("webp_bad_header")
    if b"ALPH" in kinds and b"VP8 " not in kinds:
        raise StyleError("webp_bad_header")
    if canvas is not None and canvas != inner:
        raise StyleError("webp_bad_header")
    width, height = canvas or inner
    return ImageInfo("webp", width, height)


def _webp_animation(chunks: list[tuple[bytes, bytes]], canvas: tuple[int, int] | None) -> ImageInfo:
    kinds = [c for c, _ in chunks]
    if canvas is None or b"ANIM" not in kinds:
        raise StyleError("webp_bad_header")
    frames = total = 0
    for fourcc, body in chunks:
        if fourcc != b"ANMF":
            continue
        if len(body) < 16:
            raise StyleError("webp_bad_header")
        fx, fy = 2 * _u24(body[0:3]), 2 * _u24(body[3:6])
        fw, fh = 1 + _u24(body[6:9]), 1 + _u24(body[9:12])
        if fx + fw > canvas[0] or fy + fh > canvas[1]:
            raise StyleError("webp_bad_header")
        frames += 1
        if frames > MAX_ANIM_FRAMES:
            raise StyleError("frames_out_of_range")
        total += max(_u24(body[12:15]), 10)
    if frames < 1:
        raise StyleError("frames_out_of_range")
    return ImageInfo("webp", canvas[0], canvas[1], frames, total, True)


def _gif_subblocks(data: bytes, pos: int) -> int:
    """Position just after the zero-length terminator of a run of data sub-blocks."""
    while True:
        if pos >= len(data):
            raise StyleError("gif_truncated")
        size = data[pos]
        pos += 1
        if size == 0:
            return pos
        pos += size
        if pos > len(data):
            raise StyleError("gif_truncated")


def _gif(data: bytes) -> tuple[ImageInfo, bytes]:
    """Walk a GIF block by block. Returns its info and a copy without comments/unknown extensions.

    Pixel data (LZW) is not decoded here; the browser does that. Counts, sizes and durations
    are bounded before anything is trusted.
    """
    if len(data) < 14:
        raise StyleError("gif_truncated")
    width, height, packed = struct.unpack("<HHB", data[6:11])
    pos = 13
    out = bytearray(data[:13])
    if packed & 0x80:
        n = 3 * (2 ** ((packed & 7) + 1))
        if pos + n > len(data):
            raise StyleError("gif_truncated")
        out += data[pos : pos + n]
        pos += n
    frames = total = blocks = 0
    delay_cs: int | None = None
    while True:
        if pos >= len(data):
            raise StyleError("gif_truncated")
        blocks += 1
        if blocks > MAX_GIF_BLOCKS:
            raise StyleError("gif_bad_header")
        lead = data[pos]
        if lead == 0x3B:
            out.append(0x3B)
            break
        if lead == 0x21:
            if pos + 2 > len(data):
                raise StyleError("gif_truncated")
            label, body_at = data[pos + 1], pos + 2
            end = _gif_subblocks(data, body_at)
            first = data[body_at + 1 : body_at + 1 + data[body_at]]
            if label == 0xF9:
                if len(first) != 4:
                    raise StyleError("gif_bad_header")
                delay_cs = struct.unpack("<H", first[1:3])[0]
                out += data[pos:end]
            elif label == 0xFF and first == b"NETSCAPE2.0":
                out += data[pos:end]  # the loop count is the only application extension kept
            pos = end
            continue
        if lead != 0x2C:
            raise StyleError("gif_bad_header")
        if pos + 10 > len(data):
            raise StyleError("gif_truncated")
        left, top, iw, ih, flags = struct.unpack("<HHHHB", data[pos + 1 : pos + 10])
        if iw < 1 or ih < 1 or left + iw > width or top + ih > height:
            raise StyleError("gif_bad_header")
        at = pos + 10
        if flags & 0x80:
            at += 3 * (2 ** ((flags & 7) + 1))
        if at >= len(data) or not 2 <= data[at] <= 8:
            raise StyleError("gif_bad_header")
        end = _gif_subblocks(data, at + 1)
        frames += 1
        if frames > MAX_ANIM_FRAMES:
            raise StyleError("frames_out_of_range")
        cs = delay_cs if delay_cs is not None and delay_cs > 1 else 10  # browsers treat 0 or 1 as 100 ms
        total += cs * 10
        delay_cs = None
        out += data[pos:end]
        pos = end
    if frames < 1:
        raise StyleError("frames_out_of_range")
    return ImageInfo("gif", width, height, frames, total, True), bytes(out)


def sniff_image(data: bytes, *, allow_animated: bool = False) -> ImageInfo:
    """Real type and size from the bytes (never the extension). Raises StyleError.

    Animated PNG, WebP and GIF are only accepted with allow_animated=True.
    """
    if len(data) > MAX_FILE_BYTES:
        raise StyleError("file_too_large")
    if data.startswith(PNG_SIG):
        info = _png_info(data, allow_animated)
    elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        info = _webp_info(data, allow_animated)
    elif data[:6] in (b"GIF87a", b"GIF89a"):
        if not allow_animated:
            raise StyleError("gif_not_allowed")
        info = _gif(data)[0]
    else:
        head = data[:512].lstrip().lower()
        if head.startswith(b"<?xml") or b"<svg" in head:
            raise StyleError("svg_not_allowed")
        raise StyleError("image_unknown_type")
    if info.width < 1 or info.height < 1:
        raise StyleError("image_empty")
    if info.width > HARD_PIXEL_CAP or info.height > HARD_PIXEL_CAP:
        raise StyleError("image_too_large_pixels")
    return info


def _check_bounds(info: ImageInfo, max_w: int, max_h: int) -> None:
    if info.width > max_w or info.height > max_h:
        raise StyleError("image_too_large_pixels")


def _check_animation(info: ImageInfo, frame_w: int, frame_h: int, frames: int | None) -> None:
    if (info.width, info.height) != (frame_w, frame_h):
        raise StyleError("animation_size_mismatch")
    if frames is not None and frames != info.frames:
        raise StyleError("animated_frames_mismatch")
    if info.duration_ms > MAX_ANIM_MS:
        raise StyleError("animation_too_long")
    if info.width * info.height * info.frames > MAX_ANIM_PIXELS:
        raise StyleError("animation_too_heavy")


def _check_strip(info: ImageInfo, frame_w: int, frame_h: int, frames: int) -> None:
    if not 1 <= frames <= FRAMES_MAX:
        raise StyleError("frames_out_of_range")
    if info.width != frame_w * frames or info.height != frame_h:
        raise StyleError("sheet_not_exact_strip")


def _png_verify_and_strip(data: bytes, animated: bool = False) -> bytes:
    """Bounded decompression check plus metadata removal. Output keeps only critical chunks."""
    kept: list[bytes] = []
    idat: list[bytes] = []
    ihdr = b""
    for ctype, body, raw in _png_chunks(data):
        if ctype == b"IHDR":
            ihdr = body
        if ctype == b"IDAT":
            idat.append(body)
        if ctype in (PNG_KEEP_ANIM if animated else PNG_KEEP):
            kept.append(raw)
    width, height, depth, color, _comp, _flt, interlace = struct.unpack(">IIBBBBB", ihdr)
    if color not in PNG_SAMPLES or depth not in (1, 2, 4, 8, 16):
        raise StyleError("png_bad_header")
    row_bytes = (width * PNG_SAMPLES[color] * depth + 7) // 8 + 1
    expected = height * row_bytes
    cap = expected if interlace == 0 else height * (width * 8 + 8) + 64
    dec = zlib.decompressobj()
    total = 0
    try:
        for piece in idat:
            buf = piece
            while buf:
                out = dec.decompress(buf, 1 << 20)
                total += len(out)
                if total > cap:
                    raise StyleError("png_bad_data")
                buf = dec.unconsumed_tail
        total += len(dec.flush())
    except zlib.error:
        raise StyleError("png_bad_data") from None
    if not dec.eof or total > cap or (interlace == 0 and total != expected):
        raise StyleError("png_bad_data")
    return PNG_SIG + b"".join(kept)


def _webp_strip(data: bytes, animated: bool = False) -> bytes:
    """Drop EXIF/XMP/ICC and any unknown chunk; clear their VP8X flags; rebuild the container."""
    parts: list[bytes] = []
    for fourcc, body in _webp_chunks(data):
        if fourcc not in (WEBP_KEEP_ANIM if animated else WEBP_KEEP):
            continue
        if fourcc == b"VP8X":
            body = bytes([body[0] & ~(0x20 | 0x08 | 0x04)]) + body[1:]
        pad = b"\x00" if len(body) & 1 else b""
        parts.append(fourcc + struct.pack("<I", len(body)) + body + pad)
    payload = b"WEBP" + b"".join(parts)
    return b"RIFF" + struct.pack("<I", len(payload)) + payload


def _sanitize(data: bytes, info: ImageInfo) -> bytes:
    if info.kind == "png":
        return _png_verify_and_strip(data, info.animated)
    if info.kind == "webp":
        return _webp_strip(data, info.animated)
    return _gif(data)[1]


# ======================================================================================
# Loading packages (zip / folder) into {relative path: bytes}
# ======================================================================================
def _check_member_name(name: str) -> str:
    norm = name.replace("\\", "/")
    if not norm or norm.startswith("/") or ":" in norm:
        raise StyleError("unsafe_path")
    segments = norm.split("/")
    if any(s in ("", ".", "..") for s in segments):
        raise StyleError("unsafe_path")
    if not all(MEMBER_SEGMENT.match(s) for s in segments):
        raise StyleError("file_type_or_name_not_allowed")
    if not segments[-1].lower().endswith(ALLOWED_EXT):
        raise StyleError("file_type_or_name_not_allowed")
    return norm


def _strip_common_root(files: dict[str, bytes]) -> dict[str, bytes]:
    """Accept a zip that wraps everything in one folder (the usual way people zip a folder)."""
    if "style.json" in files or not files:
        return files
    roots = {p.split("/", 1)[0] for p in files if "/" in p}
    if len(roots) == 1 and all(p.startswith(next(iter(roots)) + "/") for p in files):
        prefix = next(iter(roots)) + "/"
        return {p[len(prefix) :]: b for p, b in files.items()}
    return files


def _finish_loading(files: dict[str, bytes]) -> dict[str, bytes]:
    seen: set[str] = set()
    for path in files:
        key = path.lower()
        if key in seen:
            raise StyleError("duplicate_file", path)
        seen.add(key)
    return _strip_common_root(files)


def read_zip(raw: bytes) -> dict[str, bytes]:
    """Safely read a style zip. Never trusts the sizes declared in the headers."""
    if len(raw) > MAX_PACKAGE_BYTES:
        raise StyleError("package_too_large")
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except zipfile.BadZipFile:
        raise StyleError("not_a_zip") from None
    members = zf.infolist()
    if len(members) > MAX_FILES:
        raise StyleError("too_many_files")
    files: dict[str, bytes] = {}
    declared = real = 0
    for m in members:
        if (m.external_attr >> 16) & 0o170000 == 0o120000:
            raise StyleError("symlink_not_allowed")
        if m.is_dir():
            parts = m.filename.replace("\\", "/").split("/")
            if m.filename.replace("\\", "/").startswith("/") or ".." in parts:
                raise StyleError("unsafe_path")
            continue
        name = _check_member_name(m.filename)
        if m.flag_bits & 0x1:
            raise StyleError("encrypted_not_allowed", name)
        if m.file_size > MAX_FILE_BYTES:
            raise StyleError("file_too_large", name)
        if m.compress_size and m.file_size > RATIO_MIN_BYTES and m.file_size / m.compress_size > MAX_ZIP_RATIO:
            raise StyleError("compression_ratio_suspicious", name)
        declared += m.file_size
        if declared > MAX_PACKAGE_BYTES:
            raise StyleError("package_too_large")
        with zf.open(m) as fh:
            chunk = fh.read(MAX_FILE_BYTES + 1)
        if len(chunk) > MAX_FILE_BYTES:
            raise StyleError("file_too_large", name)
        real += len(chunk)
        if real > MAX_PACKAGE_BYTES:
            raise StyleError("package_too_large")
        files[name] = chunk
    return _finish_loading(files)


def _is_link(path: Path) -> bool:
    if path.is_symlink():
        return True
    if os.name == "nt":
        try:
            return bool(os.lstat(path).st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT)
        except (OSError, AttributeError):
            return False
    return False


def read_folder(folder: Path) -> dict[str, bytes]:
    """Read a style folder, refusing links and oversized trees."""
    folder = Path(folder)
    if not folder.is_dir() or _is_link(folder):
        raise StyleError("folder_unreadable")
    files: dict[str, bytes] = {}
    total = 0
    try:
        for dirpath, dirnames, filenames in os.walk(folder, followlinks=False):
            here = Path(dirpath)
            for d in list(dirnames):
                if _is_link(here / d):
                    raise StyleError("symlink_not_allowed")
            for fn in filenames:
                p = here / fn
                if _is_link(p):
                    raise StyleError("symlink_not_allowed")
                rel = _check_member_name(p.relative_to(folder).as_posix())
                size = p.lstat().st_size
                if size > MAX_FILE_BYTES:
                    raise StyleError("file_too_large", rel)
                total += size
                if total > MAX_PACKAGE_BYTES:
                    raise StyleError("package_too_large")
                if len(files) >= MAX_FILES:
                    raise StyleError("too_many_files")
                with open(p, "rb") as fh:
                    data = fh.read(MAX_FILE_BYTES + 1)
                if len(data) > MAX_FILE_BYTES:
                    raise StyleError("file_too_large", rel)
                files[rel] = data
    except OSError:
        raise StyleError("folder_unreadable") from None
    return _finish_loading(files)


# ======================================================================================
# Manifest validation (hand-written mirror of docs/style.schema.json; a test keeps them aligned)
# ======================================================================================
TOP_KEYS = {"format", "id", "name", "author", "description", "license", "accent", "cover", "free_time", "characters"}
TOP_REQUIRED = {"format", "id", "name", "author", "description", "license", "characters"}
CHAR_KEYS = {"id", "name", "alt", "archetype", "frame", "portrait", "icon", "states"}
CHAR_REQUIRED = {"id", "name", "alt", "frame", "portrait", "icon"}
STATE_KEYS = {"file", "frames", "fps", "loop"}
STATE_REQUIRED = {"file"}
FREE_KEYS = {"id", "label", "file", "frames", "fps", "frame"}
FREE_REQUIRED = {"id", "label", "file", "frame"}


def _is_int(v: Any, lo: int, hi: int) -> bool:
    return isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi


def _is_text(v: Any, lo: int, hi: int) -> bool:
    return isinstance(v, str) and lo <= len(v) <= hi and not any(ord(c) < 32 or ord(c) == 127 for c in v)


class _Checker:
    def __init__(self) -> None:
        self.issues: list[Issue] = []

    def bad(self, where: str, why: str) -> None:
        self.issues.append(_issue("manifest_invalid", where, why))

    def keys(self, obj: Any, where: str, allowed: set[str], required: set[str]) -> bool:
        if not isinstance(obj, dict):
            self.bad(where or "style.json", "debe ser un objeto")
            return False
        for k in sorted(set(obj) - allowed):
            self.bad(f"{where}.{k}".lstrip("."), "campo desconocido")
        for k in sorted(required - set(obj)):
            self.bad(f"{where}.{k}".lstrip("."), "campo obligatorio")
        return True

    def text(self, obj: dict, key: str, where: str, lo: int, hi: int) -> None:
        if key in obj and not _is_text(obj[key], lo, hi):
            self.bad(f"{where}.{key}".lstrip("."), f"texto de {lo} a {hi} caracteres")

    def slug(self, obj: dict, key: str, where: str) -> None:
        if key in obj and not (isinstance(obj[key], str) and SLUG.match(obj[key])):
            self.bad(f"{where}.{key}".lstrip("."), "usa minúsculas, números y guiones")

    def ref(self, obj: dict, key: str, where: str, anim: bool = False) -> None:
        pattern = REF_ANIM_PATH if anim else REF_PATH
        if key in obj and not (isinstance(obj[key], str) and len(obj[key]) <= 120 and pattern.match(obj[key])):
            kinds = ".png, .webp o .gif" if anim else ".png o .webp"
            self.bad(f"{where}.{key}".lstrip("."), f"ruta no válida (minúsculas, {kinds})")

    def frame(self, obj: dict, where: str) -> None:
        if "frame" not in obj:
            return
        fr = obj["frame"]
        if not self.keys(fr, f"{where}.frame", {"w", "h"}, {"w", "h"}):
            return
        for k in ("w", "h"):
            if k in fr and not _is_int(fr[k], FRAME_MIN, FRAME_MAX):
                self.bad(f"{where}.frame.{k}", "debe estar entre 64 y 512")

    def sheet(self, obj: dict, where: str) -> None:
        if "frames" in obj and not _is_int(obj["frames"], 1, FRAMES_MAX):
            self.bad(f"{where}.frames", "debe estar entre 1 y 24")
        if "fps" in obj and not _is_int(obj["fps"], 1, 24):
            self.bad(f"{where}.fps", "debe estar entre 1 y 24")
        if "loop" in obj and not isinstance(obj["loop"], bool):
            self.bad(f"{where}.loop", "debe ser sí o no")


def check_manifest(m: Any) -> list[Issue]:
    c = _Checker()
    if not c.keys(m, "", TOP_KEYS, TOP_REQUIRED):
        return c.issues
    if "format" in m and not _is_int(m["format"], 1, 10**6):
        c.bad("format", "debe ser un número entero")
    c.slug(m, "id", "")
    c.text(m, "name", "", 1, 60)
    c.text(m, "author", "", 1, 80)
    c.text(m, "description", "", 0, 300)
    c.text(m, "license", "", 1, 60)
    if "accent" in m and not (isinstance(m["accent"], str) and ACCENT.match(m["accent"])):
        c.bad("accent", "debe ser un color #rrggbb")
    c.ref(m, "cover", "")
    free = m.get("free_time", [])
    if not isinstance(free, list) or len(free) > MAX_FREE_TIME:
        c.bad("free_time", f"debe ser una lista de hasta {MAX_FREE_TIME}")
    else:
        for i, item in enumerate(free):
            w = f"free_time[{i}]"
            if c.keys(item, w, FREE_KEYS, FREE_REQUIRED):
                c.slug(item, "id", w)
                c.text(item, "label", w, 1, 40)
                c.ref(item, "file", w, anim=True)
                c.sheet(item, w)
                c.frame(item, w)
    chars = m.get("characters", [])
    if not isinstance(chars, list) or not 1 <= len(chars) <= MAX_CHARACTERS:
        c.bad("characters", f"debe ser una lista de 1 a {MAX_CHARACTERS}")
        return c.issues
    for i, ch in enumerate(chars):
        w = f"characters[{i}]"
        if not c.keys(ch, w, CHAR_KEYS, CHAR_REQUIRED):
            continue
        c.slug(ch, "id", w)
        c.text(ch, "name", w, 1, 40)
        c.text(ch, "alt", w, 1, 200)
        if "archetype" in ch:
            c.slug(ch, "archetype", w)
        c.frame(ch, w)
        c.ref(ch, "portrait", w)
        c.ref(ch, "icon", w)
        states = ch.get("states", {})
        if c.keys(states, f"{w}.states", set(STATES), set()):
            for name, st in states.items():
                sw = f"{w}.states.{name}"
                if c.keys(st, sw, STATE_KEYS, STATE_REQUIRED):
                    c.ref(st, "file", sw, anim=True)
                    c.sheet(st, sw)
    return c.issues


# ======================================================================================
# Package validation
# ======================================================================================
@dataclass
class Report:
    ok: bool
    errors: list[Issue] = field(default_factory=list)
    warnings: list[Issue] = field(default_factory=list)
    manifest: dict[str, Any] | None = None
    files: dict[str, bytes] = field(default_factory=dict)  # sanitised, ready to install
    sha256: str | None = None

    def to_dict(self) -> dict[str, Any]:
        m = self.manifest or {}
        return {
            "ok": self.ok,
            "errors": [e.to_dict() for e in self.errors],
            "warnings": [w.to_dict() for w in self.warnings],
            "style": {k: m.get(k) for k in ("id", "name", "author", "description", "license")} if m else None,
            "sha256": self.sha256,
        }


def package_hash(files: dict[str, bytes]) -> str:
    h = hashlib.sha256()
    for path in sorted(files):
        h.update(path.encode("utf-8") + b"\0" + hashlib.sha256(files[path]).digest())
    return h.hexdigest()


def _image_refs(m: dict[str, Any]) -> list[tuple[str, str, int, int, int | None]]:
    """(path, kind, frame_w, frame_h, frames) for every image the manifest cites.

    kind is "portrait", "icon", "sheet" or "cover"; frames is None for the cover.
    """
    refs: list[tuple[str, str, int, int, int | None]] = []
    if "cover" in m:
        refs.append((m["cover"], "cover", 0, 0, None))
    for item in m.get("free_time", []):
        refs.append((item["file"], "sheet", item["frame"]["w"], item["frame"]["h"], item.get("frames")))
    for ch in m["characters"]:
        fw, fh = ch["frame"]["w"], ch["frame"]["h"]
        refs.append((ch["portrait"], "portrait", fw, fh, 1))
        refs.append((ch["icon"], "icon", fw, fh, 1))
        for st in ch.get("states", {}).values():
            refs.append((st["file"], "sheet", fw, fh, st.get("frames")))
    return refs


def validate_package(files: dict[str, bytes]) -> Report:
    """Validate and sanitise a loaded package. Never raises for a bad package: see Report.errors."""
    rep = Report(ok=False)
    raw = files.get("style.json")
    if raw is None:
        rep.errors.append(_issue("manifest_missing"))
        return rep
    if len(raw) > MAX_MANIFEST_BYTES:
        rep.errors.append(_issue("manifest_too_large"))
        return rep
    try:
        manifest = json.loads(raw.decode("utf-8-sig"))
    except (UnicodeDecodeError, ValueError):
        rep.errors.append(_issue("manifest_invalid_json"))
        return rep
    if isinstance(manifest, dict) and _is_int(manifest.get("format"), FORMAT_VERSION + 1, 10**6):
        rep.errors.append(_issue("format_unsupported"))
        return rep
    issues = check_manifest(manifest)
    if issues:
        rep.errors.extend(issues)
        return rep
    rep.manifest = manifest

    if manifest["format"] != FORMAT_VERSION:
        rep.errors.append(_issue("manifest_invalid", "format", "solo se acepta el formato 1"))
    if manifest["id"] in RESERVED_IDS:
        rep.errors.append(_issue("style_id_reserved", "id"))
    ids = [c["id"] for c in manifest["characters"]]
    for dup in sorted({i for i in ids if ids.count(i) > 1}):
        rep.errors.append(_issue("duplicate_character", dup))
    if manifest["license"].strip().lower() == "custom" and "LICENCIA.txt" not in files:
        rep.errors.append(_issue("license_file_missing", "LICENCIA.txt"))
    for path in sorted(files):
        if path.lower().endswith(".json") and path != "style.json":
            rep.errors.append(_issue("non_manifest_json", path))

    cited: set[str] = set()
    clean: dict[str, bytes] = {}
    for path, kind, fw, fh, frames in _image_refs(manifest):
        if path in cited:
            continue
        cited.add(path)
        data = files.get(path)
        if data is None:
            rep.errors.append(_issue("file_missing", path))
            continue
        try:
            info = sniff_image(data, allow_animated=kind == "sheet")
            if kind == "cover":
                if info.width > COVER_MAX or info.height > COVER_MAX:
                    raise StyleError("cover_too_large")
            elif info.animated:
                _check_animation(info, fw, fh, frames)
            else:
                if frames is None:
                    raise StyleError("frames_required")
                _check_bounds(info, MAX_SHEET_W, MAX_SHEET_H)
                _check_strip(info, fw, fh, frames)
            clean[path] = _sanitize(data, info)
        except StyleError as exc:
            rep.errors.append(_issue(exc.code, path))
    for path in sorted(set(files) - cited - EXTRA_OK):
        rep.warnings.append(_issue("unreferenced_file", path))
    if rep.errors:
        return rep

    for name in sorted(EXTRA_OK & set(files)):
        clean[name] = files[name]
    if len(clean) > MAX_FILES or sum(len(b) for b in clean.values()) > MAX_PACKAGE_BYTES:
        rep.errors.append(_issue("package_too_large"))
        return rep
    rep.files = clean
    rep.sha256 = package_hash(clean)
    rep.ok = True
    return rep


# ======================================================================================
# Store: <data_dir>/styles/<id>/
# ======================================================================================
INSTALL_META = ".install.json"


def _valid_id(style_id: str) -> bool:
    return isinstance(style_id, str) and bool(SLUG.match(style_id))


def _style_dir(settings: Settings, style_id: str) -> Path:
    if not _valid_id(style_id):
        raise StyleError("not_found")
    return settings.styles_dir / style_id


def install_style(
    settings: Settings,
    files: dict[str, bytes],
    *,
    confirmed: bool,
    accepted_rights: bool,
    source: str = "folder",
) -> dict[str, Any]:
    """Validate again, then install atomically. Never overwrites an existing style."""
    if not confirmed:
        raise StyleError("confirmation_required")
    if not accepted_rights:
        raise StyleError("rights_not_accepted")
    rep = validate_package(files)
    if not rep.ok or rep.manifest is None:
        raise InvalidStyle(rep.errors)
    style_id = rep.manifest["id"]
    root = settings.styles_dir
    final = root / style_id
    if final.exists():
        raise StyleError("name_taken")
    tmp = root / f".tmp-{secrets.token_hex(6)}"
    try:
        tmp.mkdir(parents=True)
        base = tmp.resolve()
        for rel, data in rep.files.items():
            target = (tmp / rel).resolve()
            if base not in target.parents:
                raise StyleError("unsafe_path")
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        meta = {
            "format": FORMAT_VERSION,
            "id": style_id,
            "sha256": rep.sha256,
            "installed": int(time.time()),
            "source": source,
        }
        (tmp / INSTALL_META).write_text(json.dumps(meta), encoding="utf-8")
        os.rename(tmp, final)
    except StyleError:
        shutil.rmtree(tmp, ignore_errors=True)
        raise
    except OSError:
        shutil.rmtree(tmp, ignore_errors=True)
        if final.exists():
            raise StyleError("name_taken") from None
        raise StyleError("write_failed") from None
    return {"id": style_id, "sha256": rep.sha256, "warnings": [w.to_dict() for w in rep.warnings]}


def _read_installed(directory: Path) -> tuple[dict[str, Any], dict[str, Any]] | None:
    try:
        manifest = json.loads((directory / "style.json").read_text(encoding="utf-8"))
        meta = json.loads((directory / INSTALL_META).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(manifest, dict) or not isinstance(meta, dict) or check_manifest(manifest):
        return None
    return manifest, meta


def _summary(manifest: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": manifest["id"],
        "name": manifest["name"],
        "author": manifest["author"],
        "description": manifest["description"],
        "license": manifest["license"],
        "accent": manifest.get("accent"),
        "characters": [{"id": c["id"], "name": c["name"], "alt": c["alt"]} for c in manifest["characters"]],
        "sha256": meta.get("sha256"),
        "installed": meta.get("installed"),
        "source": meta.get("source"),
    }


def list_styles(settings: Settings) -> list[dict[str, Any]]:
    """Installed styles, sorted by name. A damaged folder is skipped, never an error."""
    root = settings.styles_dir
    out: list[dict[str, Any]] = []
    if not root.is_dir():
        return out
    for entry in sorted(root.iterdir()):
        if entry.name.startswith(".") or not _valid_id(entry.name) or not entry.is_dir() or _is_link(entry):
            continue
        got = _read_installed(entry)
        if got is None or got[0].get("id") != entry.name:
            log.warning("skipping damaged style folder")
            continue
        out.append(_summary(*got))
    return sorted(out, key=lambda s: s["name"].lower())


def get_style(settings: Settings, style_id: str) -> dict[str, Any]:
    directory = _style_dir(settings, style_id)
    got = _read_installed(directory) if directory.is_dir() and not _is_link(directory) else None
    if got is None or got[0].get("id") != style_id:
        raise StyleError("not_found")
    return {**_summary(*got), "manifest": got[0]}


def verify_installed(settings: Settings, style_id: str) -> bool:
    """True when the files on disk still match the hash recorded at install time."""
    directory = _style_dir(settings, style_id)
    got = _read_installed(directory) if directory.is_dir() else None
    if got is None:
        raise StyleError("not_found")
    files: dict[str, bytes] = {}
    try:
        for p in directory.rglob("*"):
            if _is_link(p):
                return False
            if p.is_file() and p.name != INSTALL_META:
                files[p.relative_to(directory).as_posix()] = p.read_bytes()
    except OSError:
        return False
    return package_hash(files) == got[1].get("sha256")


def asset_path(settings: Settings, style_id: str, rel: str) -> Path:
    """Path of an image the manifest cites. Anything else (even inside the folder) is not served."""
    info = get_style(settings, style_id)
    allowed = {p for p, *_ in _image_refs(info["manifest"])}
    if rel not in allowed:
        raise StyleError("not_found")
    path = _style_dir(settings, style_id) / rel
    if not path.is_file() or _is_link(path):
        raise StyleError("not_found")
    return path


def remove_style(settings: Settings, style_id: str, *, confirmed: bool) -> None:
    if not confirmed:
        raise StyleError("confirmation_required")
    directory = _style_dir(settings, style_id)
    if not directory.is_dir() or _is_link(directory):
        raise StyleError("not_found")
    shutil.rmtree(directory)
