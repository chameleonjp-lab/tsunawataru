"""Check the Vite output and prove that broken copies fail these checks."""
import hashlib
import json
import re
import shutil
import struct
import unittest
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urljoin, urlsplit

BUILD = Path(__file__).resolve().parents[1] / "dist"
PROJECT = "/tsunawataru/"
# Digest of the verified, volume-adjusted recording shipped with this game.
RIDE_MUSIC_SHA256 = "f4ff820cddf6b5dff9f5ed49f04e110c5caffe6f692bb78972d82bc8dfc68a04"


class EntryPoint(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = []
        self.styles = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and attrs.get("type") == "module":
            self.scripts.append(attrs.get("src", ""))
        if tag == "link" and "stylesheet" in attrs.get("rel", "").split():
            self.styles.append(attrs.get("href", ""))


def read_model(path):
    data = path.read_bytes()
    if len(data) < 20 or struct.unpack_from("<4sII", data) != (b"glTF", 2, len(data)):
        raise ValueError(f"{path.name}: invalid GLB header or length")
    json_size, kind = struct.unpack_from("<I4s", data, 12)
    binary = 20 + json_size
    if kind != b"JSON" or binary + 8 > len(data):
        raise ValueError(f"{path.name}: missing GLB chunks")
    size, kind = struct.unpack_from("<I4s", data, binary)
    if kind != b"BIN\0" or binary + 8 + size != len(data):
        raise ValueError(f"{path.name}: incomplete binary chunk")
    return json.loads(data[20:binary])


def check_preview_assets(root, stylesheet):
    refs = re.findall(r"""url\(["']?([^"')]+)["']?\)""", stylesheet.read_text())
    for view in ("rear", "high", "top"):
        matches = [ref for ref in refs if Path(ref).name.startswith(f"preview-{view}-") and ref.endswith(".webp")]
        if len(matches) != 1:
            raise ValueError(f"preview-{view}: missing or ambiguous stylesheet reference")
        base = urljoin("https://pages.invalid" + PROJECT, stylesheet.relative_to(root).as_posix())
        url = urlsplit(urljoin(base, matches[0]))
        if url.netloc != "pages.invalid" or not url.path.startswith(PROJECT):
            raise ValueError(f"preview-{view}: outside project path")
        data = (root / url.path.removeprefix(PROJECT)).read_bytes()
        if (len(data) < 20 or data[:4] != b"RIFF" or data[8:12] != b"WEBP"
                or int.from_bytes(data[4:8], "little") + 8 != len(data)):
            raise ValueError(f"preview-{view}: incomplete WebP image")


def check_build(root):
    entry = EntryPoint()
    entry.feed((root / "index.html").read_text(encoding="utf-8"))
    for refs, suffix in ((entry.scripts, ".js"), (entry.styles, ".css")):
        if not refs:
            raise ValueError(f"index.html: missing {suffix} reference")
        for ref in refs:
            url = urlsplit(urljoin("https://pages.invalid" + PROJECT, ref))
            if url.netloc != "pages.invalid" or not url.path.startswith(PROJECT):
                raise ValueError(f"index.html: outside project path: {ref}")
            path = root / url.path.removeprefix(PROJECT)
            if path.suffix != suffix or not path.is_file() or not path.stat().st_size:
                raise ValueError(f"index.html: missing {suffix} asset: {ref}")

            if suffix == ".css":
                check_preview_assets(root, path)

    music = root / "audio" / "ring-of-fortune.mp3"
    if hashlib.sha256(music.read_bytes()).hexdigest() != RIDE_MUSIC_SHA256:
        raise ValueError(f"{music.name}: recording is incomplete or changed")

    vertices = {}
    for name in ("unicycle", "rider", "rider-low"):
        model = read_model(root / "models" / f"{name}.glb")
        nodes = {node.get("name") for node in model["nodes"]}
        required = {"Wheel", "SeatContact"} if name == "unicycle" else {"Hips", "Spine", "Head"}
        if missing := required - nodes:
            raise ValueError(f"{name}.glb: missing {sorted(missing)}")
        vertices[name] = sum(model["accessors"][mesh["attributes"]["POSITION"]]["count"]
                             for group in model["meshes"] for mesh in group["primitives"])
    if not 0 < vertices["rider-low"] < vertices["rider"]:
        raise ValueError("rider-low.glb: expected fewer vertices than rider.glb")


class DistributionTests(unittest.TestCase):
    def test_production_build(self):
        check_build(BUILD)

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.copy = shutil.copytree(BUILD, Path(temp.name) / "site")
        self.models = self.copy / "models"

    def test_each_preview_image_is_required(self):
        for view in ("rear", "high", "top"):
            path, = self.copy.glob(f"assets/preview-{view}-*.webp")
            data = path.read_bytes()
            with self.subTest(view=view, failure="missing"):
                path.unlink()
                with self.assertRaisesRegex(FileNotFoundError, f"preview-{view}"):
                    check_build(self.copy)
            with self.subTest(view=view, failure="truncated"):
                path.write_bytes(data[:-1])
                with self.assertRaisesRegex(ValueError, f"preview-{view}: incomplete"):
                    check_build(self.copy)
            path.write_bytes(data)

    def test_missing_desktop_rider(self):
        (self.models / "rider.glb").unlink()
        with self.assertRaisesRegex(FileNotFoundError, "rider[.]glb"):
            check_build(self.copy)

    def test_corrupt_ride_music(self):
        music = self.copy / "audio" / "ring-of-fortune.mp3"
        music.write_bytes(b"not playable")
        with self.assertRaisesRegex(ValueError, "ring-of-fortune[.]mp3"):
            check_build(self.copy)

    def test_truncated_unicycle(self):
        path = self.models / "unicycle.glb"
        path.write_bytes(path.read_bytes()[:-1])
        with self.assertRaisesRegex(ValueError, "unicycle[.]glb: invalid GLB header or length"):
            check_build(self.copy)

    def test_full_model_accidentally_shipped_for_mobile(self):
        shutil.copyfile(self.models / "rider.glb", self.models / "rider-low.glb")
        with self.assertRaisesRegex(ValueError, "rider-low[.]glb: expected fewer vertices"):
            check_build(self.copy)

    def test_missing_stylesheet(self):
        page = EntryPoint()
        page.feed((self.copy / "index.html").read_text())
        url = urlsplit(urljoin(PROJECT, page.styles[0]))
        (self.copy / url.path.removeprefix(PROJECT)).unlink()
        with self.assertRaisesRegex(ValueError, "missing [.]css asset"):
            check_build(self.copy)

    def test_script_pointing_outside_project(self):
        index = self.copy / "index.html"
        html = index.read_text()
        page = EntryPoint()
        page.feed(html)
        index.write_text(html.replace(page.scripts[0], "/assets/wrong.js", 1))
        with self.assertRaisesRegex(ValueError, "outside project path: /assets/wrong[.]js"):
            check_build(self.copy)


if __name__ == "__main__":
    unittest.main(verbosity=2)
