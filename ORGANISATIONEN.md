# Organisationen in der Materialausleihe

Der Branch `codex/organisationen` basiert auf `origin/main` bei `47beeda`. Er braucht ein separates Supabase-Projekt. Die Produktionsadresse ist in diesem Branch für App und Admin-Funktion gesperrt. Keine Migration aus diesem Branch auf Produktion anwenden und nicht auf `main` veröffentlichen.

## Lokal ohne Passwort testen

Im Arbeitsverzeichnis des Feature-Branches `npm run dev:organisationen` starten und [die lokale Testversion](http://127.0.0.1:5176/) öffnen. Der Server verwendet die PostgreSQL-Migrationen mit Beispieldaten im Arbeitsspeicher. Anmeldung und Mailversand sind simuliert. Beide Supabase-Projekte bleiben unberührt. Beim Neustart des Servers beginnt der Test wieder mit den Beispieldaten. Für eine zweite unabhängige Instanz lässt sich vor dem Start die Umgebungsvariable `LOCAL_ORG_PORT` setzen, zum Beispiel auf `5177`.

Oben das Konto wechseln. Anika ist in Mediamatik Admin und in Informatik Lernende. Beide Organisationen haben eine eigene Kamera mit der ID `CAM-001`. Neu eingeladene Personen erscheinen in der Kontoauswahl. Zum Annehmen oder Ablehnen einfach das Konto wechseln. Bitte nur erfundene Adressen verwenden.

## Stand des Testprojekts am 18.12.2026

[ausleihtool-organisationen](https://supabase.com/dashboard/project/elqypmufcmpcjtubzrgf) liegt in der separaten Supabase-Organisation «Test-Organistaions» in der Region `eu-central-2`. Alle sieben Migrationen und die Admin-Funktion Version 9 sind aktiv. Das lokale Arbeitsverzeichnis dieses Branches enthält die passende, von Git ignorierte `.env.local`. Start mit `npm run dev:production` auf http://localhost:5173.

**Import abgeschlossen.** Die einmalige MCP-Übernahme hat drei Profile, sieben Geräte, drei Ausleihen und zwei Reservationen vollständig abgeglichen. Ein reguläres Konto ist der ersten Organisation zugeordnet. Das Developer-Konto hat automatisch Zugriff. Das Testkonto bleibt auf Beispieldaten beschränkt. Die private Zwischentabelle wurde entfernt. Die Ersteinrichtung und den Import nicht wiederholen.

**Anmeldung und Versand.** Die kopierten Auth-Identitäten sind unbestätigt und haben keine übernommenen Passwörter. Der [Registrierungsschutz im Testprojekt](supabase/tests/registration-guard.sql) prüft beim Abschluss der Auth-Transaktion, ob eine Einladung oder ein bestätigtes Testkonto vorliegt. Für die drei kopierten Identitäten, die vor Aktivierung dieser Regel angelegt wurden, muss der Zugang separat über das Testpostfach eingerichtet werden. Keine produktiven Passwörter verwenden. Ein SMTP-Testserver ist noch nicht eingerichtet. Die Admin-Funktion blockiert daher E-Mail-Einladungen an neue Adressen. Einladungen an bestehende Konten funktionieren innerhalb der App. Die SMTP-Sperre betrifft nur die Admin-Funktion. Bis zur Konfiguration keine Auth-E-Mails über das Dashboard auslösen.

**Geprüft.** Die SQL-Zugriffstests und ein zurückgerollter Organisationswechsel mit Einladung, Sperrregeln, automatischer Stornierung und Admin-Rückgabe wurden im Ziel geprüft. Zwei temporäre Konten haben Einladungslinks über die Auth-API ohne Mailversand bestätigt und Passwörter gesetzt. Zwei gleichzeitige Ausleihen desselben Geräts ergaben genau eine aktive Buchung (HTTP 204 und 400). Alle QA-Daten wurden entfernt. Anonyme Aufrufe der Admin-Funktion und des Inventars lieferten HTTP 401. Die drei bereitgestellten Funktionsdateien stimmen mit Git überein.

## Erweiterung für die Organisationsverwaltung

Für eine bestehende Testinstallation nach den sieben bisherigen Migrationen zuerst die [Organisationsverwaltung](supabase/migrations/20261222183240_organisation_management.sql), danach die [Mitgliederrollen](supabase/migrations/20261222185312_membership_roles.sql) und die aktualisierte Funktion `admin` bereitstellen. Den Datenimport nicht wiederholen. Bereits angewendete Migrationen überspringen. Die lokale Testversion lädt beim Start alle Migrationen automatisch.

## Bedienung

- **Konto → Organisation wechseln** zeigt die aktive Organisation zuerst und die jeweilige Rolle direkt beim Namen. Bei mehr als fünf Organisationen lässt sich nach Namen suchen.
- Developer öffnen **Organisationen verwalten** über das Kontomenü oder das Admin-Dashboard. **Neue Organisation** erstellt die Organisation und wechselt direkt zu ihrem Bestand. **Mitglieder** öffnet die Konten der gewählten Organisation. Über **Alle Konten** können Developer bestehende Personen als Admin einladen.
- Unter **Admin → Konten** die neue **Rolle** am Mitglied auswählen und **Speichern** drücken. Admins wechseln zwischen Lernende und Geschäftsstelle. Nur Developer können zusätzlich Admin-Rechte vergeben oder entziehen. Das eigene Konto und die globale Developer-Rolle sind von der Auswahl ausgenommen. Andere Organisationen, laufende Ausleihen, Reservationen und Sperren bleiben unverändert.
- **Organisation löschen** ist ausschliesslich für Developer verfügbar. Prüfe die Anzahl der Geräte, Mitgliedschaften und offenen Einladungen und gib den Organisationsnamen ein. Alle diese Einträge werden mit der Organisation endgültig entfernt. Benutzerkonten bleiben bestehen. Auch abgeschlossene Ausleihen und stornierte Reservationen verhindern die Löschung. Bei geänderter Geräteanzahl bricht die Datenbank die gesamte Aktion ab. Nach dem Löschen der aktiven Organisation wählt die App die nächste verfügbare Organisation in alphabetischer Reihenfolge. Wenn keine übrig ist, können Developer direkt eine neue erstellen.
- Admins wählen beim Einladen eine Organisation, in der sie selbst Admin sind. Sie vergeben die Rolle Lernende oder Geschäftsstelle. Bestehende Konten erhalten die Einladung direkt in der App. Neue Konten legen über die E-Mail zuerst ein Passwort fest. Zugriff gibt es erst nach Annahme.
- Beim Wechsel lädt die App Geräte, Reservationen und Rechte neu. Die letzte Auswahl wird pro Konto gespeichert. Ein QR-Link hat Vorrang. Ohne Berechtigung öffnet er kein Gerät. Jede Organisation kann beispielsweise eine eigene `CAM-001` führen.
- **Sperren** und **Entfernen** gelten für die ausgewählte Organisation. Dabei werden offene Reservationen dieser Person storniert. Ein Admin erfasst die tatsächliche Rückgabe unter **Ausleihen** und bestätigt die Kontrolle separat. Nur Developer sperren oder löschen ganze Konten. Die bisherige Historie verhindert eine Löschung.
- Alle Etiketten über **Bestand → QR-Code** neu erzeugen. Der Link enthält `org` und `geraet`. Alte Links öffnen kein Gerät. Erst nach Freigabe der endgültigen Domain drucken.

## Ersteinrichtung eines weiteren leeren Testprojekts

1. Ein leeres, zugriffsbeschränktes Projekt für diesen Branch anlegen. Projekt-ID mit dem Ziel der Migrationen abgleichen. Die ID `stjuchszfovtijydqmqk` ist ausschliesslich die Quelle. Keine bestehende Projektverknüpfung oder lokale Entwicklungsumgebung übernehmen.
2. Öffentliche Registrierung deaktivieren. Auth-Weiterleitung und `APP_ORIGIN` auf die Test-App begrenzen. Eigenen SMTP-Testserver ohne externe Zustellung verwenden und die Zustellung mit einer Testadresse prüfen. Erst dann `TEST_SMTP_SINK=configured` für die Edge Function setzen. Diese Variable bestätigt die Konfiguration und richtet keinen Mailserver ein.
3. Im leeren Ziel die Migrationen unter `supabase/migrations` in Zeitfolge bis `20261222185312_membership_roles.sql` anwenden und die Versionen prüfen. Nur im Ziel die aktualisierte Edge Function `admin` bereitstellen. Bei deaktivierter Gateway-Prüfung prüft die Funktion weiterhin das Token selbst.
4. Einmalige Übernahme mit `node scripts/copy-organisations.mjs`. Der Prozess erwartet `TEST_PROJECT_REF`, `TEST_DATABASE_PASSWORD`, `TEST_SECRET_KEY`, `SOURCE_DATABASE_PASSWORD` und `TEST_SMTP_SINK=configured` in der privaten Prozessumgebung. Keine Geheimnisse in Vite-Variablen, Git oder Chat eintragen. Das Skript benötigt direkte TLS-Verbindungen zu beiden Datenbanken. Es vergleicht die Migrationshistorien und liest die vier Fachtabellen der Quelle in einer einzigen schreibgeschützten Transaktion. Es schreibt keine Exportdatei.
5. Das Skript erstellt über die Auth-Admin-API unbestätigte Zielidentitäten mit den bisherigen IDs und E-Mail-Adressen. Es kopiert keine Passwörter, Tokens oder Sitzungen. Namen, Rollen, Sperren und Buchungen werden übernommen. Die Fachdaten werden vor dem Commit vollständig abgeglichen. Bei Abbruch können bereits angelegte Auth-Identitäten im Testprojekt verbleiben. Vor einem weiteren Versuch das Ziel prüfen. Für die Anmeldung im Testprojekt separate Zugangsdaten über das isolierte Postfach einrichten.
6. Nach der Übernahme den [Registrierungsschutz](supabase/tests/registration-guard.sql) nur im Zielprojekt installieren. Im neuen Arbeitsverzeichnis nur die öffentliche Zielkonfiguration für Vite setzen. `VITE_DEMO=false`, `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` müssen zum Testprojekt gehören. Mit `npm run dev:production` auf Port 5173 starten. Die separate Vorführdemo bleibt ohne Developer und arbeitet nur mit Browserdaten.

## Prüfung

- `npm test` testet React, API und die Admin-Funktion. PGlite führt die Migrationen, das Importverfahren mit Beispieldaten und `supabase/tests/access.sql` lokal aus.
- `npm run test:organisations` baut die echte Oberfläche mit einer Testadresse. Chrome nutzt lokale PostgreSQL-Regeln mit simuliertem Auth- und Edge-Transport. Das mobile Bildschirmfoto liegt unter `.cache/organisation-mobile.png`.
- Für den separaten Demo-Browsertest zuerst mit `VITE_DEMO=true` den Befehl `npm run build` ausführen, danach `npm run test:browser`.
- Im isolierten Supabase-Projekt mit getrennten Konten die Einladung samt Passwort, Annahme und Ablehnung, externe Mail-Sperre, Rollenwechsel, Sperre, Entfernung, Stornierung und Rückgabekontrolle prüfen. Zwei parallele Ausleihen desselben Geräts müssen genau einen Erfolg liefern. Gleichlautende IDs in verschiedenen Organisationen dürfen sich nicht blockieren.
