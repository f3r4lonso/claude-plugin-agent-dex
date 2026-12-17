"""Installing, listing, verifying, serving and removing styles (agent_dex.styles store)."""

from __future__ import annotations

import json
import os

import pytest

from agent_dex import styles
from agent_dex.styles import InvalidStyle, StyleError

from .styles_helpers import chunk, make_png, manifest, style_files


def install(settings, files=None, **kw):
    kw.setdefault("confirmed", True)
    kw.setdefault("accepted_rights", True)
    return styles.install_style(settings, files or style_files(), **kw)


def folders(settings):
    return sorted(p.name for p in settings.styles_dir.iterdir()) if settings.styles_dir.exists() else []


def test_install_then_list_get_verify_and_serve(settings):
    out = install(settings, source="zip")
    assert out["id"] == "mi-estilo" and len(out["sha256"]) == 64
    assert folders(settings) == ["mi-estilo"]
    listed = styles.list_styles(settings)
    assert [s["id"] for s in listed] == ["mi-estilo"]
    assert listed[0]["characters"] == [{"id": "zorro", "name": "Zorro", "alt": "Un zorro naranja con gafas"}]
    assert listed[0]["source"] == "zip" and isinstance(listed[0]["installed"], int)
    got = styles.get_style(settings, "mi-estilo")
    assert got["manifest"]["characters"][0]["id"] == "zorro"
    assert styles.verify_installed(settings, "mi-estilo") is True
    portrait = styles.asset_path(settings, "mi-estilo", "characters/zorro/portrait.png")
    assert portrait.read_bytes().startswith(styles.PNG_SIG)


def test_install_needs_both_confirmations_and_creates_nothing_without_them(settings):
    with pytest.raises(StyleError) as exc:
        install(settings, confirmed=False)
    assert exc.value.code == "confirmation_required"
    with pytest.raises(StyleError) as exc:
        install(settings, accepted_rights=False)
    assert exc.value.code == "rights_not_accepted"
    assert folders(settings) == []


def test_invalid_package_is_never_installed(settings):
    files = style_files()
    files["characters/zorro/icon.png"] = b'<svg xmlns="http://www.w3.org/2000/svg"/>'
    with pytest.raises(InvalidStyle) as exc:
        install(settings, files)
    assert exc.value.code == "invalid_style"
    assert [i.code for i in exc.value.issues] == ["svg_not_allowed"]
    assert folders(settings) == []


def test_validation_is_repeated_at_install_time(settings):
    rep = styles.validate_package(style_files())
    assert rep.ok
    tampered = style_files()
    tampered["characters/zorro/icon.png"] = b"swapped after validation"
    with pytest.raises(InvalidStyle):
        install(settings, tampered)
    assert folders(settings) == []


def test_existing_style_is_never_overwritten(settings):
    install(settings)
    before = styles.get_style(settings, "mi-estilo")["sha256"]
    other = style_files(manifest(name="Otro con el mismo id"))
    with pytest.raises(StyleError) as exc:
        install(settings, other)
    assert exc.value.code == "name_taken"
    assert styles.get_style(settings, "mi-estilo")["sha256"] == before
    assert folders(settings) == ["mi-estilo"]  # no leftover temp folder


def test_failed_write_leaves_no_partial_style(settings, monkeypatch):
    def boom(*_a, **_k):
        raise OSError("disk full")

    monkeypatch.setattr(styles.os, "rename", boom)
    with pytest.raises(StyleError) as exc:
        install(settings)
    assert exc.value.code == "write_failed"
    assert folders(settings) == []
    assert "disk full" not in exc.value.message


def test_metadata_is_stripped_from_the_installed_files(settings):
    files = style_files()
    files["characters/zorro/portrait.png"] = make_png(64, 64, extra_chunks=chunk(b"tEXt", b"Author\x00Alguien"))
    install(settings, files)
    on_disk = styles.asset_path(settings, "mi-estilo", "characters/zorro/portrait.png").read_bytes()
    assert b"Alguien" not in on_disk


