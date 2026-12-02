#!/usr/bin/env python3
"""Package the checked production build only. No publishing or network access."""
import argparse
import hashlib
import json
from pathlib import Path
import zipfile
from check_release import check_release


def package(root, output):
    root = root.resolve()
    output = output.parent.resolve() / output.name
    if output.is_relative_to(root) or output.suffix.lower() != '.zip':
        raise ValueError('Output ZIP must be outside the production build.')
    report = check_release(root)
    if not report['manifest_checks_passed']:
        raise ValueError('Production inspection failed. Run check_release.py.')
    manifest = json.loads((root / 'manifest.json').read_text())
    files = sorted(p for p in root.rglob('*') if p.is_file())
    digest = hashlib.sha256()
    # Build a fixed-order ZIP with a root-level manifest. Verify the exact bytes
    # against the inspected fingerprint before returning a release artifact.
    created = False
    try:
        with output.open('xb') as stream:
            created = True
            with zipfile.ZipFile(stream, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
                for path in files:
                    if path.is_symlink() or not path.resolve().is_relative_to(root):
                        raise ValueError('Unsafe file in build.')
                    name = path.relative_to(root).as_posix()
                    payload = path.read_bytes()
                    encoded = name.encode('utf-8')
                    digest.update(len(encoded).to_bytes(8, 'big'))
                    digest.update(encoded)
                    digest.update(hashlib.sha256(payload).digest())
                    info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                    info.external_attr = 0o100644 << 16
                    archive.writestr(info, payload, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
        if digest.hexdigest() != report['artifact_fingerprint_sha256']:
            raise ValueError('Build changed while packaging. Rebuild and retry.')
        with zipfile.ZipFile(output) as archive:
            if archive.testzip() is not None or 'manifest.json' not in archive.namelist():
                raise ValueError('Package verification failed.')
    except BaseException:
        if created:
            output.unlink(missing_ok=True)
        raise
    return {'version': manifest['version'], 'file_count': len(files), 'artifact_fingerprint_sha256': digest.hexdigest(),
            'zip_sha256': hashlib.sha256(output.read_bytes()).hexdigest(), 'zip_bytes': output.stat().st_size,
            'scope': 'Local package verification only; not uploaded or approved.'}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--build', type=Path, default=Path('.output/chrome-mv3'))
    p.add_argument('--output', type=Path, default=Path('.output/ContextOS-release.zip'))
    a = p.parse_args()
    try:
        print(json.dumps(package(a.build, a.output), indent=2))
    except (OSError, ValueError, TypeError, AttributeError, zipfile.BadZipFile):
        p.exit(1, 'Unable to package the release. Run production inspection and choose a new output path.\n')


if __name__ == '__main__':
    main()
