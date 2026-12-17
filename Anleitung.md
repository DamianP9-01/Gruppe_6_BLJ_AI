# Materialausleihe · Anleitung für die Plattformentwicklung

**Stand** – Lokales Testprojekt. Die Testseite enthält weder Login noch Buchungsfunktion. Sie braucht keine Schlüssel. Nur erfundene Testdaten verwenden.

## 1. Test auf deinem Rechner

ZIP entpacken. Im Ordner mit package.json ein Terminal öffnen. Node.js 22 oder neuer und Git installieren, falls sie fehlen. Für die Testseite brauchst du keine npm-Pakete.

    node --version
    npm test
    npm start

Öffne http://localhost:3000/device/CAM-001 und klicke auf «Kamera testen». Erlaube den Zugriff und stoppe die Vorschau. Unter http://localhost:3000/health muss {"status":"ok"} erscheinen. Mit Strg+C beendest du den Server. Für das Handy später die HTTPS-Adresse verwenden.

## 2. GitHub vorbereiten

1. Prüfe mit der INA, welches Repository die App enthält und ob du Schreibrechte hast. Bei bestehendem Code einen eigenen Branch verwenden. Das Testprojekt in einen Unterordner inp-test legen und Railway vorübergehend auf diesen Root Directory setzen. Keine bestehende package.json überschreiben. Die Workflow-Datei gehört unter .github/workflows im Stammverzeichnis. Für den Unterordner den Testbefehl dort auf npm --prefix inp-test test ändern.
2. Nur bei einem komplett neuen, leeren privaten GitHub-Repository die folgenden Befehle im entpackten Ordner ausführen. TEAM und REPO ersetzen. Vor dem Commit die Liste kontrollieren. Keine Passwörter, Dumps oder .env-Dateien hinzufügen.

    ~~~bash
    git init -b main
    git add .
    git status
    git commit -m "Railway-Systemtest und INP-Dokumentation"
    git remote add origin https://github.com/TEAM/REPO.git
    git push -u origin main
    ~~~