def test_unreferenced_files_are_reported_but_not_installed(settings):
    files = style_files()
    files["notas.txt"] = b"hola"
    out = install(settings, files)
    assert [w["code"] for w in out["warnings"]] == ["unreferenced_file"]
    assert not (settings.styles_dir / "mi-estilo" / "notas.txt").exists()


def test_list_skips_damaged_and_foreign_folders(settings):
    install(settings)
    install(settings, style_files(manifest(id="otro", name="Otro")))
    root = settings.styles_dir
    (root / "roto").mkdir()
    (root / "roto" / "style.json").write_text("{not json", encoding="utf-8")
    (root / "sin-meta").mkdir()
    (root / "sin-meta" / "style.json").write_text(json.dumps(manifest(id="sin-meta")), encoding="utf-8")
    (root / ".tmp-abc").mkdir()
    (root / "Mayusculas Raras").mkdir()
    (root / "suelto.txt").write_text("x", encoding="utf-8")
    assert [s["id"] for s in styles.list_styles(settings)] == ["mi-estilo", "otro"]  # sorted by name: Mi estilo, Otro


def test_list_is_empty_before_anything_is_installed(settings):
    assert styles.list_styles(settings) == []


def test_verify_detects_changes_on_disk(settings):
    install(settings)
    assert styles.verify_installed(settings, "mi-estilo")
    art = styles.asset_path(settings, "mi-estilo", "characters/zorro/icon.png")
    art.write_bytes(art.read_bytes() + b"x")
    assert styles.verify_installed(settings, "mi-estilo") is False


def test_verify_detects_an_extra_file(settings):
    install(settings)
    (settings.styles_dir / "mi-estilo" / "intruso.png").write_bytes(b"x")
    assert styles.verify_installed(settings, "mi-estilo") is False


def test_only_images_cited_by_the_manifest_are_served(settings):
    install(settings)
    for rel in ("style.json", ".install.json", "LICENCIA.txt", "../mi-estilo/style.json", "characters/zorro/nope.png", "/etc/passwd"):
        with pytest.raises(StyleError) as exc:
            styles.asset_path(settings, "mi-estilo", rel)
        assert exc.value.code == "not_found"


@pytest.mark.parametrize("bad_id", ["..", "../x", "a/b", "A", "", "x" * 41, "con espacio", None, 5])
def test_ids_that_could_escape_the_folder_are_not_found(settings, bad_id):
    install(settings)
    for call in (
        lambda: styles.get_style(settings, bad_id),
        lambda: styles.verify_installed(settings, bad_id),
        lambda: styles.remove_style(settings, bad_id, confirmed=True),
        lambda: styles.asset_path(settings, bad_id, "characters/zorro/icon.png"),
    ):
        with pytest.raises(StyleError) as exc:
            call()
        assert exc.value.code == "not_found"
    assert folders(settings) == ["mi-estilo"]


def test_unknown_style_is_not_found(settings):
    with pytest.raises(StyleError) as exc:
        styles.get_style(settings, "no-existe")
    assert exc.value.code == "not_found"


def test_remove_needs_confirmation_then_deletes_only_that_style(settings):
    install(settings)
    install(settings, style_files(manifest(id="otro", name="Otro")))
    with pytest.raises(StyleError) as exc:
        styles.remove_style(settings, "mi-estilo", confirmed=False)
    assert exc.value.code == "confirmation_required"
    assert folders(settings) == ["mi-estilo", "otro"]
    styles.remove_style(settings, "mi-estilo", confirmed=True)
    assert folders(settings) == ["otro"]
    with pytest.raises(StyleError):
        styles.remove_style(settings, "mi-estilo", confirmed=True)


def test_folder_and_zip_loaders_feed_the_installer(settings, tmp_path):
    from .styles_helpers import make_zip

    got = styles.read_zip(make_zip({f"carpeta/{p}": b for p, b in style_files().items()}))
    out = install(settings, got, source="zip")
    assert out["id"] == "mi-estilo"
    assert os.path.isdir(settings.styles_dir / "mi-estilo")
