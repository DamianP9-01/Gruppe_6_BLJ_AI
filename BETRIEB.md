# Betrieb der Materialausleihe

Produktive Materialausleihe und getrennte Testumgebung

Für die separat betriebenen Railway-Services `material-landing` und `material-demo` gilt die [Betriebsanleitung für die Präsentation](PRAESENTATION.md#auf-railway-veröffentlichen). Beide laufen ohne eigene Datenbank.

## Was läuft?

Das Gruppenprojekt in Zürich führt Geräte und Buchungen pro [Organisation](ORGANISATIONEN.md). Der Produktivbestand wurde «Basislehrjahr Mediamatik» zugeordnet. Die interne Geräte-ID ist nur innerhalb einer Organisation eindeutig.

**Migrationsstand** – Für die Organisationsverwaltung alle Migrationen bis einschliesslich `20261223075657_invitation_expiry.sql` und die aktuelle Edge Function `admin` einsetzen. Nach dem Schemaabgleich wurde die Basismigration 20261217000100 als angewandt registriert. Die Migration 20261217151108 ermöglicht die Löschung von Konten ohne Buchungs- oder Kontrollhistorie. Vor weiteren Migrationen Projekt und Versionsliste mit `supabase migration list` prüfen. Neue, leere Testprojekte verwenden alle Migrationen in aufsteigender Reihenfolge. In der App heissen die Rollen student, office und admin. Die Rückgabe gibt das Gerät sofort frei. Die Admin-Kontrolle erfolgt anschliessend.

## Systemarchitektur

```mermaid
flowchart TD
    Git[GitHub] --> CI[Tests und Container-Build]
    Git -->|nach Freigabe| Web[Railway mit Caddy]
    Monitor[Externer Monitor] -->|GET /health| Web
    Handy[Smartphone] -->|HTTPS und PWA| Web
    Handy -->|Anmeldung| Auth[Supabase Auth]
    Handy -->|Buchungen| RPC[inventory und book]
    Handy -->|Verwaltung| Admin[Edge Function admin]
    Auth -->|Profil bei Registrierung| DB[(PostgreSQL Zürich)]
    RPC --> DB
    Admin --> DB
    DB -->|geplanter Export| Backup[Verschlüsselter Schulspeicher]
```

Railway, externe Überwachung, Admin-Funktion und automatisierte Sicherung sind geplante Schritte. Die Grafik beschreibt das Zielsystem.

## Arbeitsjournal und Prüfprotokoll

| Prüfung | Befund |
| --- | --- |
| Bestand vor Umstellung | 5 Geräte, 0 Konten, 0 Ausleihen und 0 Reservationen |
| Schemawechsel | 4 Tabellen archiviert, 5 Geräte übernommen |
| Datenbanktest aus supabase/tests/access.sql | Mit zusätzlicher Ergebniskontrolle vor ROLLBACK bestanden |
| Lernende | Eigene Daten sichtbar, direkte Rollenänderung und Reservation abgewiesen |
| Geschäftsstelle | Fremde Ausleihe verborgen, Doppelbuchung und Überschneidung abgewiesen |
| Rückgabe | Anschliessende Ausleihe durch anderes Testkonto erfolgreich |
| Gesperrtes Profil | Kein Gerätezugriff, inventory verweigert |
| Abschluss | 4 Tabellen mit RLS, 4 Policies, book für Gäste gesperrt, für angemeldete Rolle ausführbar |
| Nach Rollback | 0 Konten, 0 Ausleihen, 0 Reservationen, 5 Geräte und 5 archivierte Geräte |
| Noch offen | Echter Auth-Login, Admin-Funktion, Parallelzugriff mit zwei Handys, QR-Scan, PWA, Wiederherstellung, Alarm |

Die Tests liefen mit temporären Datenbankrollen. Sie prüfen keinen E-Mail-Versand und keinen Browserlogin. Der Admin der App ist eine eigene Rolle. Teamzugang zum Dashboard erzeugt kein App-Konto.

## Inbetriebnahme

**Umstellung auf Organisationseinladungen** – [Migration 11](supabase/migrations/20261223075657_invitation_expiry.sql), Edge Function `admin` und App gemeinsam bereitstellen. Zuerst die Migration anwenden. Bisherige Einladungen haben kein Versanddatum und erscheinen danach als abgelaufen. Bei Bedarf erneut senden. Angenommene Mitgliedschaften bleiben erhalten. Alte Clients müssen für die Annahme neu laden. Die Ablaufzeit der Organisationseinladung beträgt eine Stunde. Die separate Gültigkeit des Supabase-Mail-Links vor dem Release prüfen und im isolierten Projekt mit dem Testpostfach abgleichen.

1. Unter GitHub Actions den Lauf **App und Betrieb** des freigegebenen Commits prüfen. Der Workflow führt die App-Tests und einen Demo-Build aus. Danach prüft er im Container auf Port 4321 den Healthcheck, die Startseite sowie HSTS, CSP und X-Frame-Options. Caddy setzt HSTS für ein Jahr einschliesslich aller Subdomains der App. Die Platzhalter für den Container-Build sind keine Zugangsdaten.
2. Erst bei freigegebenem Railway-Zugang den gewünschten Branch und das Repository verbinden. Das Dockerfile baut mit Node 24. Caddy liefert dist aus und verwendet PORT. Der Dienst braucht keinen zusätzlichen Startbefehl. Ein bestehender Vercel-Entwurf bleibt unangetastet.
3. Vor dem Build VITE_DEMO=false, VITE_SUPABASE_URL und VITE_SUPABASE_PUBLISHABLE_KEY setzen. Werte aus dem richtigen Supabase-Projekt unter Connect beziehen. Keine privilegierten Schlüssel, Datenbankpasswörter oder Token ins Frontend, in Logs oder ins Repo aufnehmen. Nach Änderungen neu bauen.
4. HTTPS-Domain erzeugen. In Supabase Site URL und die benutzten Redirect-Pfade eintragen. APP_ORIGIN auf die exakte HTTPS-Origin setzen und die Funktion admin aus dem geprüften Code deployen. Mit einer freigegebenen Testadresse über Auth ein Konto anlegen und nur dessen bestätigte UUID für die erste Adminrolle verwenden. Keine Freigabe anhand eines frei editierbaren Namens.
5. Test mit zwei Geräten durchführen. Gerät gleichzeitig ausleihen, genau eine Buchung erwarten. Mit Office-Profil ein Zeitfenster reservieren, Überschneidung abweisen. Rückgabe und Gegenprüfung protokollieren. Kamera über HTTPS, Installation und Neustart der PWA testen.
6. Nach einem zweiten Commit die Commit-ID in Railway und GitHub abgleichen. Bei Fehlern letztes funktionierendes Web-Deployment wieder aktivieren. Datenbankänderungen werden dabei nicht rückgängig gemacht.

## Sicherheitsheader

Das Caddyfile legt die Content-Security-Policy für Railway und die lokale Vite-App fest. Bei einem Wechsel des Supabase-Projekts die HTTPS-Adresse in `connect-src` und im Containertest anpassen. Externe Gerätebilder sind gesperrt. Die App zeigt dafür das lokale Symbol des Gerätetyps. QR-Codes als Daten-URL bleiben erlaubt.

Der [Railway-Proxy](https://docs.railway.com/networking/edge-networking) ergänzt die Diagnoseheader auf dem Rückweg zum Browser. Der Caddy-Container in Railway kann sie dort nicht entfernen. Für eine eigene Domain kann ein **vor Railway** betriebener Caddy sie herausfiltern. Beispiel für diesen separaten Proxy mit einer Platzhalterdomain

```caddyfile
material.example.org {
    reverse_proxy https://gruppe6bljai-production.up.railway.app {
        header_up Host gruppe6bljai-production.up.railway.app
        header_down -X-Railway-Request-Id
        header_down -X-Hikari-Trace
        header_down -X-Railway-Edge
    }
}
```

Die direkte Railway-Adresse behält ihre Header. Vor einem Domainwechsel die Supabase-Weiterleitungen, `APP_ORIGIN` und QR-Etiketten gemäss README anpassen.

## Überwachung

Nach Freigabe der Domain einen externen HTTPS-Check alle fünf Minuten auf /health einrichten. Erwartet werden Status 200 und der Text ok. Nach zwei Ausfällen die verantwortliche INP-Person alarmieren. Das prüft nur Caddy. Login und Buchung zusätzlich nach Releases testen. Bei Störungen zuerst Deployment, Logs, CPU, RAM und Netzwerk in Railway prüfen, dann Supabase Reports und Logs. Zeitpunkt, Auswirkungen und Behebung protokollieren. Keine personenbezogenen Anfragedaten in öffentliche Fehlerberichte kopieren.

## Backup und Wiederherstellung

Vorschlag für den Pilotbetrieb nach Freigabe durch die Schule. Täglich um 20 Uhr Europe/Zurich auf einem verwalteten Rechner sichern. Sieben Tagesstände auf verschlüsseltem Schulspeicher getrennt vom Projekt halten. Fehlgeschlagene Läufe und Sicherungen älter als 26 Stunden melden. Monatlich eine Wiederherstellung in einem getrennten Testprojekt nachweisen. Zielwerte sind höchstens 24 Stunden Datenverlust und vier Stunden bis zur Wiederherstellung.

- Vor jeder Migration zusätzlich sichern. Schema und Funktionen aus der versionierten Migration aufbewahren. Der bisherige Export von public allein erfasst weder private noch Auth. Auch inp_archive in derselben Datenbank ersetzt keine unabhängige Sicherung.
- Mit passenden PostgreSQL-Clientprogrammen, verifizierter TLS-Verbindung und geschützter Passwortdatei arbeiten. Keine Passwörter auf der Befehlszeile. Nur auf dem geschützten Rechner ausführen. PGHOST, PGUSER, PGDATABASE und Serverzertifikat vorab für die Quelle konfigurieren.
- Beispiel für einen separaten Geräteexport mit synthetischen Daten in einem leeren, geschützten Zielordner. Für einen vollständigen Betrieb zusätzlich die Organisationen, Mitgliedschaften, Profile, Ausleihen, Reservationen und dazu passenden Auth-Identitäten mit dem freigegebenen Wiederherstellungsverfahren sichern. Auch die Admin-Funktion und die Konfiguration separat vorhalten.

```bash
pg_dump -w -Fc --data-only --table=public.devices --file=geraete.dump
pg_restore --list geraete.dump
```

Für die Probe eine leere, getrennte Zieldatenbank mit angewandter App-Migration vorbereiten. Vor dem Restore Zielhost und Datenbanknamen ausdrücklich prüfen. Niemals das laufende Projekt als Testziel wählen.

```bash
pg_restore --exit-on-error --single-transaction --data-only --dbname="$TEST_DATABASE" geraete.dump
```

Im isolierten Wiederherstellungsziel müssen die Organisationen mit den ursprünglichen UUIDs vor den Geräten vorhanden sein. Beim vollständigen Import in ein frisch migriertes, leeres Testziel die automatisch angelegte leere Organisation durch die gesicherte ersetzen. Danach IDs, Namen, Gerätetypen und Aktivstatus mit der Quelle vergleichen. Beim vollständigen Test zuerst Auth-Identitäten und die vom Trigger erzeugten Profile abgleichen. Erst dann abhängige Datensätze wiederherstellen. RLS, Login, Rollen und Buchung prüfen. Datum, Archiv, Ergebnis und Wiederherstellungszeit festhalten. Erst nach einer erfolgreichen Probe den geplanten Job aktivieren.
