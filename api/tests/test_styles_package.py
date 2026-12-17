"""Manifest, cross-checks, zip/folder loading and schema parity (agent_dex.styles)."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from agent_dex import styles
from agent_dex.styles import StyleError, read_folder, read_zip, validate_package

from .styles_helpers import (
    chunk,
    make_apng,
    make_gif,
    make_png,
    make_webp,
    make_webp_anim,
    make_zip,
    manifest,
    style_files,
    with_manifest,
)

SCHEMA = Path(__file__).resolve().parents[2] / "docs" / "style.schema.json"


def codes(report) -> list[str]:
    return [e.code for e in report.errors]


def broken(**changes):
    """Package whose manifest has `changes` applied at the top level."""
    m = manifest()
    m.update(changes)
    return validate_package(with_manifest(style_files(), m))


def mutate_char(fn):
    m = manifest()
    fn(m["characters"][0])
    return validate_package(with_manifest(style_files(), m))


# ---- a good package ------------------------------------------------------------------
def test_valid_package_passes_and_is_hashed_deterministically():
    a = validate_package(style_files())
    b = validate_package(style_files())
    assert a.ok and not a.errors and not a.warnings
    assert a.sha256 == b.sha256 and len(a.sha256) == 64
    assert a.manifest["id"] == "mi-estilo"
    assert "characters/zorro/portrait.png" in a.files
    assert a.to_dict()["style"]["name"] == "Mi estilo"


def test_webp_sheets_and_free_time_and_cover_are_accepted():
    m = manifest(
        cover="cover.png",
        accent="#3a7bd5",
        free_time=[{"id": "lee", "label": "Lee", "file": "free/lee.webp", "frames": 6, "fps": 6, "frame": {"w": 64, "h": 64}}],
    )
    files = with_manifest(style_files(), m)
    files["cover.png"] = make_png(512, 256)
    files["free/lee.webp"] = make_webp(384, 64)
    rep = validate_package(files)
    assert rep.ok, rep.errors


def test_png_metadata_is_stripped_in_the_installable_files():
    meta = chunk(b"tEXt", b"Author\x00Alguien")
    files = style_files()
    files["characters/zorro/portrait.png"] = make_png(64, 64, extra_chunks=meta)
    rep = validate_package(files)
    assert rep.ok
    assert b"Alguien" not in rep.files["characters/zorro/portrait.png"]


# ---- manifest ------------------------------------------------------------------------
def test_missing_or_unreadable_manifest():
    assert codes(validate_package({})) == ["manifest_missing"]
    assert codes(validate_package({"style.json": b"{not json"})) == ["manifest_invalid_json"]
    assert codes(validate_package({"style.json": b"\xff\xfe\x00"})) == ["manifest_invalid_json"]
    assert codes(validate_package({"style.json": b"[]"})) == ["manifest_invalid"]
    assert codes(validate_package({"style.json": b" " * (styles.MAX_MANIFEST_BYTES + 1)})) == ["manifest_too_large"]


def test_newer_format_is_refused_with_a_clear_message():
    rep = broken(format=2)
    assert codes(rep) == ["format_unsupported"]
    assert "más reciente" in rep.errors[0].message


@pytest.mark.parametrize(
    ("changes", "where"),
    [
        ({"format": 0}, "format"),
        ({"format": True}, "format"),
        ({"id": "Mi Estilo"}, "id"),
        ({"id": ""}, "id"),
        ({"name": ""}, "name"),
        ({"name": "x" * 61}, "name"),
        ({"author": 5}, "author"),
        ({"description": "linea\nrota"}, "description"),
        ({"license": ""}, "license"),
        ({"accent": "azul"}, "accent"),
        ({"cover": "../cover.png"}, "cover"),
        ({"cover": "Cover.PNG"}, "cover"),
        ({"cover": "cover.svg"}, "cover"),
        ({"characters": []}, "characters"),
        ({"characters": "no"}, "characters"),
        ({"colour": "rojo"}, "colour"),
        ({"free_time": "no"}, "free_time"),
    ],
)
def test_invalid_top_level_fields_name_the_field(changes, where):
    rep = broken(**changes)
    assert not rep.ok
    assert "manifest_invalid" in codes(rep)
    assert any(e.path == where for e in rep.errors), [e.path for e in rep.errors]


@pytest.mark.parametrize(
    ("edit", "where"),
    [
        (lambda c: c.pop("alt"), "characters[0].alt"),
        (lambda c: c.pop("frame"), "characters[0].frame"),
        (lambda c: c.__setitem__("frame", {"w": 32, "h": 64}), "characters[0].frame.w"),
        (lambda c: c.__setitem__("frame", {"w": 64, "h": 600}), "characters[0].frame.h"),
        (lambda c: c.__setitem__("frame", {"w": True, "h": 64}), "characters[0].frame.w"),
        (lambda c: c.__setitem__("alt", ""), "characters[0].alt"),
        (lambda c: c.__setitem__("portrait", "a/../b.png"), "characters[0].portrait"),
        (lambda c: c.__setitem__("extra", 1), "characters[0].extra"),
        (lambda c: c["states"].__setitem__("dancing", {"file": "d.png", "frames": 2}), "characters[0].states.dancing"),
        (lambda c: c["states"]["working"].__setitem__("frames", 25), "characters[0].states.working.frames"),
        (lambda c: c["states"]["working"].__setitem__("frames", 0), "characters[0].states.working.frames"),
        (lambda c: c["states"]["working"].__setitem__("frames", True), "characters[0].states.working.frames"),
        (lambda c: c["states"]["working"].__setitem__("fps", 60), "characters[0].states.working.fps"),
        (lambda c: c["states"]["working"].__setitem__("loop", "si"), "characters[0].states.working.loop"),
    ],
)
def test_invalid_character_fields_name_the_field(edit, where):
    rep = mutate_char(edit)
    assert not rep.ok
    assert any(e.path == where for e in rep.errors), [e.path for e in rep.errors]


def test_free_time_needs_its_own_frame_size():
    entry = {"id": "lee", "label": "Lee", "file": "lee.png", "frames": 2}
    rep = broken(free_time=[entry])
    assert any(e.path == "free_time[0].frame" for e in rep.errors)


# ---- cross checks --------------------------------------------------------------------
def test_missing_referenced_file_is_reported_with_its_path():
    files = style_files()
    del files["characters/zorro/icon.png"]
    rep = validate_package(files)
    assert [(e.code, e.path) for e in rep.errors] == [("file_missing", "characters/zorro/icon.png")]


def test_sheet_must_be_an_exact_strip():
    files = style_files()
    files["characters/zorro/working.png"] = make_png(256, 60)
    assert codes(validate_package(files)) == ["sheet_not_exact_strip"]
    files["characters/zorro/working.png"] = make_png(320, 64)  # 5 frames drawn, 4 declared
    assert codes(validate_package(files)) == ["sheet_not_exact_strip"]
    files = style_files()
    files["characters/zorro/portrait.png"] = make_png(128, 64)  # portrait is a single frame
    assert codes(validate_package(files)) == ["sheet_not_exact_strip"]


def test_svg_fake_and_animated_fixed_images_are_rejected_with_the_offending_path():
    files = style_files()
    files["characters/zorro/portrait.png"] = make_apng(64, 64, 2)  # portraits never animate
    files["characters/zorro/icon.png"] = b'<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'
    files["characters/zorro/working.png"] = b"not an image"
    rep = validate_package(files)
    got = {e.path: e.code for e in rep.errors}
    assert got == {
        "characters/zorro/portrait.png": "animated_not_allowed",
        "characters/zorro/icon.png": "svg_not_allowed",
        "characters/zorro/working.png": "image_unknown_type",
    }


# ---- animations (GIF, APNG, animated WebP) as state sheets -----------------------------
def anim_package(file: str, data: bytes, **state):
    """The valid package with the `working` state pointing at `file` (an animation)."""
    m = manifest()
    m["characters"][0]["states"] = {"working": {"file": file, **state}}
    files = with_manifest(style_files(), m)
    files.pop("characters/zorro/working.png")
    files[file] = data
    return files


@pytest.mark.parametrize(
    ("file", "data"),
    [
        ("characters/zorro/working.gif", make_gif(64, 64, 4)),
        ("characters/zorro/working.png", make_apng(64, 64, 4)),
        ("characters/zorro/working.webp", make_webp_anim(64, 64, 4)),
    ],
)
def test_animations_are_accepted_as_states_without_declaring_frames(file, data):
    rep = validate_package(anim_package(file, data))
    assert rep.ok, rep.errors
    assert file in rep.files


def test_declared_frame_count_must_match_the_animation():
    gif = make_gif(64, 64, 4)
    assert validate_package(anim_package("characters/zorro/working.gif", gif, frames=4)).ok
    rep = validate_package(anim_package("characters/zorro/working.gif", gif, frames=5))
    assert codes(rep) == ["animated_frames_mismatch"]


def test_animation_must_match_the_character_frame_size():
    rep = validate_package(anim_package("characters/zorro/working.gif", make_gif(128, 128, 3)))
    assert codes(rep) == ["animation_size_mismatch"]


def test_animation_limits_duration_weight_and_frames():
    long = make_gif(64, 64, 2, delay_cs=600)  # 2 x 6 s
    assert codes(validate_package(anim_package("characters/zorro/working.gif", long))) == ["animation_too_long"]
    m = manifest()
    m["characters"][0]["frame"] = {"w": 512, "h": 512}
    m["characters"][0]["states"] = {"working": {"file": "w.gif"}}
    files = with_manifest(style_files(), m)
    files["characters/zorro/portrait.png"] = files["characters/zorro/icon.png"] = make_png(512, 512)
    files.pop("characters/zorro/working.png")
    files["w.gif"] = make_gif(512, 512, 31)  # 512 x 512 x 31 > 8 million pixels
    assert codes(validate_package(files)) == ["animation_too_heavy"]
    many = make_gif(64, 64, 61)
    assert codes(validate_package(anim_package("characters/zorro/working.gif", many))) == ["frames_out_of_range"]


def test_a_fixed_sheet_still_needs_its_frame_count():
    files = anim_package("characters/zorro/working.png", make_png(256, 64))
    assert codes(validate_package(files)) == ["frames_required"]


def test_gif_is_not_allowed_for_portrait_icon_or_cover():
    m = manifest()
    m["characters"][0]["portrait"] = "characters/zorro/portrait.gif"
    rep = validate_package(with_manifest(style_files(), m))
    assert [e.path for e in rep.errors] == ["characters[0].portrait"]  # the manifest rejects a .gif path
    files = style_files()
    files["characters/zorro/portrait.png"] = make_gif(64, 64, 1)  # a GIF hiding behind a .png name
    assert codes(validate_package(files)) == ["gif_not_allowed"]


def test_free_time_accepts_an_animation_with_its_own_frame_size():
    m = manifest(free_time=[{"id": "lee", "label": "Lee", "file": "free/lee.gif", "frame": {"w": 64, "h": 64}}])
    files = with_manifest(style_files(), m)
    files["free/lee.gif"] = make_gif(64, 64, 5)
    assert validate_package(files).ok


def test_gif_metadata_is_removed_but_the_loop_is_kept():
    gif = make_gif(64, 64, 3, comment=b"secret-comment")
    assert b"secret-comment" in gif
    rep = validate_package(anim_package("characters/zorro/working.gif", gif))
    clean = rep.files["characters/zorro/working.gif"]
    assert b"secret-comment" not in clean and b"NETSCAPE2.0" in clean
    assert styles.sniff_image(clean, allow_animated=True).frames == 3


def test_zip_accepts_gif_members():
    files = anim_package("characters/zorro/working.gif", make_gif(64, 64, 3))
    assert read_zip(make_zip(files)).keys() == files.keys()


def test_decompression_bomb_inside_a_png_is_rejected():
    files = style_files()
    files["characters/zorro/portrait.png"] = make_png(64, 64, raw_override=b"\x00" * 3_000_000)
    rep = validate_package(files)
    assert codes(rep) == ["png_bad_data"]


def test_cover_size_limit():
    files = with_manifest(style_files(), manifest(cover="cover.png"))
    files["cover.png"] = make_png(1100, 100)
    assert codes(validate_package(files)) == ["cover_too_large"]


def test_reserved_and_duplicate_ids_and_license_file():
    assert "style_id_reserved" in codes(broken(id="clasico"))
    m = manifest()
    m["characters"].append(copy.deepcopy(m["characters"][0]))
    assert "duplicate_character" in codes(validate_package(with_manifest(style_files(), m)))
    custom = with_manifest(style_files(), manifest(license="custom"))
    assert validate_package(custom).ok
    del custom["LICENCIA.txt"]
    assert codes(validate_package(custom)) == ["license_file_missing"]


def test_extra_json_is_rejected_and_unused_files_only_warn():
    files = style_files()
    files["otro.json"] = b"{}"
    assert codes(validate_package(files)) == ["non_manifest_json"]
    files = style_files()
    files["notas.txt"] = b"hola"
    files["characters/zorro/sobra.png"] = make_png(64, 64)
    rep = validate_package(files)
    assert rep.ok
    assert sorted(w.path for w in rep.warnings) == ["characters/zorro/sobra.png", "notas.txt"]
    assert "notas.txt" not in rep.files  # ignored files are never installed


def test_messages_never_contain_absolute_paths():
    rep = validate_package({"style.json": b"{}"})
    for issue in rep.errors:
        assert ":\\" not in issue.message and "/Users/" not in issue.message


# ---- zip -----------------------------------------------------------------------------
def test_zip_roundtrip_and_single_root_folder_is_ignored():
    files = style_files()
    assert read_zip(make_zip(files)).keys() == files.keys()
    wrapped = {f"mi-estilo/{p}": b for p, b in files.items()}
    got = read_zip(make_zip(wrapped))
    assert "style.json" in got and validate_package(got).ok


@pytest.mark.parametrize(
    ("members", "code"),
    [
        ({"../evil.png": b"x"}, "unsafe_path"),
        ({"a/../../evil.png": b"x"}, "unsafe_path"),
        ({"/etc/evil.png": b"x"}, "unsafe_path"),
        ({"C:/evil.png": b"x"}, "unsafe_path"),
        ({"a\\..\\evil.png": b"x"}, "unsafe_path"),
        ({"style.json": b"{}", "run.py": b"print(1)"}, "file_type_or_name_not_allowed"),
        ({"a.svg": b"<svg/>"}, "file_type_or_name_not_allowed"),
        ({"a.exe": b"MZ"}, "file_type_or_name_not_allowed"),
        ({"Mi Retrato.png": b"x"}, "file_type_or_name_not_allowed"),
        ({".hidden.png": b"x"}, "file_type_or_name_not_allowed"),
        ({"A.png": b"x", "a.png": b"y"}, "duplicate_file"),
        ({f"f{i}.txt": b"x" for i in range(201)}, "too_many_files"),
        ({"a.txt": b"\x00" * 1_900_000}, "compression_ratio_suspicious"),
        ({"a.txt": b"x" * (2 * 1024 * 1024 + 1)}, "file_too_large"),
    ],
)
def test_unsafe_zip_members_are_rejected(members, code):
    with pytest.raises(StyleError) as exc:
        read_zip(make_zip(members))
    assert exc.value.code == code


def test_zip_symlink_encrypted_garbage_and_size():
    with pytest.raises(StyleError) as exc:
        read_zip(make_zip({"style.json": b"{}"}, symlink="link.png"))
    assert exc.value.code == "symlink_not_allowed"
    with pytest.raises(StyleError) as exc:
        read_zip(make_zip({"style.json": b"{}"}, encrypted=True))
    assert exc.value.code == "encrypted_not_allowed"
    with pytest.raises(StyleError) as exc:
        read_zip(b"hola")
    assert exc.value.code == "not_a_zip"
    with pytest.raises(StyleError) as exc:
        read_zip(b"PK" + b"\x00" * (13 * 1024 * 1024))
    assert exc.value.code == "package_too_large"


def test_zip_total_size_is_checked_on_real_content():
    members = {f"f{i}.png": make_png(1, 1, raw_override=None) + bytes(range(256)) * 4000 for i in range(14)}
    raw = make_zip(members)
    with pytest.raises(StyleError) as exc:
        read_zip(raw)
    assert exc.value.code in {"package_too_large", "compression_ratio_suspicious"}


# ---- folder --------------------------------------------------------------------------
def write_tree(root: Path, files: dict[str, bytes]) -> Path:
    for rel, data in files.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
    return root


def test_folder_loads_a_valid_package(tmp_path):
    folder = write_tree(tmp_path / "mi-estilo", style_files())
    got = read_folder(folder)
    assert got.keys() == style_files().keys()
    assert validate_package(got).ok


def test_folder_rejects_bad_names_big_files_and_missing_dirs(tmp_path):
    write_tree(tmp_path / "a", {"style.json": b"{}", "Mi Archivo.png": b"x"})
    with pytest.raises(StyleError) as exc:
        read_folder(tmp_path / "a")
    assert exc.value.code == "file_type_or_name_not_allowed"
    write_tree(tmp_path / "b", {"big.png": b"\x00" * (2 * 1024 * 1024 + 1)})
    with pytest.raises(StyleError) as exc:
        read_folder(tmp_path / "b")
    assert exc.value.code == "file_too_large"
    with pytest.raises(StyleError) as exc:
        read_folder(tmp_path / "nope")
    assert exc.value.code == "folder_unreadable"


def test_folder_refuses_symlinks(tmp_path):
    folder = write_tree(tmp_path / "s", {"style.json": b"{}"})
    target = tmp_path / "outside.png"
    target.write_bytes(b"x")
    try:
        (folder / "link.png").symlink_to(target)
    except (OSError, NotImplementedError):
        pytest.skip("symlinks not available on this system")
    with pytest.raises(StyleError) as exc:
        read_folder(folder)
    assert exc.value.code == "symlink_not_allowed"


# ---- the hand-written validator must not drift from docs/style.schema.json -----------
@pytest.mark.skipif(not SCHEMA.is_file(), reason="schema not available")
def test_validator_matches_the_published_schema():
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))
    defs = schema["$defs"]
    assert set(schema["properties"]) == styles.TOP_KEYS
    assert set(schema["required"]) == styles.TOP_REQUIRED
    assert set(defs["character"]["properties"]) == styles.CHAR_KEYS
    assert set(defs["character"]["required"]) == styles.CHAR_REQUIRED
    assert set(defs["state"]["properties"]) == styles.STATE_KEYS
    free = schema["properties"]["free_time"]["items"]
    assert set(free["properties"]) == styles.FREE_KEYS and set(free["required"]) == styles.FREE_REQUIRED
    assert set(defs["character"]["properties"]["states"]["properties"]) == set(styles.STATES)
    assert defs["frame"]["properties"]["w"]["minimum"] == styles.FRAME_MIN
    assert defs["frame"]["properties"]["w"]["maximum"] == styles.FRAME_MAX
    assert defs["state"]["properties"]["frames"]["maximum"] == styles.MAX_ANIM_FRAMES
    assert set(defs["state"]["required"]) == styles.STATE_REQUIRED
    assert defs["animpath"]["pattern"] == styles.REF_ANIM_PATH.pattern
    assert schema["properties"]["characters"]["maxItems"] == styles.MAX_CHARACTERS
    assert schema["properties"]["free_time"]["maxItems"] == styles.MAX_FREE_TIME
    assert defs["path"]["pattern"] == styles.REF_PATH.pattern
    assert defs["slug"]["pattern"] == styles.SLUG.pattern
