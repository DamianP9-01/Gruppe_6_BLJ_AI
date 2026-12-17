"""Exportiert nur das Anwendungsschema. PGHOST, PGUSER und PGPASSFILE extern setzen."""
import os,subprocess,sys
from pathlib import Path
from datetime import datetime,timezone
for name in ('PGHOST','PGUSER','PGPASSFILE'):
    if not os.getenv(name):sys.exit(name+' fehlt')
dest=Path(sys.argv[1]).resolve()
if not dest.is_dir() or Path(__file__).resolve().parent in [dest,*dest.parents]:
    sys.exit('Externen, verschlüsselten Zielordner angeben')
os.environ['PGSSLMODE']='require'
os.environ['PGPORT']='5432'
os.umask(0o077)
out=dest/datetime.now(timezone.utc).strftime('ausleihe-%Y%m%dT%H%M%S.dump')
part=out.with_suffix('.partial')
with part.open('xb') as f:
    subprocess.run(['pg_dump','-w','-Fc','-n','public','-d','postgres'],stdout=f,check=True)
toc=subprocess.check_output(['pg_restore','-l',str(part)])
if b'TABLE DATA public devices ' not in toc:sys.exit('Gerätetabelle fehlt, Export prüfen')
part.rename(out)
print(out)
