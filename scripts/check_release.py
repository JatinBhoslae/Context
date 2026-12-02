#!/usr/bin/env python3
"""Inspect the built Chrome MV3 artifact; no network or conversation access."""
import argparse
import hashlib
import json
from html.parser import HTMLParser
from urllib.parse import urlsplit
import re
from pathlib import Path


class PageAudit(HTMLParser):
    """Strict checks for static packaged entrypoints, not general JS analysis."""
    def __init__(self, root):
        super().__init__(convert_charrefs=True)
        self.root = root
        self.errors = []
        self.in_script = False

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if any(name.startswith('on') for name, _ in attrs):
            self.errors.append('Inline event handler in packaged HTML.')
        if tag in ('iframe', 'object', 'embed', 'base') or (tag == 'meta' and (values.get('http-equiv') or '').lower() == 'refresh'):
            self.errors.append('Unexpected active/redirect element in packaged HTML.')
        if tag == 'script':
            self.in_script = True
            if not values.get('src'):
                self.errors.append('Inline script in packaged HTML.')
        for attr in ('src', 'href', 'action', 'formaction', 'poster', 'srcset'):
            value = values.get(attr)
            if not value:
                continue
            url = urlsplit(value.strip())
            if attr == 'srcset' or url.scheme or url.netloc or value.startswith('//') or '\\' in value:
                self.errors.append('Nonlocal or unsupported static HTML resource.')
            elif url.path:
                target = (self.root / url.path.lstrip('/')).resolve()
                if not target.is_relative_to(self.root) or not target.is_file():
                    self.errors.append('Missing or unsafe static HTML resource.')

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_script = False

    def handle_data(self, data):
        if self.in_script and data.strip():
            self.errors.append('Inline executable script content in packaged HTML.')


def check_release(root):
    root = root.resolve()
    manifest_path = root / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    errors = []
    if manifest.get('manifest_version') != 3:
        errors.append('Manifest must be MV3.')
    if sorted(manifest.get('permissions', [])) != ['contextMenus', 'storage']:
        errors.append('Unexpected required permissions.')
    if manifest.get('incognito') != 'not_allowed':
        errors.append('Incognito must be disabled for this release.')
    if not isinstance(manifest.get('description'), str) or len(manifest['description']) > 132:
        errors.append('Manifest description is missing or exceeds 132 characters.')
    if not isinstance(manifest.get('version'), str) or not re.fullmatch(r'\d+(?:\.\d+){0,3}', manifest['version']):
        errors.append('Invalid extension version format.')
    for key in ('host_permissions', 'optional_host_permissions', 'optional_permissions',
                'content_scripts', 'externally_connectable', 'web_accessible_resources', 'devtools_page', 'sandbox', 'update_url'):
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
    entries = sorted(root.rglob('*'))
    files = [path for path in entries if path.is_file()]
    if any(path.is_symlink() or not path.resolve().is_relative_to(root) for path in entries):
        errors.append('Unexpected symbolic link or out-of-tree file in build.')
    allowed_root = {'manifest.json', 'background.js', 'popup.html', 'options.html', 'workspace.html'}
    for path in files:
        name = path.relative_to(root).as_posix()
        if name not in allowed_root and not re.fullmatch(r'(?:chunks/[^/]+\.js|assets/[^/]+\.css|icon/\d+\.png)', name):
            errors.append('Unexpected file in build: ' + name)
        if path.suffix == '.html' and not path.is_symlink() and path.resolve().is_relative_to(root):
            parser = PageAudit(root)
            parser.feed(path.read_text(encoding='utf-8'))
            parser.close()
            errors.extend(f'{name}: {error}' for error in parser.errors)
    icons = manifest.get('icons', {})
    if not isinstance(icons, dict) or not isinstance(icons.get('128'), str):
        errors.append('Missing 128px store icon.')
    else:
        icon = (root / icons['128']).resolve()
        if not icon.is_relative_to(root) or not icon.is_file():
            errors.append('Missing or unsafe store icon.')
        else:
            header = icon.read_bytes()[:24]
            if header[:8] != b'\x89PNG\r\n\x1a\n' or header[16:24] != b'\x00\x00\x00\x80\x00\x00\x00\x80':
                errors.append('Expected 128×128 PNG store icon.')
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
        'scope': 'Static manifest, entrypoint, resource, file allowlist and bundle inspection only; not a security certification or runtime benchmark.',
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
