import io
import json
import struct
import tempfile
import unittest
import urllib.parse
import zipfile
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from edge_addon_downloader import (  # noqa: E402
    DownloadError,
    build_download_url,
    extract_extension_id,
    extract_package,
    inspect_package,
)


EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop"


def make_crx(files: dict[str, bytes], crx_version: int = 3) -> bytes:
    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)

    if crx_version == 3:
        header = b"Cr24" + struct.pack("<II", 3, 0)
    elif crx_version == 2:
        header = b"Cr24" + struct.pack("<III", 2, 0, 0)
    else:
        raise ValueError(crx_version)
    return header + zip_buffer.getvalue()


class ExtensionIdTests(unittest.TestCase):
    def test_accepts_direct_id(self):
        self.assertEqual(extract_extension_id(EXTENSION_ID.upper()), EXTENSION_ID)

    def test_extracts_id_from_store_url(self):
        url = f"https://microsoftedge.microsoft.com/addons/detail/example/{EXTENSION_ID}?hl=zh-CN"
        self.assertEqual(extract_extension_id(url), EXTENSION_ID)

    def test_rejects_invalid_value(self):
        with self.assertRaises(ValueError):
            extract_extension_id("not-an-extension")

    def test_builds_official_download_url(self):
        url = build_download_url(EXTENSION_ID)
        parsed = urllib.parse.urlparse(url)
        query = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)

        self.assertEqual(parsed.netloc, "edge.microsoft.com")
        self.assertEqual(parsed.path, "/extensionwebstorebase/v1/crx")
        self.assertEqual(query["response"], ["redirect"])
        self.assertEqual(
            query["x"],
            [f"id={EXTENSION_ID}&installsource=ondemand&uc"],
        )


class PackageTests(unittest.TestCase):
    def test_inspects_crx3_manifest(self):
        manifest = {"manifest_version": 3, "name": "Example", "version": "1.2.3"}
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "example.crx"
            path.write_bytes(
                make_crx({"manifest.json": json.dumps(manifest).encode(), "main.js": b""})
            )
            info = inspect_package(path, EXTENSION_ID)

        self.assertEqual(info.extension_id, EXTENSION_ID)
        self.assertEqual(info.version, "1.2.3")
        self.assertEqual(info.crx_version, 3)
        self.assertEqual(info.manifest_version, 3)

    def test_inspects_crx2_manifest(self):
        manifest = {"manifest_version": 2, "name": "Example", "version": "2.0"}
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "example.crx"
            path.write_bytes(make_crx({"manifest.json": json.dumps(manifest).encode()}, 2))
            info = inspect_package(path, EXTENSION_ID)

        self.assertEqual(info.crx_version, 2)
        self.assertEqual(info.manifest_version, 2)

    def test_rejects_non_crx_file(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "bad.crx"
            path.write_bytes(b"not a crx")
            with self.assertRaises(DownloadError):
                inspect_package(path, EXTENSION_ID)

    def test_extracts_package(self):
        manifest = {"manifest_version": 3, "name": "Example", "version": "1.0"}
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            crx_path = root / "example.crx"
            crx_path.write_bytes(
                make_crx(
                    {
                        "manifest.json": json.dumps(manifest).encode(),
                        "scripts/main.js": b"console.log('ok');",
                    }
                )
            )
            destination = extract_package(crx_path, root / "unpacked")

            self.assertTrue((destination / "manifest.json").is_file())
            self.assertEqual(
                (destination / "scripts/main.js").read_text(),
                "console.log('ok');",
            )

    def test_rejects_path_traversal_on_extract(self):
        manifest = {"manifest_version": 3, "name": "Example", "version": "1.0"}
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            crx_path = root / "example.crx"
            crx_path.write_bytes(
                make_crx(
                    {
                        "manifest.json": json.dumps(manifest).encode(),
                        "../outside.txt": b"unsafe",
                    }
                )
            )

            with self.assertRaises(DownloadError):
                extract_package(crx_path, root / "unpacked")
            self.assertFalse((root / "outside.txt").exists())


if __name__ == "__main__":
    unittest.main()
