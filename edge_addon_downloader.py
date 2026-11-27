#!/usr/bin/env python3
"""Download public extensions from the official Microsoft Edge Add-ons store."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import stat
import struct
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Iterable, Sequence

UPDATE_ENDPOINT = "https://edge.microsoft.com/extensionwebstorebase/v1/crx"
EXTENSION_ID_RE = re.compile(r"(?<![a-p])[a-p]{32}(?![a-p])", re.IGNORECASE)
CRX_MAGIC = b"Cr24"
CHUNK_SIZE = 1024 * 1024
DEFAULT_MAX_SIZE_MIB = 512
DEFAULT_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"
)


class DownloadError(RuntimeError):
    """Raised when a package cannot be downloaded or validated."""


@dataclass(frozen=True)
class PackageInfo:
    extension_id: str
    version: str
    crx_version: int
    manifest_version: int | None


@dataclass(frozen=True)
class DownloadResult:
    info: PackageInfo
    crx_path: Path
    extracted_path: Path | None
    was_cached: bool


def extract_extension_id(source: str) -> str:
    """Extract a 32-character Chromium extension ID from an ID or store URL."""
    candidate = urllib.parse.unquote(source.strip())
    direct = re.fullmatch(r"[a-p]{32}", candidate, re.IGNORECASE)
    if direct:
        return direct.group(0).lower()

    match = EXTENSION_ID_RE.search(candidate)
    if not match:
        raise ValueError(f"未找到有效的 Edge 扩展 ID：{source!r}")
    return match.group(0).lower()


def build_download_url(extension_id: str) -> str:
    """Build the official Edge Add-ons CRX update URL."""
    extension_id = extract_extension_id(extension_id)
    query = urllib.parse.urlencode(
        {
            "response": "redirect",
            "prod": "chromiumcrx",
            "prodchannel": "",
            "x": f"id={extension_id}&installsource=ondemand&uc",
        }
    )
    return f"{UPDATE_ENDPOINT}?{query}"


def _crx_zip_offset(path: Path) -> tuple[int, int]:
    file_size = path.stat().st_size
    with path.open("rb") as package:
        prefix = package.read(16)

        if len(prefix) < 12 or prefix[:4] != CRX_MAGIC:
            raise DownloadError("服务器返回的内容不是 CRX 文件")

        crx_version = struct.unpack_from("<I", prefix, 4)[0]
        if crx_version == 2:
            if len(prefix) < 16:
                raise DownloadError("CRX2 文件头不完整")
            public_key_size, signature_size = struct.unpack_from("<II", prefix, 8)
            zip_offset = 16 + public_key_size + signature_size
        elif crx_version == 3:
            header_size = struct.unpack_from("<I", prefix, 8)[0]
            zip_offset = 12 + header_size
        else:
            raise DownloadError(f"不支持的 CRX 格式版本：{crx_version}")

        if zip_offset + 4 > file_size:
            raise DownloadError("CRX 文件头中的长度无效")

        package.seek(zip_offset)
        zip_magic = package.read(4)
        if zip_magic not in (b"PK\x03\x04", b"PK\x05\x06"):
            raise DownloadError("CRX 内没有有效的 ZIP 数据")

    return crx_version, zip_offset


def inspect_package(path: Path, extension_id: str) -> PackageInfo:
    """Validate a CRX package and read its manifest metadata."""
    crx_version, _ = _crx_zip_offset(path)

    try:
        with zipfile.ZipFile(path) as archive:
            try:
                raw_manifest = archive.read("manifest.json")
            except KeyError as exc:
                raise DownloadError("CRX 包内缺少 manifest.json") from exc
    except (OSError, zipfile.BadZipFile, RuntimeError) as exc:
        raise DownloadError(f"CRX 内的 ZIP 数据损坏：{exc}") from exc

    try:
        manifest = json.loads(raw_manifest.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise DownloadError(f"manifest.json 无法解析：{exc}") from exc

    version = manifest.get("version")
    if not isinstance(version, str) or not version.strip():
        raise DownloadError("manifest.json 中缺少有效的 version")

    manifest_version = manifest.get("manifest_version")
    if not isinstance(manifest_version, int):
        manifest_version = None

    return PackageInfo(
        extension_id=extension_id,
        version=version.strip(),
        crx_version=crx_version,
        manifest_version=manifest_version,
    )


def _safe_version(version: str) -> str:
    sanitized = re.sub(r"[^0-9A-Za-z._-]+", "_", version).strip("._-")
    return sanitized or "unknown"


def _download_to_temp(
    extension_id: str,
    output_dir: Path,
    timeout: float,
    max_size_bytes: int,
) -> Path:
    request = urllib.request.Request(
        build_download_url(extension_id),
        headers={
            "User-Agent": DEFAULT_USER_AGENT,
            "Accept": "application/x-chrome-extension,application/octet-stream,*/*",
        },
    )

    temp_file = tempfile.NamedTemporaryFile(
        mode="wb",
        prefix=f".{extension_id}.",
        suffix=".part",
        dir=output_dir,
        delete=False,
    )
    temp_path = Path(temp_file.name)

    try:
        with temp_file:
            try:
                response = urllib.request.urlopen(request, timeout=timeout)
            except urllib.error.HTTPError as exc:
                if exc.code == 404:
                    message = "商店中没有找到该扩展，或该扩展已下架/受地区限制"
                else:
                    message = f"商店返回 HTTP {exc.code}"
                raise DownloadError(message) from exc
            except urllib.error.URLError as exc:
                reason = getattr(exc, "reason", exc)
                raise DownloadError(f"网络请求失败：{reason}") from exc

            with response:
                content_length = response.headers.get("Content-Length")
                if content_length:
                    try:
                        declared_size = int(content_length)
                    except ValueError:
                        declared_size = 0
                    if declared_size > max_size_bytes:
                        raise DownloadError(
                            f"文件大小超过限制（{max_size_bytes // (1024 * 1024)} MiB）"
                        )

                downloaded = 0
                while True:
                    chunk = response.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    downloaded += len(chunk)
                    if downloaded > max_size_bytes:
                        raise DownloadError(
                            f"文件大小超过限制（{max_size_bytes // (1024 * 1024)} MiB）"
                        )
                    temp_file.write(chunk)

        return temp_path
    except BaseException:
        temp_path.unlink(missing_ok=True)
        raise


def _validated_archive_members(archive: zipfile.ZipFile) -> list[tuple[zipfile.ZipInfo, PurePosixPath]]:
    members: list[tuple[zipfile.ZipInfo, PurePosixPath]] = []
    for item in archive.infolist():
        normalized_name = item.filename.replace("\\", "/")
        member_path = PurePosixPath(normalized_name)
        parts = member_path.parts

        if (
            not normalized_name
            or member_path.is_absolute()
            or ".." in parts
            or (parts and re.fullmatch(r"[A-Za-z]:", parts[0]))
        ):
            raise DownloadError(f"包内含不安全的路径：{item.filename!r}")

        file_type = (item.external_attr >> 16) & 0o170000
        if stat.S_ISLNK(file_type):
            raise DownloadError(f"包内含不允许的符号链接：{item.filename!r}")

        members.append((item, member_path))
    return members


def extract_package(crx_path: Path, destination: Path, overwrite: bool = False) -> Path:
    """Safely extract a CRX into a directory."""
    destination = destination.resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)

    if destination.exists() and not overwrite:
        raise DownloadError(f"解压目录已存在：{destination}（使用 --overwrite 覆盖）")

    temp_dir = Path(
        tempfile.mkdtemp(prefix=f".{destination.name}.", dir=destination.parent)
    )
    try:
        with zipfile.ZipFile(crx_path) as archive:
            members = _validated_archive_members(archive)
            for item, member_path in members:
                target = temp_dir.joinpath(*member_path.parts)
                if item.is_dir() or item.filename.endswith("/"):
                    target.mkdir(parents=True, exist_ok=True)
                    continue

                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(item) as source, target.open("xb") as output:
                    shutil.copyfileobj(source, output, CHUNK_SIZE)

        if destination.exists():
            if destination.is_dir() and not destination.is_symlink():
                shutil.rmtree(destination)
            else:
                destination.unlink()
        temp_dir.replace(destination)
        return destination
    except BaseException:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise


def download_extension(
    source: str,
    output_dir: Path,
    *,
    extract: bool = False,
    overwrite: bool = False,
    timeout: float = 30.0,
    max_size_mib: int = DEFAULT_MAX_SIZE_MIB,
) -> DownloadResult:
    """Download one public Edge extension and optionally extract it."""
    extension_id = extract_extension_id(source)
    output_dir = output_dir.expanduser().resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    temp_path = _download_to_temp(
        extension_id,
        output_dir,
        timeout,
        max_size_mib * 1024 * 1024,
    )

    try:
        info = inspect_package(temp_path, extension_id)
        stem = f"{extension_id}-{_safe_version(info.version)}"
        crx_path = output_dir / f"{stem}.crx"
        was_cached = crx_path.exists() and not overwrite

        if was_cached:
            temp_path.unlink()
        else:
            temp_path.replace(crx_path)

        extracted_path = None
        if extract:
            extracted_path = extract_package(
                crx_path,
                output_dir / stem,
                overwrite=overwrite,
            )

        return DownloadResult(
            info=info,
            crx_path=crx_path,
            extracted_path=extracted_path,
            was_cached=was_cached,
        )
    except BaseException:
        temp_path.unlink(missing_ok=True)
        raise


def _read_batch_file(path: str) -> Iterable[str]:
    if path == "-":
        lines = sys.stdin
        close_after = False
    else:
        lines = Path(path).expanduser().open("r", encoding="utf-8-sig")
        close_after = True

    try:
        for line in lines:
            value = line.strip()
            if value and not value.startswith("#"):
                yield value
    finally:
        if close_after:
            lines.close()


def _deduplicate_sources(sources: Iterable[str]) -> list[str]:
    unique: dict[str, str] = {}
    for source in sources:
        extension_id = extract_extension_id(source)
        unique.setdefault(extension_id, source)
    return list(unique.values())


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="从 Microsoft Edge 扩展商店下载官方 CRX 包。",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "sources",
        nargs="*",
        metavar="ID_OR_URL",
        help="扩展 ID 或 Edge Add-ons 详情页 URL；可指定多个",
    )
    parser.add_argument(
        "--batch",
        metavar="FILE",
        help="从文本文件逐行读取 ID/URL；使用 - 表示标准输入",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=Path("edge-addons"),
        help="保存目录",
    )
    parser.add_argument(
        "--extract",
        action="store_true",
        help="同时安全解压 CRX，便于通过“加载解压缩的扩展”安装",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="覆盖同版本 CRX 和已有解压目录",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=30.0,
        help="每个网络请求的超时秒数",
    )
    parser.add_argument(
        "--max-size",
        type=int,
        default=DEFAULT_MAX_SIZE_MIB,
        metavar="MIB",
        help="单个 CRX 的最大允许大小",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.timeout <= 0:
        parser.error("--timeout 必须大于 0")
    if args.max_size <= 0:
        parser.error("--max-size 必须大于 0")

    all_sources = list(args.sources)
    if args.batch:
        try:
            all_sources.extend(_read_batch_file(args.batch))
        except OSError as exc:
            parser.error(f"无法读取批量文件：{exc}")

    if not all_sources:
        parser.error("请提供至少一个扩展 ID/URL，或使用 --batch")

    try:
        sources = _deduplicate_sources(all_sources)
    except ValueError as exc:
        parser.error(str(exc))

    failures = 0
    for index, source in enumerate(sources, start=1):
        try:
            extension_id = extract_extension_id(source)
            print(f"[{index}/{len(sources)}] 正在获取 {extension_id} …", flush=True)
            result = download_extension(
                source,
                args.output,
                extract=args.extract,
                overwrite=args.overwrite,
                timeout=args.timeout,
                max_size_mib=args.max_size,
            )
            cache_note = "（已存在，保留原文件）" if result.was_cached else ""
            print(
                f"  已保存：{result.crx_path} {cache_note}\n"
                f"  版本：{result.info.version} | CRX{result.info.crx_version} | "
                f"Manifest V{result.info.manifest_version or '?'}"
            )
            if result.extracted_path:
                print(f"  已解压：{result.extracted_path}")
        except (DownloadError, OSError, ValueError, zipfile.BadZipFile) as exc:
            failures += 1
            print(f"  失败：{exc}", file=sys.stderr)

    if failures:
        print(f"完成：{len(sources) - failures} 个成功，{failures} 个失败。", file=sys.stderr)
        return 1

    print(f"完成：{len(sources)} 个扩展均已获取。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
