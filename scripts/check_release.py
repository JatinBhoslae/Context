#!/usr/bin/env python3
"""Inspect the built Chrome MV3 artifact; no network or conversation access."""
import argparse
import hashlib
import json
from pathlib import Path


def check_release(root):
    root = root.resolve()
    manifest_path = root / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    errors = []
    if manifest.get('manifest_version') != 3:
        errors.append('Manifest must be MV3.')
    if sorted(manifest.get('permissions', [])) != ['contextMenus', 'storage']:
        errors.append('Unexpected required permissions.')
    for key in ('host_permissions', 'optional_host_permissions', 'optional_permissions',
                'content_scripts', 'externally_connectable'):
        if manifest.get(key):
            errors.append(f'Unexpected manifest field: {key}.')
    csp = manifest.get('content_security_policy', {}).get('extension_pages', '')
    directives = [part.strip() for part in csp.split(';') if part.strip()]
    if sorted(directives) != ["object-src 'self'", "script-src 'self'"]:
        errors.append('Extension page CSP does not match the expected local-only script/object policy.')
    pages = [manifest.get('background', {}).get('service_worker'),
             manifest.get('action', {}).get('default_popup'),
             manifest.get('options_ui', {}).get('page') or manifest.get('options_page'),
             'workspace.html']
    for page in pages:
        if not isinstance(page, str) or not page:
            errors.append('Missing required extension entrypoint.')
            continue
        target = (root / page).resolve()
        if not target.is_relative_to(root) or not target.is_file():
            errors.append('Missing or unsafe extension entrypoint.')
    files = sorted(path for path in root.rglob('*') if path.is_file())
    if any(path.is_symlink() or not path.resolve().is_relative_to(root) for path in files):
        errors.append('Unexpected symbolic link or out-of-tree file in build.')
    scripts = sorted(({'path': str(path.relative_to(root)), 'bytes': path.stat().st_size}
                      for path in files if path.suffix == '.js'),
                     key=lambda entry: entry['bytes'], reverse=True)
    if not scripts:
        errors.append('No JavaScript bundle files found.')
    # This fingerprint describes the exact local artifact, not authenticity or runtime safety.
    digest = hashlib.sha256()
    for path in files:
        if not path.resolve().is_relative_to(root) or path.is_symlink():
            continue
        name = path.relative_to(root).as_posix().encode('utf-8')
        digest.update(len(name).to_bytes(8, 'big'))
        digest.update(name)
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return {
        'manifest_checks_passed': not errors,
        'errors': errors,
        'file_count': len(files),
        'total_bytes': sum(path.stat().st_size for path in files),
        'javascript_bytes': sum(item['bytes'] for item in scripts),
        'javascript_chunks': scripts,
        'chunks_above_500kb': [item['path'] for item in scripts if item['bytes'] > 500_000],
        'artifact_fingerprint_sha256': digest.hexdigest(),
        'scope': 'Static manifest, entrypoint and bundle inspection only; not a security certification or runtime benchmark.',
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', nargs='?', type=Path, default=Path('.output/chrome-mv3'))
    args = parser.parse_args()
    try:
        report = check_release(args.build)
    except (OSError, ValueError, TypeError, AttributeError):
        parser.exit(1, 'Unable to inspect build. Run npm run build and check the output directory.\n')
    print(json.dumps(report, indent=2))
    if not report['manifest_checks_passed']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
