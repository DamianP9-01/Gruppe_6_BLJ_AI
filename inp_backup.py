"""Data-only export for the application tables. Never uploads files."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

TABLES = ('organisations', 'profiles', 'memberships', 'devices', 'loans', 'reservations')

def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def verify(path):
    if digest(path) != path.with_suffix('.sha256').read_text().strip():
        raise ValueError('Prüfsumme stimmt nicht')
    listing = subprocess.check_output(['pg_restore', '--list', str(path)]).decode()
    for name in TABLES:
        if ' TABLE DATA public ' + name + ' ' not in listing:
            raise ValueError('Tabelle fehlt: ' + name)
    subprocess.run(['pg_restore', '--file', os.devnull, str(path)], check=True)

def backup(dest):
    dest = dest.resolve()
    if not dest.is_dir() or dest.is_relative_to(Path(__file__).resolve().parent):
        raise ValueError('Separaten, geschützten Ordner ausserhalb des Projekts verwenden')
    for key in ('PGHOST', 'PGDATABASE', 'PGUSER'):
        if not os.environ.get(key):
            raise ValueError(key + ' fehlt')
    if not (not os.getenv("PGHOSTADDR") and not os.getenv("PGSERVICE") and os.name == 'posix' and os.environ['PGHOST'].startswith('/')):
        for key in ('PGPASSFILE','PGSSLROOTCERT'):
            if not os.getenv(key) or not Path(os.environ[key]).is_file():
                raise ValueError(key + ' fehlt')
        os.environ['PGSSLMODE'] = 'verify-full'
    name = datetime.now(timezone.utc).strftime('material-%Y%m%dT%H%M%S%fZ')
    final = dest / name
    with tempfile.TemporaryDirectory(dir=dest, prefix='.tmp-') as tmp:
        path = Path(tmp) / 'app.dump'
        args = ['pg_dump','--no-password','--format=custom','--data-only','--strict-names']
        args.extend('--table=public.' + t for t in TABLES)
        subprocess.run([*args, '--file', str(path)], check=True, timeout=1800)
        path.with_suffix('.sha256').write_text(digest(path) + '\n')
        verify(path)
        Path(tmp).rename(final)
    print(final / 'app.dump')

if __name__ == '__main__':
    os.umask(0o077)
    if len(sys.argv) != 3 or sys.argv[1] not in ('export','verify'):
        sys.exit('python inp_backup.py export ZIELORDNER | verify ARCHIVDATEI')
    (backup if sys.argv[1]=='export' else verify)(Path(sys.argv[2]))
