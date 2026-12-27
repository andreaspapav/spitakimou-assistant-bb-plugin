"""Local GPG backups. Never prints credentials, passphrases or raw errors."""
import argparse
import getpass
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tarfile
import tempfile
from datetime import datetime, timezone


ROOT = Path(__file__).resolve().parent.parent


def run(args, **kwargs):
    return subprocess.run(args, check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, **kwargs).stdout


def digest(path):
    return hashlib.file_digest(path.open('rb'), 'sha256').hexdigest()


def passphrase(path):
    if path:
        from dotenv import dotenv_values
        value = dotenv_values(path).get('SPITAKIMOU_BACKUP_PASSPHRASE')
    else:
        value = getpass.getpass('Backup recovery passphrase: ')
    if not value or '\n' in value or '\r' in value:
        raise ValueError('Missing or invalid passphrase')
    return (value + '\n').encode()


def crypt(args, key):
    # stdin is an anonymous pipe; the passphrase never enters argv or the environment.
    with tempfile.TemporaryDirectory(prefix='spitakimou-gpg-') as home:
        run(['gpg', '--no-options', '--homedir', home, '--no-symkey-cache',
             '--batch', '--yes', '--pinentry-mode', 'loopback',
             '--passphrase-fd', '0', *args], input=key)


def snapshot_db(source, target):
    with sqlite3.connect(f'file:{source}?mode=ro', uri=True) as src:
        with sqlite3.connect(target) as dst:
            src.backup(dst)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['create', 'verify', 'restore'])
    parser.add_argument('--passphrase-file', type=Path)
    parser.add_argument('--backup-dir', type=Path, default=ROOT / 'backups')
    parser.add_argument('--archive', type=Path)
    parser.add_argument('--destination', type=Path)
    parser.add_argument('--bb-data', type=Path, default=Path.home() / '.bb')
    args = parser.parse_args()
    key = passphrase(args.passphrase_file)
    if args.mode == 'restore':
        if not args.archive or not args.destination or args.destination.exists():
            raise ValueError('Restore requires an archive and a NEW destination')
        with tempfile.TemporaryDirectory(prefix='spitakimou-restore-') as tmp:
            plain = Path(tmp) / 'runtime.tar.gz'
            crypt(['--output', str(plain), '--decrypt', str(args.archive)], key)
            args.destination.mkdir(mode=0o700, parents=True)
            with tarfile.open(plain) as tar:
                tar.extractall(args.destination, filter='data')
        print('Decrypted into the new destination. Live data was not replaced.')
        return
    args.backup_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    if args.mode == 'create':
        if run(['git', '-C', str(ROOT), 'status', '--porcelain', '--untracked-files=normal']).strip():
            raise ValueError('Commit reviewed source changes before backing up')
        bundle = args.backup_dir / f'source-{stamp}.bundle'
        run(['git', '-C', str(ROOT), 'bundle', 'create', str(bundle), '--all'])
        run(['git', '-C', str(ROOT), 'bundle', 'verify', str(bundle)])
        with tempfile.TemporaryDirectory(prefix='spitakimou-backup-') as tmp:
            stage = Path(tmp) / 'payload'
            stage.mkdir(mode=0o700)
            shutil.copytree(ROOT / 'business-ops', stage / 'business-ops',
                            ignore=shutil.ignore_patterns('.venv', '__pycache__', '*.pyc'))
            # Online snapshots of the publishing WAL and the ranking tracker, without copying live sidecars.
            for jobs in (Path('business-ops/content/publishing/jobs.sqlite'), Path('business-ops/seo_tracker.sqlite')):
                if (ROOT / jobs).exists():
                    (stage / jobs).unlink(missing_ok=True)
                    for suffix in ('-wal', '-shm', '-journal'):
                        Path(str(stage / jobs) + suffix).unlink(missing_ok=True)
                    snapshot_db(ROOT / jobs, stage / jobs)
            bb = stage / 'bb-state'
            bb.mkdir(mode=0o700)
            # SQLite online backup captures WAL consistently, without stopping BB.
            snapshot_db(args.bb_data / 'bb.db', bb / 'bb.db')
            snapshot_db(args.bb_data / 'plugins/automations/data.db', bb / 'automations.db')
            shutil.copytree(args.bb_data / 'plugins/automations/scripts', bb / 'automation-scripts')
            (bb / 'automations.json').write_bytes(run(['bb', 'automation', 'list', '--project', 'proj_personal', '--json']))
            (bb / 'content-automations.json').write_bytes(run(['bb', 'automation', 'list', '--project', 'proj_5x2rusdkjs', '--json']))
            manifest = {str(p.relative_to(stage)): digest(p) for p in stage.rglob('*') if p.is_file()}
            (stage / 'manifest.json').write_text(json.dumps(manifest, indent=2))
            plain = Path(tmp) / 'runtime.tar.gz'
            with tarfile.open(plain, 'w:gz') as tar:
                tar.add(stage, arcname='runtime')
            archive = args.backup_dir / f'runtime-{stamp}.tar.gz.gpg'
            crypt(['--cipher-algo', 'AES256', '--output', str(archive), '--symmetric', str(plain)], key)
            args.archive = archive
    else:
        if not args.archive:
            raise ValueError('Verify requires --archive')
        bundle = None
    with tempfile.TemporaryDirectory(prefix='spitakimou-verify-') as tmp:
        plain = Path(tmp) / 'runtime.tar.gz'
        crypt(['--output', str(plain), '--decrypt', str(args.archive)], key)
        with tarfile.open(plain) as tar:
            tar.extractall(tmp, filter='data')
        restored = Path(tmp) / 'runtime'
        manifest = json.loads((restored / 'manifest.json').read_text())
        for name, expected in manifest.items():
            if digest(restored / name) != expected:
                raise ValueError('Restored file did not match manifest')
        for db in [*(restored / 'bb-state').glob('*.db'), *(restored / 'business-ops/content/publishing').glob('*.sqlite'),
                   *(restored / 'business-ops').glob('seo_tracker.sqlite')]:
            with sqlite3.connect(db) as connection:
                if connection.execute('pragma integrity_check').fetchone()[0] != 'ok':
                    raise ValueError('Database integrity check failed')
        if bundle:
            clone = Path(tmp) / 'source'
            run(['git', 'clone', str(bundle), str(clone)])
            if run(['git', '-C', str(clone), 'rev-parse', 'HEAD']) != run(['git', '-C', str(ROOT), 'rev-parse', 'HEAD']):
                raise ValueError('Source restoration mismatch')
        receipt = {'archive': str(args.archive), 'sha256': digest(args.archive),
                   'verifiedAt': datetime.now(timezone.utc).isoformat(),
                   'runtimeFilesVerified': len(manifest), 'databaseIntegrity': 'ok',
                   'sourceBundle': str(bundle) if bundle else None,
                   'sourceRestoreVerified': bool(bundle), 'offMachineVerified': False}
        (args.backup_dir / f'verified-{stamp}.json').write_text(json.dumps(receipt, indent=2))
        print(json.dumps(receipt, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('Backup operation failed; sensitive error details withheld. Check inputs, disk space and passphrase.') from None