3. Unter Actions den grünen Systemtest prüfen. Der Repo-Eigentümer gibt der [Railway-App](https://github.com/apps/railway-app) Zugriff nur auf das Projekt. CI testet den Code. Railway übernimmt das Deployment separat.

## 3. Supabase zuerst einrichten

1. [Dashboard](https://supabase.com/dashboard) öffnen. Bestehendes Teamprojekt prüfen oder New project im Free-Plan auswählen. Region ausdrücklich **Central Europe (Zurich), eu-central-2**. Fehlt Zürich, mit der Schule klären. Datenbankpasswort im freigegebenen Passwortmanager ablegen.
2. Unter Authentication bei den Anmeldeeinstellungen E-Mail mit Passwort aktivieren. «Allow new users to sign up» und anonyme Anmeldungen ausschalten. Passwortlänge und Zeichenklassen gemäss Teamentscheid serverseitig setzen und testen. Wenn eine Option im Tarif fehlt, mit der INA den serverseitigen Einladungs- und Passwortwechselprozess entsprechend absichern.
3. Nur im leeren Testprojekt nach Abgleich mit der INA im SQL Editor eine neue Abfrage öffnen, schema.sql einfügen und einmal ausführen. Bei Fehlern Transaktion zurückrollen und Ursache prüfen. Im Table Editor fünf Geräte und RLS auf allen vier Tabellen kontrollieren.
4. Unter Authentication → Users zwei Lernenden-Testkonten, ein Office- und ein Admin-Testkonto mit freigegebenen Testadressen anlegen. Keine ungefragten Einladungen versenden. Für jedes Konto die Users-ID kopieren und im Table Editor in profiles eine Zeile mit dieser UUID, active=true und Rolle learner, office oder admin anlegen. Ein Auth-Konto ohne Profil hat keinen Zugriff auf das Inventar.
5. Unter Connect bzw. Settings → API Keys die Projekt-URL und den Publishable Key ermitteln. Der Beispielname SUPABASE_ANON_KEY ist mit der INA abzugleichen. Niemals service_role, Secret Key oder Datenbankpasswort ins Frontend oder Repository übernehmen.

### Rechte und Übergabe an die INA

Gast und gesperrte Profile sehen keine Fachdaten. Aktive Lernende lesen Geräte, ihr Profil und eigene Ausleihen. Office liest zusätzlich eigene Reservationen. Admin liest alle vier Tabellen. Teste das über echte Testanmeldungen in der App. Der privilegierte SQL Editor bildet die Nutzerrechte nicht ab.

**Schreibzugriffe der App bleiben im Entwurf gesperrt.** Die INA muss vor dem Einsatz serverseitig geprüfte Vorgänge für Ausleihe, Rückgabe, Bestätigung, Reservation und Administration ergänzen. Die User-ID aus der verifizierten Anmeldung ableiten. Verfügbarkeit separat ohne fremde Nutzerdaten bereitstellen. Gleichzeitige Buchungen und überlappende Reservationen in einer Datenbanktransaktion behandeln. Annahme im Entwurf ist, dass ein Gerät bis zur Admin-Bestätigung blockiert bleibt. Das Team muss diese Regel bestätigen.

## 4. Railway und automatische Veröffentlichung

1. [Railway](https://railway.com/dashboard) mit GitHub verbinden. Trial-Guthaben prüfen. New Project → Deploy from GitHub repo → Team-Repo wählen. Nur die Testseite ohne vertrauliche Inhalte veröffentlichen. Unter Settings den richtigen Branch und Stammordner prüfen.
2. Der Testserver verwendet PORT von Railway und bindet an 0.0.0.0. Startbefehl ist npm start. Im Service unter Variables SUPABASE_URL und den vereinbarten öffentlichen Schlüssel für die spätere App hinterlegen. Die Testseite prüft ausschliesslich den Webserver.
3. Unter Settings → Networking → Generate Domain die HTTPS-Adresse erzeugen. Unter Authentication → URL Configuration in Supabase die endgültige Site URL und nur benötigte Redirect-URLs der App eintragen. Auf dem Handy /health und /device/CAM-001 testen.
4. Nach Freigabe die beiden INA über Project Settings → Members als Editor hinzufügen. Für den zweiten Test einen Text in index.html ändern, committen und auf den verbundenen Branch pushen. In GitHub Actions und Railway Deployments dieselbe Commit-ID prüfen. Bei «Needs approval» den Commit prüfen und freigeben. Falls verfügbar «Wait for CI» einschalten.
5. Bei Fehlern die erste Fehlermeldung im Build- oder Laufzeitlog prüfen. Kontrolliere Root Directory, Startbefehl, Variablennamen und PORT. Falls nötig das letzte funktionierende Deployment wiederherstellen. Beim Wechsel zur App Startbefehl, Tests, Root Directory und Healthcheck anpassen. Den Testserver aus dem Live-Betrieb nehmen.

## 5. QR-Codes

Die SVG-Dateien in test-ids enthalten nur die Geräte-ID. Die Testseite zeigt eine Kameravorschau, sie liest keine Codes. Für URL-Etiketten erst das Muster /device/ID mit der INA vereinbaren. Dann inventar.csv bearbeiten und in PowerShell im Projektordner ausführen. Die Beispieldomain ersetzen.

    py -m venv .venv
    .venv\Scripts\python.exe -m pip install reportlab
    .venv\Scripts\python.exe etiketten.py https://DEINE-DOMAIN.example

Eine Datei aus links öffnen und mit der Handykamera scannen. Geräte-ID und Zieladresse vergleichen. Erst dann drucken. Eine URL darf allein keine Ausleihe auslösen.

## 6. Monitoring

Railway → Metrics für CPU, RAM und Netzwerk. Deployments und Logs nach jedem Release prüfen. In Supabase Reports und Logs auf Datenbankgrösse, Auth-Fehler und abgelehnte Zugriffe achten. Keine Passwörter oder Tokens protokollieren.

Im freigegebenen externen Uptime-Dienst einen HTTPS-Monitor für die öffentliche URL mit /health anlegen. Vorschlag alle fünf Minuten, Status 200, Inhalt "ok". Eigenen Benachrichtigungskanal konfigurieren. Testalarm mit der Testfunktion auslösen. Im Protokoll Datum, Verfügbarkeit, Antwortzeit und Reaktion festhalten. Ein grüner Healthcheck sagt nichts über den Login aus. Diesen nach jedem Release separat testen.

## 7. Backup und Wiederherstellung

backup.py exportiert nur public. Es ist **keine vollständige Supabase-Sicherung**. Auth-Konten, Storage-Dateien und die Hilfsfunktion im privaten Schema sind nicht enthalten. schema.sql separat versionieren. Für einen echten Betrieb zusätzlich einen mit der Schule abgestimmten Wiederherstellungsplan für Auth, Storage und Rollen testen.

1. PostgreSQL-Client passend zur Serverversion installieren. pg_dump und pg_restore müssen im PATH sein. In Supabase → Connect die Angaben des Session Poolers auf Port 5432 ablesen. Eine zugriffsgeschützte Passwortdatei ausserhalb des Projekts für das ausführende Konto anlegen. Format laut [PostgreSQL](https://www.postgresql.org/docs/current/libpq-pgpass.html). Keine Zugangsdaten in Befehle oder Screenshots schreiben.
2. In PowerShell folgende Platzhalter anpassen. Der Zielordner muss auf einem verschlüsselten, nur für Berechtigte zugänglichen Speicher existieren.

    ~~~powershell
    $env:PGHOST="HOST-AUS-CONNECT"
    $env:PGUSER="BENUTZER-AUS-CONNECT"
    $env:PGPASSFILE="D:\Privat\pgpass.conf"
    py backup.py D:\Sicherungen
    ~~~

3. Archiveinträge mit pg_restore -l DATEI.dump prüfen. Für die Wiederherstellungsprobe eine getrennte, leere Supabase-Testinstanz verwenden. schema.sql dort ohne den abschliessenden INSERT-Block, aber mit commit ausführen. Bei Profilen müssen zuvor die passenden Auth-IDs im Testsystem vorhanden sein. Ohne diese nur die Testgeräte wiederherstellen. PGHOST, PGUSER und Passwortdatei ausdrücklich auf das Testziel umstellen und Ziel nochmals prüfen.

    ~~~powershell
    pg_restore --exit-on-error --single-transaction --data-only --table=devices --dbname=postgres DATEI.dump
    ~~~

4. Im Testprojekt mit SELECT count(*) FROM public.devices die Anzahl vergleichen. Zugriffsrechte erneut mit Testanmeldungen testen. Keine Wiederherstellung in die laufende Datenbank. Erst nach erfolgreicher Probe über die Windows-Aufgabenplanung täglich ausführen lassen. Dafür die Variablen für das Aufgabenkonto speichern, python.exe als Programm und die absoluten Pfade zu backup.py und Sicherungsordner als Argumente setzen. Fehler und Alter der letzten Sicherung kontrollieren. Aufbewahrungsfrist mit der Schule festlegen.

## 8. Abgabe

protokoll.csv mit tatsächlichen Ergebnissen ergänzen. Ins Arbeitsjournal gehören Datum, ausgeführter Schritt, Beleg, Problem und Lösung. Architektur des Zielsystems – Smartphone über HTTPS zu Railway, Anmeldung über Supabase Auth, Datenzugriff unter RLS auf PostgreSQL in Zürich. GitHub liefert den Code an Railway. Ein externer Monitor kontrolliert die Erreichbarkeit.

[Auftrag](https://ictbz.gitbook.io/blj-artificial-intelligence/projektarbeit/tools/ausleihtool) · [Railway](https://ictbz.gitbook.io/blj-artificial-intelligence/projektarbeit/deployment-railway) · [Monitoring](https://ictbz.gitbook.io/blj-artificial-intelligence/projektarbeit/monitoring) · [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Backups](https://supabase.com/docs/guides/platform/backups)
