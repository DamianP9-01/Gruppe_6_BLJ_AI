# Repository Guidelines

> **[Organisationen und Rollen](ORGANISATIONEN.md)** · Lokale Entwicklung nur mit Beispieldaten oder dem Testprojekt `elqypmufcmpcjtubzrgf`. Den abgeschlossenen Import nicht wiederholen. Neue QR-Links benötigen eine Organisationskennung. Für die neue Organisationsverwaltung gilt die zusätzliche Migration `20261222183240_organisation_management.sql`. Nur Developer dürfen nach exakter Namensbestätigung eine Organisation einschliesslich Geräten, Mitgliedschaften und Buchungshistorie löschen. Offene Ausleihen sperren diese Aktion. Einzelne Geräte und Konten mit Buchungen bleiben geschützt. Mit der Migration `20261222185312_membership_roles.sql` ändern Admins die Rollen Lernende und Geschäftsstelle innerhalb ihrer Organisation. Nur Developer dürfen Admin-Rechte vergeben oder entziehen.

## Einstieg

Die Materialausleihe ist eine mobile React-PWA für das Basislehrjahr Mediamatik. Arbeite im Git-Stammverzeichnis mit `package.json` (ursprünglich `KI-Woche/dev`). Prüfe zuerst `git status -sb` und `git log -3 --oneline`. Bewahre lokale Änderungen. [README.md](README.md) enthält Einrichtung und Abnahmetests.

## Vor Änderungen das Ziel bestimmen

