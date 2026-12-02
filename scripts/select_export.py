#!/usr/bin/env python3
"""Select one conversation from an explicitly downloaded local JSON/ZIP export.
No provider requests, archive extraction, or uploads. Titles are private too.
"""
import argparse
import json
import os
from pathlib import Path, PurePosixPath
import re
import zipfile

MAX_ARCHIVE = 512 * 1024 * 1024
MAX_JSON = 128 * 1024 * 1024
MAX_OUTPUT = 8 * 1024 * 1024
MAX_MEMBERS = 20000
MEMBER = re.compile(r'conversations(?:[-_]?\d+)?\.json', re.I)


def load_json(stream):
    data = stream.read(MAX_JSON + 1)
    if len(data) > MAX_JSON:
        raise ValueError('Export JSON exceeds local selector limit.')
    return json.loads(data.decode('utf-8-sig'))


def envelopes(value):
    entries = value if isinstance(value, list) else [value]
    if not entries or not all(isinstance(e, dict) and (isinstance(e.get('mapping'), dict) or isinstance(e.get('messages'), list)) for e in entries):
        raise ValueError('Expected a conversation envelope or array of envelopes.')
    return entries


def read_export(path, member=None):
    if not path.is_file() or path.stat().st_size > MAX_ARCHIVE:
        raise ValueError('Missing or oversized local export.')
    if path.suffix.lower() == '.json':
        if member is not None:
            raise ValueError('Member selection applies only to ZIP files.')
        with path.open('rb') as stream:
            return envelopes(load_json(stream))
    if path.suffix.lower() != '.zip':
        raise ValueError('Choose an official local ZIP or JSON export.')
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        if len(infos) > MAX_MEMBERS:
            raise ValueError('Too many archive entries.')
        candidates = [i for i in infos if not i.is_dir() and MEMBER.fullmatch(PurePosixPath(i.filename).name)
                      and not PurePosixPath(i.filename).is_absolute() and '..' not in PurePosixPath(i.filename).parts
                      and '\\' not in i.filename]
        if member is None and len(candidates) != 1:
            # Escape all title/path text before displaying it in a terminal.
            print('Choose one conversation JSON member with --member:')
            for i in candidates[:100]:
                print(json.dumps(i.filename, ensure_ascii=True))
            raise ValueError('No unique conversation JSON member.')
        selected = candidates if member is None else [i for i in candidates if i.filename == member]
        if len(selected) != 1:
            raise ValueError('Missing or ambiguous conversation JSON member.')
        info = selected[0]
        if info.file_size > MAX_JSON or info.flag_bits & 1:
            raise ValueError('Oversized or encrypted conversation member.')
        # Read a single member into bounded memory. Never extract paths to disk.
        with archive.open(info) as stream:
            return envelopes(load_json(stream))


def select(entries, index, output):
    if index < 0 or index >= len(entries):
        raise ValueError('Conversation index out of range.')
    payload = json.dumps(entries[index], ensure_ascii=False, allow_nan=False).encode('utf-8')
    if len(payload) > MAX_OUTPUT:
        raise ValueError('Selected conversation exceeds the extension 8 MiB limit.')
    if output.suffix.lower() != '.json':
        raise ValueError('Output must be a new JSON file.')
    # Exclusive creation avoids clobbering another file or following a final symlink.
    fd = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(payload)
    except BaseException:
        output.unlink(missing_ok=True)
        raise


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('export', type=Path)
    p.add_argument('--member', help='Exact conversation JSON member for a split ZIP export')
    p.add_argument('--index', type=int, help='Zero-based conversation index; omit to list titles')
    p.add_argument('--output', type=Path, help='New private local JSON path')
    a = p.parse_args()
    if (a.index is None) != (a.output is None):
        p.error('--index and --output must be supplied together.')
    try:
        entries = read_export(a.export, a.member)
        if a.index is None:
            print('Local conversation titles may contain private information. Do not share this output.')
            for index, entry in enumerate(entries):
                title = entry.get('title')
                print(f'{index}: {json.dumps(title[:240] if isinstance(title, str) else "Untitled", ensure_ascii=True)}')
        else:
            select(entries, a.index, a.output)
            print('One conversation written locally. Import this JSON in ContextOS. Treat it as raw sensitive data.')
    except (OSError, ValueError, TypeError, RuntimeError, zipfile.BadZipFile, NotImplementedError, RecursionError):
        p.exit(1, 'Unable to select export. Check format, member, size, index and unused output path. No source details logged.\n')


if __name__ == '__main__':
    main()
