"""Image inspection and sanitising for style packages (agent_dex.styles)."""

from __future__ import annotations

import struct
import sysconfig
from pathlib import Path

import pytest

from agent_dex import styles
from agent_dex.styles import StyleError, sniff_image

from .styles_helpers import chunk, make_apng, make_gif, make_png, make_webp, make_webp_anim, riff, vp8l, vp8x

ICON = Path(__file__).resolve().parents[2] / ".claude-plugin" / "icon.png"
CPYTHON_WEBP = Path(sysconfig.get_paths()["stdlib"]) / "test" / "imghdrdata" / "python.webp"


def code_of(data: bytes) -> str:
    with pytest.raises(StyleError) as exc:
        sniff_image(data)
    return exc.value.code


def test_valid_images_report_type_and_size():
    assert sniff_image(make_png(256, 64)) == styles.ImageInfo("png", 256, 64)
    assert sniff_image(make_webp(384, 64)) == styles.ImageInfo("webp", 384, 64)
    assert sniff_image(make_webp(128, 128, lossy=True)) == styles.ImageInfo("webp", 128, 128)


@pytest.mark.parametrize(
    ("data", "code"),
    [
        (make_png(64, 64, apng=True), "animated_not_allowed"),
        (riff([vp8x(64, 64, flags=0x02), vp8l(64, 64)]), "animated_not_allowed"),
        (riff([vp8x(64, 64), (b"ANIM", b"\x00" * 6), vp8l(64, 64)]), "animated_not_allowed"),
        (b'<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>', "svg_not_allowed"),
        (b'<?xml version="1.0"?><svg/>', "svg_not_allowed"),
        (b"GIF89a" + b"\x00" * 20, "gif_not_allowed"),
        (b"esto no es una imagen", "image_unknown_type"),
        (b"", "image_unknown_type"),
    ],
)
def test_forbidden_or_unknown_types_are_rejected_by_content_not_extension(data, code):
    assert code_of(data) == code


def test_damaged_png_is_rejected():
    assert code_of(make_png(64, 64, bad_crc=True)) == "png_bad_crc"
    assert code_of(make_png(64, 64)[:-20]) == "png_truncated"
    assert code_of(styles.PNG_SIG + b"\x00" * 40) in {"png_truncated", "png_bad_crc"}


def test_pixel_bomb_is_rejected_from_the_header_before_any_decoding():
    assert code_of(make_png(1, 1, declared=(60000, 60000))) == "image_too_large_pixels"
    assert code_of(make_png(1, 1, declared=(0, 10))) == "image_empty"


def test_oversized_file_is_rejected_first():
    assert code_of(styles.PNG_SIG + b"\x00" * (3 * 1024 * 1024)) == "file_too_large"


@pytest.mark.parametrize(
    "data",
    [
        riff([vp8x(100, 64), vp8l(64, 64)]),  # canvas disagrees with the image chunk
        riff([(b"ALPH", b"\x00" * 4), vp8l(64, 64)]),  # alpha only makes sense next to lossy VP8
        riff([(b"VP8 ", b"\x00" * 12)]),  # no start code
        riff([(b"EXIF", b"x")]),  # no image at all
    ],
)
def test_inconsistent_webp_is_rejected(data):
    assert code_of(data) == "webp_bad_header"


def test_truncated_webp_is_rejected():
    good = make_webp(64, 64)
    assert code_of(good[:-6]) == "webp_truncated"
    assert code_of(good[:24]) == "webp_truncated"


def test_png_with_pixels_that_do_not_match_its_header_is_rejected():
    bomb = make_png(64, 64, raw_override=b"\x00" * 2_000_000)  # decompresses to far more than 64x64
    assert sniff_image(bomb).width == 64  # headers alone look fine ...
    with pytest.raises(StyleError) as exc:
        styles._png_verify_and_strip(bomb)  # ... the bounded decompression catches it
    assert exc.value.code == "png_bad_data"
    short = make_png(64, 64, raw_override=b"\x00" * 100)
    with pytest.raises(StyleError) as exc2:
        styles._png_verify_and_strip(short)
    assert exc2.value.code == "png_bad_data"


def test_png_metadata_chunks_are_removed_and_the_image_still_reads():
    meta = chunk(b"tEXt", b"Author\x00Alguien") + chunk(b"eXIf", b"EXIF-DATA") + chunk(b"zTXt", b"Comment\x00\x00xx")
    original = make_png(128, 64, extra_chunks=meta)
    assert b"Alguien" in original
    clean = styles._png_verify_and_strip(original)
    assert b"Alguien" not in clean and b"eXIf" not in clean and b"tEXt" not in clean
    assert sniff_image(clean) == styles.ImageInfo("png", 128, 64)


def test_webp_metadata_chunks_and_flags_are_removed():
    original = riff([vp8x(64, 64, flags=0x10 | 0x08 | 0x04 | 0x20), vp8l(64, 64), (b"EXIF", b"SECRET-EXIF!"), (b"XMP ", b"<x/>")])
    assert b"SECRET-EXIF" in original
    clean = styles._webp_strip(original)
    assert b"EXIF" not in clean and b"XMP " not in clean
    chunks = dict(styles._webp_chunks(clean))
    assert chunks[b"VP8X"][0] == 0x10  # alpha flag kept, metadata flags cleared
    assert sniff_image(clean) == styles.ImageInfo("webp", 64, 64)


