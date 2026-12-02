import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from check_release import check_release
from package_release import package
from select_export import read_export, select


class ExportSelectionTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.entries = [{'title': 'One', 'mapping': {'first': {'message': None}}},
                        {'title': 'Two', 'messages': [{'role': 'user', 'content': 'chosen'}]}]

    def test_local_json_selection_and_no_overwrite(self):
        path = self.root / 'export.json'
        path.write_text(json.dumps(self.entries))
        out = self.root / 'selected.json'
        select(read_export(path), 1, out)
        self.assertEqual(json.loads(out.read_text()), self.entries[1])
        self.assertNotIn('One', out.read_text())
        self.assertEqual(out.stat().st_mode & 0o077, 0)
        with self.assertRaises(FileExistsError):
            select(self.entries, 0, out)

    def test_zip_only_reads_conversation_member(self):
        path = self.root / 'export.zip'
        with zipfile.ZipFile(path, 'w') as z:
            z.writestr('conversations.json', json.dumps(self.entries))
            z.writestr('account.json', 'private')
            z.writestr('../outside.txt', 'not extracted')
        self.assertEqual(read_export(path), self.entries)
        self.assertEqual(list(self.root.iterdir()), [path])

    def test_split_archive_requires_explicit_member(self):
        path = self.root / 'split.zip'
        with zipfile.ZipFile(path, 'w') as z:
            z.writestr('conversations-1.json', json.dumps(self.entries[:1]))
            z.writestr('conversations-2.json', json.dumps(self.entries[1:]))
        with self.assertRaises(ValueError):
            read_export(path)
        self.assertEqual(read_export(path, 'conversations-2.json'), self.entries[1:])
        with self.assertRaises(ValueError):
            read_export(path, 'account.json')

    def test_invalid_formats_indices_and_output(self):
        path = self.root / 'bad.json'
        path.write_text('[{"role":"user","content":"not an envelope"}]')
        with self.assertRaises(ValueError):
            read_export(path)
        with self.assertRaises(ValueError):
            select(self.entries, -1, self.root / 'negative.json')
        with self.assertRaises(ValueError):
            select(self.entries, 1, self.root / 'wrong.txt')

    def test_rejects_oversized_selected_conversation(self):
        with self.assertRaises(ValueError):
            select([{'messages': [{'content': 'x' * (8 * 1024 * 1024)}]}], 0, self.root / 'large.json')
        self.assertFalse((self.root / 'large.json').exists())


class ReleaseToolsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / 'build'
        self.root.mkdir()
        manifest = {'manifest_version': 3, 'name': 'ContextOS', 'version': '0.1.0', 'description': 'Local continuity',
                    'permissions': ['storage', 'contextMenus'], 'incognito': 'not_allowed',
                    'content_security_policy': {'extension_pages': "script-src 'self'; object-src 'self';"},
                    'background': {'service_worker': 'background.js'}, 'action': {'default_popup': 'popup.html'},
                    'options_ui': {'page': 'options.html'}, 'icons': {'128': 'icon/128.png'}}
        (self.root / 'manifest.json').write_text(json.dumps(manifest))
        (self.root / 'background.js').write_text('// fixture')
        for name in ('popup.html', 'options.html', 'workspace.html'):
            (self.root / name).write_text('<html><script type="module" src="/background.js"></script></html>')
        (self.root / 'icon').mkdir()
        # Header-only fixture exercises dimensions, not PNG decoding.
        (self.root / 'icon/128.png').write_bytes(b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x80\x00\x00\x00\x80')

    def test_good_build_deterministic_package(self):
        self.assertTrue(check_release(self.root)['manifest_checks_passed'])
        a = package(self.root, self.root.parent / 'a.zip')
        b = package(self.root, self.root.parent / 'b.zip')
        self.assertEqual(a['zip_sha256'], b['zip_sha256'])
        with zipfile.ZipFile(self.root.parent / 'a.zip') as z:
            self.assertIn('manifest.json', z.namelist())
            self.assertIsNone(z.testzip())
        with self.assertRaises(FileExistsError):
            package(self.root, self.root.parent / 'a.zip')

    def test_rejects_unexpected_data_and_remote_script(self):
        (self.root / 'private.json').write_text('{}')
        (self.root / 'popup.html').write_text('<script src="https://example.invalid/x.js"></script>')
        report = check_release(self.root)
        self.assertFalse(report['manifest_checks_passed'])
        self.assertTrue(any('Unexpected file' in e for e in report['errors']))
        self.assertTrue(any('Nonlocal' in e for e in report['errors']))
        with self.assertRaises(ValueError):
            package(self.root, self.root.parent / 'bad.zip')

    def test_rejects_permission_expansion(self):
        p = self.root / 'manifest.json'
        manifest = json.loads(p.read_text())
        manifest['host_permissions'] = ['<all_urls>']
        p.write_text(json.dumps(manifest))
        self.assertFalse(check_release(self.root)['manifest_checks_passed'])

    def test_rejects_inline_script_and_symlink(self):
        (self.root / 'popup.html').write_text('<script>alert(1)</script>')
        os.symlink(self.root / 'background.js', self.root / 'extra.js')
        report = check_release(self.root)
        self.assertTrue(any('Inline' in e for e in report['errors']))
        self.assertTrue(any('symbolic link' in e for e in report['errors']))

    def test_rejects_output_inside_build(self):
        with self.assertRaises(ValueError):
            package(self.root, self.root / 'release.zip')


if __name__ == '__main__':
    unittest.main()
