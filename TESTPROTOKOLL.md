# Materialausleihe · Prüfprotokoll und Betrieb

**Stand 22. Dezember 2026.** Dieses Protokoll trennt Datenbank- und Containertests von der noch ausstehenden Abnahme mit echten Endgeräten. Alle Tests verwenden fiktive Daten. Keine Passwörter oder Backups im Repository speichern.

## Organisationsverwaltung am 22. Dezember 2026

Der lokale Gesamtlauf mit `npm test` bestand 49 Node-Tests, 125 Vitest-Tests und 19 Browserprüfungen (18 Demo-Szenarien und ein durchgehender Organisationsablauf). Die fünf zusätzlichen Python-Tests für Monitoring und Backup bestanden ebenfalls. Die [Testanleitung](README.md#tests-und-abnahme) beschreibt die einzelnen Befehle.

Die Tests prüfen die Organisationssuche, Mitgliedschaften, Rollen, die Bestätigung vor einer Rückgabe und den Schutz der Buchungshistorie bei der Löschung einzelner Geräte und Konten. Für ganze Organisationen prüfen sie den exakten Namen, die Sperre bei offenen Ausleihen sowie die endgültige Löschung der Historie nach Rückgabe. Andere Organisationen mit gleichlautenden Geräte-IDs bleiben erhalten. Für ein deaktiviertes Gerät verlangt die Reservationsmaske eine neue Auswahl. QR-Etiketten benötigen die Organisations-ID. Zwei gleichzeitig buchende Demo-Tabs können dasselbe Gerät nur einmal ausleihen. Das Szenario simuliert ein gemeinsames Demokonto. Die Abnahme mit getrennten Auth-Konten und einer echten Kamera steht weiterhin aus.

## Sicherheitskorrekturen am 18. Dezember 2026

Vor der Korrektur blieb der Geräteeditor nach dem Wechsel zum Test-Admin in einem zweiten Tab offen. Nach der Korrektur verschwanden Dialog und Entwurf. Die Passwortvergabe wurde mit simuliertem Supabase Auth geprüft. Eine echte Einladung bleibt im isolierten Projekt zu testen.

## Nachweise

| Prüfung | Erwartung | Nachweis und Ergebnis |
|---|---|---|
| App und Container | Tests und Build erfolgreich, /health liefert ok, Startseite enthält HTML | [Lauf auf main](https://github.com/DamianP9-01/Gruppe_6_BLJ_AI/actions/runs/50046494219) bestanden |
| Übernahme der Geräte | Alle fünf Testgeräte bleiben erhalten | 5 im Archiv, 5 im App-Schema, bestanden |
| Anonyme Zugriffe | book nicht ausführbar | Berechtigungsprüfung in PostgreSQL bestanden |
| Lernende | Eigene Ausleihe und Rückgabe erlaubt, Reservation und direkte Rollenänderung verweigert | Datenbanktest mit Rollback bestanden |
| Geschäftsstelle | Eigene Reservation erlaubt, Doppelbuchungen verweigert | Datenbanktest mit Rollback bestanden |
| Gesperrtes Profil | Kein Inventarzugriff | Datenbanktest bestanden |
| Temporäre Wiederherstellung | Original und Kopie der Geräte sind gleich | 5 von 5 Zeilen identisch, SQL-Transaktion zurückgerollt |
| Überwachung | Ausfall und langsame Antwort lösen Alarm aus, nächste gute Antwort hebt ihn auf | Lokaler Simulationstest bestanden |
| Backup-Schutz | Fehlende Konfiguration und falsche Prüfsumme stoppen den Vorgang | Lokaler Test bestanden |
| Isolierte Wiederherstellung | Alle vier Tabellen nach Export in zweiter Datenbank identisch | [INP Restore](https://github.com/DamianP9-01/Gruppe_6_BLJ_AI/actions/runs/50048440277) bestanden, nur synthetische Daten |
| Admin-Funktion | Aufruf durch Admin erfolgreich, durch student abgewiesen | Bereitstellung gesehen, End-to-End-Test offen |

## Nachprüfung am 17. Dezember 2026

Der [App- und Containerlauf](https://github.com/DamianP9-01/Gruppe_6_BLJ_AI/actions/runs/50048440144) und der [PostgreSQL-Test](https://github.com/DamianP9-01/Gruppe_6_BLJ_AI/actions/runs/50048440277) waren erfolgreich. Die PowerShell-Datei wurde auf Syntax geprüft. Eine geplante Windows-Aufgabe wurde dabei nicht installiert.

In Supabase wurden zwei temporäre Profile für Lernende und Geschäftsstelle ohne E-Mail-Versand verwendet. Vor dem Rollback waren zwei Ausleihvorgänge mit einer Rückgabe und eine Reservation im Test vorhanden. Nach dem Rollback ergab die Abfrage wieder ein Admin-Konto, fünf Geräte, null Ausleihen und null Reservationen. Die Anmeldeseite wurde dabei nicht getestet.

## Testbetrieb ohne Hosting

Die App-Tests in supabase/tests/access.sql benutzen temporäre Nutzer. Auf einem leeren Teststand ausführen. Die Datei setzt voraus, dass es keine anderen aktiven Ausleihen gibt. ROLLBACK verwirft die Testkonten. Die Tests ersetzen keinen realen Anmeldevorgang.

Der Workflow „INP Restore“ erzeugt einen lokalen PostgreSQL-Cluster auf dem Runner. Er verwendet das App-Schema und eine minimale Nachbildung von Auth mit fiktiven Identitäten. Das Skript exportiert profiles, devices, loans und reservations mit pg_dump und verifiziert das Archiv mit pg_restore und SHA-256. Es vergleicht nach dem Import sämtliche Zeilen und Spalten beider Testdatenbanken. Der Cluster wird anschliessend verworfen. Es gibt keine Verbindung zur Schul-Datenbank und keine veröffentlichten Dumps.

## Zeitpläne auf einem verwalteten Windows-Rechner

Voraussetzungen sind Python ab 3.11, passende PostgreSQL-Clientprogramme im PATH und zwei getrennte, geschützte Zielordner. Die Aufgaben laufen im Kontext des angemeldeten Kontos. Für Dauerbetrieb einen ständig verfügbaren Schulrechner oder ein freigegebenes Dienstkonto vorsehen. Zeitzone Europe/Zurich prüfen.

1. Nur geprüften Code aus einem festen Verzeichnis verwenden. Die Zielordner ausserhalb des Repos auf verschlüsseltem Speicher mit eingeschränkten Zugriffsrechten anlegen.
2. Für den Backup-Benutzer PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSFILE und PGSSLROOTCERT dauerhaft im Ausführungskonto konfigurieren. Host und Port des direkten Zugangs oder Session Poolers verwenden. TLS-Hostprüfung muss erfolgreich sein. Keine Schlüssel in Kommandozeile oder Git speichern.
3. Einmal manuell ausführen, Archiv prüfen und auf einem getrennten, leeren Testsystem wiederherstellen. Zuerst dieselbe Migration einspielen und die benötigten Auth-IDs und automatisch erstellten Profile abgleichen. Bei vorhandenen Profilen keinen direkten Import starten. Der Export enthält nur Anwendungsdaten. Auth, Storage, Funktionen, Einstellungen und Schema brauchen eigene Sicherungen. Keine echten Personendaten in öffentliche Testläufe übertragen.
4. Die Befehle ohne -Aktivieren zeigen nur die Vorschau. Erst nach erfolgreicher lokaler Probe -Aktivieren ergänzen. Bestehende Aufgaben werden nicht automatisch überschrieben.

~~~powershell
python inp_backup.py export D:\INP-Sicherung
python inp_backup.py verify D:\INP-Sicherung\ORDNERNAME\app.dump
.\inp_zeitplan.ps1 -Modus Backup -Ordner D:\INP-Sicherung
.\inp_zeitplan.ps1 -Modus Monitoring -Ordner D:\INP-Status -Origin https://app.example.org
~~~

**Backup** läuft täglich um 20 Uhr Ortszeit. Keine automatische Löschung. Sieben geprüfte Tagesstände nach Schulvorgabe aufbewahren, ältere erst nach erfolgreicher Kontrolle bereinigen. Fehler melden, wenn ein Lauf fehlschlägt oder die jüngste Sicherung älter als 26 Stunden ist. Prüfsummen erkennen Übertragungsfehler, bieten keinen Schutz gegen absichtliche Veränderungen.

**Monitoring** alle fünf Minuten von einer unabhängigen Maschine ausführen. Die Beispieldomain durch die echte HTTPS-Adresse ersetzen. Erwartet werden HTTP 200 und ok auf /health innerhalb von drei Sekunden. Nach zwei Problemen erzeugt das Skript ALARM und Exitcode 2, bei Erholung RECOVERED. Status und Verlauf stehen im Zielordner unter status.json und checks.jsonl. Für externe Meldungen den freigegebenen Alarmdienst an diese Ereignisse anbinden. Ohne Anbindung erfolgt kein Versand. Logs regelmässig rotieren.

## Organisationseinladungen am 23. Dezember 2026

Lokaler Arbeitsstand auf `1d16b36` mit [Migration 11](supabase/migrations/20261223075657_invitation_expiry.sql). PGlite, simulierte Auth und Mail, Chrome mit 375 Pixeln Breite. Der zweite vollständige Lauf von `npm test` bestand 50 Node-, 126 Vitest- und 19 Browsertests. Im ersten Lauf trat ein Timeout beim QR-Scanner auf und der neue Browsertest traf Name und Mailadresse zugleich. Der Selektor prüft jetzt den exakten Namen.

Geprüft wurden separate Listen, Rollenrechte, Ablauf, Quittierung, Rückzug, erneuter Versand, Versandfehler und der Schutz gegen veraltete Antworten. Vor dem Release im isolierten Testpostfach die Gültigkeitsdauer des Auth-Links und den erneuten Versand an ein unbestätigtes Konto prüfen.

## Offene Abnahme

| Test | Soll | Ist / Datum / Kürzel |
|---|---|---|
| Login, Einladung, Logout | Auth leitet auf freigegebene HTTPS-Origin zurück | offen |
| Admin und Rollen | Nur Admin kann Benutzer verwalten | offen |
| Kamera und QR-Code | Scan führt zum richtigen Gerät, keine Buchung allein durch Öffnen | offen |
| Zwei Handys gleichzeitig | Genau eine erfolgreiche Ausleihe | offen |
| Rückgabe | Gerät frei, Prüfung im Adminbereich möglich | offen |
| PWA | Auf Startbildschirm installieren, schliessen und erneut öffnen | offen |
| Überwachung | Alarm und Entwarnung erreichen die vereinbarte Stelle | offen |
| Wiederherstellung | Getrenntes Testziel, Übereinstimmung, Zeit und Freigabe dokumentiert | offen |