def test_webp_without_extended_header_survives_stripping():
    clean = styles._webp_strip(make_webp(64, 64, lossy=True))
    assert sniff_image(clean) == styles.ImageInfo("webp", 64, 64)


@pytest.mark.skipif(not ICON.is_file(), reason="plugin icon not available")
def test_real_png_file_is_read_and_verified():
    data = ICON.read_bytes()
    assert sniff_image(data) == styles.ImageInfo("png", 1024, 1024)
    assert sniff_image(styles._png_verify_and_strip(data)).height == 1024


@pytest.mark.skipif(not CPYTHON_WEBP.is_file(), reason="reference WebP from the Python test suite not available")
def test_real_lossy_webp_with_alpha_is_read_and_stripped():
    data = CPYTHON_WEBP.read_bytes()
    assert sniff_image(data) == styles.ImageInfo("webp", 16, 16)
    assert sniff_image(styles._webp_strip(data)).width == 16


# ---- animations ------------------------------------------------------------------------
def anim(data: bytes) -> styles.ImageInfo:
    return sniff_image(data, allow_animated=True)


def anim_code(data: bytes) -> str:
    with pytest.raises(StyleError) as exc:
        sniff_image(data, allow_animated=True)
    return exc.value.code


def test_animations_are_rejected_unless_explicitly_allowed():
    assert code_of(make_gif(64, 64, 2)) == "gif_not_allowed"
    assert code_of(make_apng(64, 64, 2)) == "animated_not_allowed"
    assert code_of(make_webp_anim(64, 64, 2)) == "animated_not_allowed"


def test_animations_report_frames_size_and_duration():
    assert anim(make_gif(64, 64, 4, delay_cs=5)) == styles.ImageInfo("gif", 64, 64, 4, 200, True)
    assert anim(make_apng(128, 64, 3, delay_cs=20)) == styles.ImageInfo("png", 128, 64, 3, 600, True)
    assert anim(make_webp_anim(64, 128, 5, duration_ms=40)) == styles.ImageInfo("webp", 64, 128, 5, 200, True)


def test_gif_delay_of_zero_or_one_counts_as_100_ms_like_browsers_do():
    assert anim(make_gif(64, 64, 2, delay_cs=0)).duration_ms == 200
    assert anim(make_gif(64, 64, 2, delay_cs=1)).duration_ms == 200


def test_animations_are_still_checked_for_structure():
    assert anim_code(make_gif(64, 64, 61)) == "frames_out_of_range"
    assert anim_code(make_apng(64, 64, 61)) == "frames_out_of_range"
    assert anim_code(make_webp_anim(64, 64, 61)) == "frames_out_of_range"
    assert anim_code(make_gif(64, 64, 2)[:-1]) == "gif_truncated"  # missing trailer
    assert anim_code(make_gif(64, 64, 2)[:40]) == "gif_truncated"
    assert anim_code(make_gif(64, 64, 2, frame_rect=(60, 0, 20, 20))) == "gif_bad_header"  # frame leaves the canvas
    assert anim_code(b"GIF89a" + struct.pack("<HHBBB", 64, 64, 0, 0, 0) + b"\x99" + b"\x00" * 8) == "gif_bad_header"
    assert anim_code(make_gif(64, 64, 0)) == "frames_out_of_range"
    broken_count = make_apng(64, 64, 3).replace(b"acTL", b"acTL", 1)
    assert anim(broken_count).frames == 3
    two_declared = riff([vp8x(64, 64, 0x02), (b"ANIM", b"\x00" * 6)])
    assert anim_code(two_declared) == "frames_out_of_range"  # animated flag but no frames
    assert anim_code(riff([vp8x(64, 64, 0x02), vp8l(64, 64)])) == "webp_bad_header"  # flag without ANIM


def test_apng_declaring_more_frames_than_it_has_is_rejected():
    assert anim_code(make_apng(64, 64, 3, declared=4)) == "png_bad_header"


def test_gif_metadata_and_unknown_extensions_are_dropped():
    gif = make_gif(64, 64, 2, comment=b"top-secret-note")
    clean = styles._gif(gif)[1]
    assert b"top-secret-note" not in clean and b"NETSCAPE2.0" in clean
    assert anim(clean).frames == 2
    no_loop = styles._gif(make_gif(64, 64, 2, loop=False))[1]
    assert b"NETSCAPE" not in no_loop and anim(no_loop).frames == 2


def test_apng_keeps_its_frames_and_drops_metadata():
    meta = chunk(b"tEXt", b"Author\x00Alguien")
    original = make_apng(64, 64, 3, extra_chunks=meta)
    clean = styles._png_verify_and_strip(original, animated=True)
    assert b"Alguien" not in clean
    assert anim(clean) == styles.ImageInfo("png", 64, 64, 3, 300, True)


def test_animated_webp_keeps_its_frames_and_drops_metadata():
    original = make_webp_anim(64, 64, 3, extra=[(b"EXIF", b"SECRET-EXIF!")])
    clean = styles._webp_strip(original, animated=True)
    assert b"SECRET-EXIF" not in clean
    assert anim(clean).frames == 3