- `apps/production/` startet die echte App. `npm run dev:production` und `npm run build:production` verlangen die Supabase-Konfiguration und `VITE_DEMO=false`. Das Dockerfile wählt für `Gruppe_6_BLJ_AI` dieses Ziel.
- `apps/demo/` startet die Vorführdemo samt Präsentationslink. `npm run dev:demo` nutzt Port 5175 ohne Supabase. In der Demo sind nur Lernende, Geschäftsstelle und Admin verfügbar. Keine Developer freischalten, auch nicht aus älteren Browserdaten. `src/demo.ts` enthält auch Logik für Testkonten der echten App.
- `apps/landing/` enthält Startseite, Texte, Film und Kurzanleitung. `npm run dev:landing` nutzt Port 5174.
- `src/` und `public/` werden von App und Demo geteilt. Änderungen dort für beide prüfen. Die Landingpage importiert Logo und Kamerabild aus `public/`.
- Ein Git-Branch umfasst alle Ordner. Vor einem Push Zielbranch und Commits prüfen. Jeder Push auf `main` startet [alle drei Railway-Deployments](PRAESENTATION.md#auf-railway-veröffentlichen). Keine zusätzlichen manuellen Uploads im Normalbetrieb.

## Projektstand und nächste Aufgaben

Für Organisationen sind alle Migrationen bis [delete_organisation_history](supabase/migrations/20261222204946_delete_organisation_history.sql) und die zugehörige Edge Function `admin` erforderlich. Das Developer-Konto besteht bereits. Registrierung per Einladung. Keine erneute Ersteinrichtung durchführen.

1. **Migrationsstand** – Tabellen, Funktionen, Trigger, Indizes und RLS wurden am 17.12.2026 mit [der Basismigration](supabase/migrations/20261217000100_material.sql) abgeglichen. Die Basis ist als angewendet registriert. Die Migration [delete_unused_accounts](supabase/migrations/20261217151108_delete_unused_accounts.sql) ist aktiv. Vor weiteren Änderungen die Migrationshistorie prüfen.
2. **Abnahme** mit getrennten regulären Konten in einem isolierten Testprojekt durchführen. Bei gleichzeitiger Ausleihe darf genau eine Buchung gelingen. Einladung, Passwortvergabe, Sperre, Reservation und Rückgabekontrolle prüfen. Die [Testkonten für Vorführungen](README.md#developer-und-testkonten) arbeiten nur mit Beispieldaten im Browser.
3. **[Railway-Website](https://gruppe6bljai-production.up.railway.app)** auf iOS und Android prüfen. Kamera, Installation und Offline-Start testen. Erst nach Bestätigung der endgültigen Domain Etiketten drucken. `origin/inp-plattform` ist ein separater Prototyp mit abweichendem Schema.

## Lokal starten

**Landingpage und Vorführdemo** – Lies zuerst [PRAESENTATION.md](PRAESENTATION.md). Starte die Landingpage mit `npm run dev:landing`, die separate Demo mit `npm run build:demo` und danach `npm run preview:demo`. Die folgenden Schritte zur App-Konfiguration sind dafür überflüssig. Bestehende `.env.local` erhalten. Texte, Medien und Ziele in `apps/landing/content.ts` pflegen. Der Demo-Link auf der lokalen Landingpage öffnet die veröffentlichte Demo und setzt deren Beispieldaten im Browser zurück. Die drei Dienste beziehen denselben GitHub-Stand und bauen getrennt.

- Node.js 22.18+ (empfohlen 24 LTS), `npm ci`, dann `npm run dev`. In PowerShell funktioniert auch `npm.cmd`.
- **Demo:** Nur bei fehlender `.env.local` die `.env.example` kopieren. Mit `VITE_DEMO=true` Gerät `CAM-001` testen und über den Avatar die Rolle wechseln. Alle Tabs desselben Ursprungs teilen den Demostand. `Demo.html` ist eine separate Momentaufnahme.
- **Echte Daten:** Bestehende `.env.local` erhalten. Auf neuen Rechnern [README Schritt 4](README.md#4-frontend-verbinden) befolgen. `VITE_DEMO=false`, `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` setzen. Vite neu starten. Projekt-ID vor Schreibzugriffen prüfen (`stjuchszfovtijydqmqk`).
- Supabase-Skills bei Bedarf mit `npx skills install --frozen-lockfile` wiederherstellen. MCP-Anmeldung pro Rechner mit `codex mcp list` prüfen. Sie ersetzt keine App-Anmeldung.

## Code und Regeln

- `src/main.tsx` steuert Navigation und Sitzung, `src/ui.tsx` Scanner und Etiketten, `src/manage.tsx` Reservationen und Administration. Geräte-Links wie `/?org=UUID&geraet=CAM-001` müssen die Anmeldung überstehen.
- Eine Organisationsmitgliedschaft wird erst mit der Annahme aktiv. Bei Annahme, Ablehnung und Verwaltung immer die unveränderte Ablaufzeit der Einladung mitgeben.
- Die Passwortvergabe läuft über `openInvitation` in `src/api.ts` mit einer getrennten Supabase-Sitzung. URL-Hinweise allein genügen nie. Bei Kontowechsel alle Dialoge und Entwürfe der alten Sitzung verwerfen. Bei der Abnahme eine echte Einladung im isolierten Projekt prüfen.
- `src/api.ts` lädt `inventory`, bucht über `book` und sendet Admin-Aktionen an `supabase/functions/admin/index.ts`. Halte `src/model.ts`, `src/demo.ts` und PostgreSQL synchron. Neue Änderungen als eigene Migrationen unter `supabase/migrations/` ablegen.
- Neue Gerätekategorien in `src/model.ts` unter `kinds` mit passendem Standardbild in `public/devices/<kind>.webp` pflegen. Für `tripod` gilt das ursprüngliche `public/tripod.svg`. Nur `other` ist auf bestehende Geräte beschränkt.
- Geräte nur über die Admin-Funktion nach Bestätigung von Name und ID löschen. Die Fremdschlüssel von Ausleihen und Reservationen schützen die gesamte Historie. Geräte mit Buchungen nur deaktivieren.
- Nur `office` und `admin` reservieren. Im Intervall `[Start, Ende)` darf nur die reservierende Person ausleihen. Die nächste Reservation setzt die Frist. Keine automatische Rückgabe. Beide Rückgabewege beenden die eigene Ausleihe sofort, auch bei deaktivierten Geräten. Die spätere Kontrolle betrifft nur diese Ausleihe.
- RLS, Gerätesperren und Datenbankregeln gegen Doppelbuchungen erhalten. Bei `verify_jwt=false` muss die Admin-Funktion selbst Token, Rolle und Sperrstatus prüfen. Nur statische Dateien cachen. Offline keine Buchungen.
- Konten nur über die Admin-Funktion und Supabase Auth löschen. Das eigene Konto und die Historie von Ausleihen, Reservationen und Kontrollen schützen. Nur das Profil darf bei der Kontolöschung automatisch mitgelöscht werden.
- Developer sind Admins mit `is_developer=true`. Nur Developer dürfen Developer einladen und Testkonten anlegen. `is_test=true` schliesst Zugriff auf Echtdaten und produktive Aktionen auch für Test-Admins aus. Nur generierte Anmeldeadressen unter `@demo.example.test` direkt bestätigen.
- Schweizer Standarddeutsch, striktes TypeScript, zwei Leerzeichen, einfache Anführungszeichen, keine abschliessenden Semikolons. Komponenten in PascalCase, Funktionen in camelCase. Designvariablen in `src/style.css`, Bilder in `public/`.

## Tests und Übergabe

- `npm test` führt `npm run test:unit` und `npm run test:e2e` nacheinander aus. Die Unit-Suite führt die Node-Tests in `tests/*.test.mjs` sowie Vitest in `tests/unit/` aus. Supabase bleibt simuliert. React-Tests verwenden jsdom mit der Zeitzone `Europe/Zurich`. `npm run build` prüft Typen, erstellt `dist/` und generiert den Service Worker. `npm run preview` dient der manuellen Prüfung.
- `npm run test:e2e` startet die Demo und die Organisationsverwaltung in installiertem Chrome. Beide Tests bauen isoliert in `.cache/` auf freien Ports. Einzelaufrufe über `npm run test:browser` und `npm run test:organisations`. [SQL-Zugriffstests](supabase/tests/access.sql) nur in einer isolierten Testdatenbank ausführen.
- Railway baut `main` automatisch für `romantic-spontaneity` → `production` → `Gruppe_6_BLJ_AI`, `material-demo` und `material-landing`. Nur `Gruppe_6_BLJ_AI` benötigt Supabase. Bei Konfigurationsfehlern der echten App die drei öffentlichen [Build-Variablen](README.md#4-frontend-verbinden) im Service prüfen und neu bauen. Keine Zugangsdaten, lokalen Umgebungsdateien oder persönlichen Kontodaten einchecken.
- Die [Admin-Funktion](README.md#3-geschützte-admin-funktion) separat in Supabase deployen. Die Produktions-App und der Einladungsversand sind an die Railway-Adresse gebunden. Bei Domainwechsel die erste HTTPS-Adresse in `APP_ORIGIN`, Auth Site URL und Weiterleitung `/?einladung=1` abgleichen.
- Kurze imperative Commit-Titel verwenden. In PRs Tests, offene Punkte, Migrationen und bei UI-Änderungen mobile Screenshots angeben. Diesen Stand bei relevanten Änderungen aktualisieren.
