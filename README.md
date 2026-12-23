# Gruppe_6_BLJ_AI_Projekt – Materialausleihe

> **[Organisationen und Rollen](ORGANISATIONEN.md)** · Die bisherige Ausleihe gehört zu «Basislehrjahr Mediamatik». Alle Geräte brauchen ein neues QR-Etikett mit Organisation. Für lokale Tests mit Beispieldaten genügt `npm run dev:organisationen`.

Die App verwaltet Geräte, Ausleihen und Reservationen pro Organisation. Alle Befehle in dieser Anleitung laufen im Stammverzeichnis des Git-Repositories, in dem `package.json` liegt. Die Web-App erwartet die Domainwurzel `/` und eine feste HTTPS-Adresse für die Geräteetiketten. Den aktuellen Projektstand und die nächsten Prüfungen findest du in [AGENTS.md](AGENTS.md).

## Wo ändere ich was?

| Website | Eigener Einstieg | Lokal starten | Build und Veröffentlichung |
| --- | --- | --- | --- |
| Produktive App mit Echtdaten | [apps/production](apps/production/) | `npm run dev:production` · 5173 | `npm run build:production` → `dist/` · Railway baut `main` automatisch |
| Vorführdemo mit Beispielen | [apps/demo](apps/demo/) | `npm run dev:demo` · 5175 | `npm run build:demo` · automatisch aus `main` auf `material-demo` |
| Landingpage mit Video und Bildern | [apps/landing](apps/landing/) | `npm run dev:landing` · 5174 | `npm run build:landing` · automatisch aus `main` auf `material-landing` |

Alle Befehle im Projektstamm ausführen. **Gemeinsam für App und Demo** sind [src/](src/) mit Oberfläche und Buchungsregeln sowie [public/](public/) mit PWA-Dateien und Gerätebildern. Die Landingpage verwendet daraus nur Logo und Kamerabild. Die produktive Datenbank und Admin-Funktion liegen in [supabase/](supabase/). Für Änderungen am Film genügt [apps/landing/content.ts](apps/landing/content.ts) zusammen mit den Medien im selben Teilprojekt.

Vor einem Push Branch und Änderungsauswahl mit `git status -sb` und `git diff --cached --stat` prüfen. Alle drei Ordner gehören zu **einem** Git-Repository. Auch aus einem Unterordner überträgt `git push` alle ausstehenden Commits des Branches. Ein Push auf `main` startet für alle drei Dienste getrennte [Railway-Deployments](PRAESENTATION.md#auf-railway-veröffentlichen). Änderungen auf anderen Branches bleiben bis zur Übernahme in `main` offline.

## Präsentation

[Landingpage](https://material-landing-production.up.railway.app/) · [Demo neu starten](https://material-demo-production.up.railway.app/?praesentation=1) · [Produktive App](https://gruppe6bljai-production.up.railway.app/)

Die [Anleitung für Landingpage und Demo](PRAESENTATION.md) führt vom frischen Klon über die Medienpflege und Abnahme bis zur automatischen Veröffentlichung auf Railway. Beide Seiten laufen ohne Supabase-Einrichtung und ohne Änderungen an `.env.local`.

Nach `npm ci` die Landingpage mit `npm run dev:landing` starten. Ihr Demo-Button und QR-Code führen auch lokal zur veröffentlichten Demo. Für einen eigenen lokalen Demostand in einem zweiten Terminal `npm run build:demo` und danach `npm run preview:demo` ausführen. [Lokale Demo neu starten](http://localhost:4174/?praesentation=1) setzt die Beispieldaten dieses Browserprofils auf Port 4174 zurück.

## Sofort ausprobieren

Wenn du das Repository geklont hast, starte die Demo mit Vite wie unten beschrieben. Falls die separate lokale Vorschau `Demo.html` vorliegt, kannst du sie direkt in Chrome oder Edge öffnen. Die Demo startet als Max mit einem ausgeliehenen MacBook. Über die Initialen oben rechts wechselst du das Konto oder meldest dich ab. Probiere unter «Scannen» die ID `CAM-001` aus.

Diese Vorschau ist eine Momentaufnahme für den lokalen Test ohne Paketinstallation. Sie verwendet lokal eingebettete React- und QR-Bibliotheken, die Systemschrift, manuelle ID-Eingabe und QR-Etiketten mit reiner ID. Kamera, verlinkte Etiketten, Inter, Installation und Supabase gehören zur Vite-App. Für Änderungen am Quellcode die folgenden Schritte verwenden. Die Vorschau gehört nicht in den Produktionsbuild.

## Vite lokal starten

Voraussetzungen sind Node.js ab 22.18 (empfohlen 24 LTS), npm und für die Installation Zugriff auf die npm-Registry. In PowerShell aus dem Stammverzeichnis des Repositories ausführen.

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm.cmd ci
npm.cmd run dev
```

Öffne die angezeigte Adresse, normalerweise http://localhost:5173. Die Kopie der Beispielkonfiguration startet mit `VITE_DEMO=true`. Eine vorhandene `.env.local` beibehalten. Falls dort bereits `VITE_DEMO=false` steht, arbeitet die App mit echten Daten. Für einen separaten Demo-Start unabhängig von der lokalen Konfiguration `npm.cmd run dev:demo` verwenden.

| Konto | Rolle | E-Mail |
| --- | --- | --- |
| Max Keller | Lernende | max@demo.test |
| Lea Meier | Geschäftsstelle | lea@demo.test |
| Anika Frei | Admin | anika@demo.test |

In der Vorführdemo ist Admin die höchste Rolle. Developer-Zugänge und die Erstellung von Testkonten sind der echten App vorbehalten.

Alle Demokonten haben das Testpasswort `Material2026Demo`. Auch im Demo-Adminbereich hinzugefügte Konten verwenden dieses Passwort. Der Demomodus versendet keine E-Mails. Alle Daten liegen im lokalen Browserspeicher und können dort geändert werden. Die Rolle wechselt auch in anderen Tabs desselben Ursprungs. Für einen Neustart die Website-Daten der Demo löschen. Echte Personen- und Inventardaten nur in der eingerichteten Supabase-Version verwenden.

## Supabase einrichten

**Bestehendes Gruppenprojekt:** Tabellen, Rollenregeln, Admin-Funktion und erstes Admin-Konto sind bereits eingerichtet. Für einen neuen Rechner direkt mit [Schritt 4](#4-frontend-verbinden) fortfahren. Die Ersteinrichtung und die Basismigration nur auf einem leeren Projekt ausführen. Im Gruppenprojekt vor weiteren Migrationen die lokale und die entfernte Migrationshistorie abgleichen.

### 1. Projekt und Auth

1. Ein neues Projekt in **Central Europe (Zurich)** mit der Kennung `eu-central-2` anlegen. Die [Regionsliste](https://supabase.com/docs/guides/platform/regions) unterscheidet einzelne Regionen und allgemeine Standorte.
2. Im Dashboard unter Authentication den E-Mail-Anbieter einschalten. Öffentliche Registrierung (Allow new users to sign up), anonyme Anmeldung und ungenutzte Anbieter ausschalten. Unter den [Passwortregeln](https://supabase.com/docs/guides/auth/password-security) mindestens 12 Zeichen sowie Grossbuchstaben, Kleinbuchstaben und Ziffern verlangen. Diese Werte serverseitig setzen. Die lokale Datei `supabase/config.toml` allein ändert die Einstellungen eines gehosteten Projekts nicht.
3. Unter [URL Configuration](https://supabase.com/docs/guides/auth/redirect-urls) die endgültige App-Adresse als Site URL eintragen, beispielsweise `https://material.schule.ch`. Als erlaubte Weiterleitung `https://material.schule.ch/?einladung=1` hinzufügen. Für lokale Entwicklung zusätzlich `http://localhost:5173/?einladung=1` erlauben. Die Einladungsvorlage muss den von Supabase generierten Bestätigungslink `{{ .ConfirmationURL }}` verwenden. Für echte Empfänger einen eigenen SMTP-Versand konfigurieren und eine Testeinladung prüfen.
4. Für das Frontend aus dem Projekt die Project URL und den Publishable Key kopieren. Die App benötigt die Data API für das Schema `public`. Das Schema `private` nicht als API-Schema freigeben.

Die App entfernt die Anmeldedaten der Einladung sofort aus der Adresszeile. Sie prüft die zurückgegebene Sitzung getrennt von einer bestehenden Anmeldung. Die Passwortmaske zeigt die bestätigte E-Mail-Adresse. Prüfe sie vor dem Speichern. Bei einem Kontowechsel in einem anderen Tab bricht die Passwortvergabe ab. Wurde der Einladungslink bereits verbraucht, kontaktiere die Administration.

### 2. Datenbank und erstes Admin-Konto

Eine aktuelle Supabase CLI installieren, oder wie unten mit `npx` ausführen. Platzhalter in den Befehlen ersetzen. Migration vor dem ersten Login einspielen.

```powershell
npx.cmd supabase login
npx.cmd supabase link --project-ref PROJEKTREFERENZ
npx.cmd supabase db push
```

Alternativ die Dateien aus `supabase/migrations/` in aufsteigender Reihenfolge genau einmal im SQL Editor eines leeren Projekts ausführen. Die Basismigration erstellt die Tabellen, einen Profil-Trigger sowie die [RLS-Regeln](https://supabase.com/docs/guides/database/postgres/row-level-security). Neue Profile erhalten erst nach Annahme der Einladung Zugriff auf die Organisation. Die Rolle wird nicht aus änderbaren Auth-Metadaten übernommen.

Unter Authentication → Users das erste Konto mit der eigenen E-Mail und einem eindeutigen starken Passwort anlegen und die Adresse bestätigen. Die UUID aus der Benutzerliste kopieren. Im SQL Editor den Platzhalter ersetzen und prüfen, dass genau eine Zeile mit der erwarteten E-Mail zurückkommt.

```sql
update public.profiles
set name = 'Vorname Nachname', role = 'admin', is_developer = true
where id = 'UUID-AUS-AUTH'::uuid
returning id, email, role;
```

### 3. Geschützte Admin-Funktion

```powershell
npx.cmd supabase secrets set APP_ORIGIN=https://material.schule.ch
npx.cmd supabase functions deploy admin
```

In Produktion sind die App und die Admin-Funktion auf `https://gruppe6bljai-production.up.railway.app` beschränkt. Die Einladung führt zu `/?einladung=1`. Für eine neue Domain die Freigaben in `src/api.ts` und `supabase/functions/admin/origins.ts`, die Auth-Weiterleitung, die Site URL und ggf. `APP_ORIGIN` anpassen. Nur das separate Testprojekt darf mit konfiguriertem Test-Mailserver Testeinladungen versenden.

Die Gateway-Prüfung `verify_jwt` ist für diese Funktion deaktiviert. Die Funktion prüft selbst bei jeder Aktion das Bearer-Token über Auth, lädt die aktuelle Rolle und prüft die Sperre. Die [serverseitigen Schlüssel](https://supabase.com/docs/guides/functions/secrets) kommen aus der Laufzeit der Edge Function. Secret Keys und Service-Role-Schlüssel dürfen nie im Frontend, in `VITE_`-Variablen oder im Repository stehen.

### 4. Frontend verbinden

Für die lokale Entwicklung in `.env.local` die folgenden Werte des Testprojekts einsetzen und den Vite-Prozess neu starten.

```dotenv
VITE_DEMO=false
VITE_SUPABASE_URL=https://PROJEKTREFERENZ.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_HIER_ERSETZEN
```

Als Admin einloggen, im Bestand Geräte erfassen und unter «Konten» die Benutzer einladen. Neue Geräte benötigen pro Organisation eine eindeutige, unveränderliche ID aus maximal 40 Zeichen (A–Z, Ziffern, Bindestrich, Unterstrich, Beginn mit Buchstabe oder Ziffer). Inaktive Geräte bleiben für bereits laufende Rückgaben erreichbar.

Beim Erfassen stehen Kamera, Objektiv, Drohne, Laptop, Mikrofon, Kopfhörer und Stativ zur Auswahl. Neben der Kategorie siehst du das [Standardbild](public/devices/). Für «Stativ» verwendet die App die [ursprüngliche Illustration](public/tripod.svg). Das Standardbild erscheint, wenn die Bild-URL leer ist oder das Bild nicht geladen werden kann. Die aktuelle Sicherheitsrichtlinie erlaubt für eigene HTTPS-Bildadressen nur die Domain der App. Bereits erfasste Geräte der Kategorie «Sonstiges» behalten ihre Zuordnung, bis du eine neue Kategorie auswählst.

**Gerät löschen oder deaktivieren** – Unter «Admin → Bestand» beim Gerät «Löschen» wählen, Name und Geräte-ID prüfen und mit «Endgültig löschen» bestätigen. Das geht auch bei inaktiven Geräten. Sobald es eine Ausleihe oder Reservation gab, bleibt das Gerät mit seiner Historie erhalten. Um es aus der Geräteübersicht zu nehmen, unter «Bearbeiten» das Häkchen bei «Zur Ausleihe freigegeben» entfernen und speichern. Die Löschfunktion benötigt die Migration `delete_unused_devices` und die aktualisierte Admin-Funktion.

**Fehlerhafte Organisationseinladung korrigieren** – Unter «Admin → Konten → Einladungen» die Einladung zurückziehen oder nach Ablauf mit dem Haken quittieren. Danach die richtige Adresse einladen. Für eine unveränderte abgelaufene Einladung genügt «Erneut senden». Siehe [Bedienung](ORGANISATIONEN.md#bedienung).

**Ungenutztes Konto vollständig löschen** – Als Developer unter «Admin → Konten → Alle Konten» beim betroffenen Konto «Löschen» wählen, Name und E-Mail prüfen und mit «Endgültig löschen» bestätigen. Danach die Person mit den richtigen Angaben neu einladen. Das Löschen entfernt den Auth-Zugang samt Profil und macht offene Einladungslinks ungültig. Das eigene Konto ist geschützt. Konten mit Ausleihen, Reservationen oder Rückgabekontrollen bleiben auch nach Abschluss der Buchung erhalten. Bei Bedarf «Sperren» verwenden.

Die Funktion benötigt die Migration `delete_unused_accounts` und eine aktuelle Version von `admin`. Der Fremdschlüssel von `profiles.id` zu `auth.users.id` löscht das Profil beim Löschen des Auth-Kontos mit. Die Fremdschlüssel von Ausleihen und Reservationen verhindern bei vorhandener Historie die gesamte Löschung.

#### Developer und Testkonten

Developer haben alle Admin-Rechte. Nur sie können unter **Admin → Konten → Testkonto** die Rollen **Test-Lernende**, **Test-Geschäftsstelle** und **Test-Admin** anlegen. Wähle eine Rolle und klicke auf «Testkonto erstellen». Sichere die angezeigte E-Mail-Adresse und das Passwort vor dem Schliessen. Mit «Als Testkonto anmelden» wechselst du direkt zur gewählten Rolle. Für einen späteren Login verwende die normale Anmeldemaske. Zurück zum Developer gelangst du über «Abmelden» und deinen bisherigen Login.

Die Edge Function erzeugt die Anmeldeadresse unter `@demo.example.test` und ein zufälliges Passwort. Sie bestätigt ausschliesslich diese generierten Adressen direkt. Die App zeigt das Passwort einmal an. Bei Verlust kann ein Developer den Testzugang löschen und neu erstellen. Reguläre Konten erhalten weiterhin eine Einladung. Nur Developer können unter «Einladen» weitere Developer auswählen oder Developer- und Testzugänge verwalten.

Ein Hinweis bei der Anmeldung kennzeichnet die Testrolle. Die Testkonten teilen sich einen Beispielbestand im selben Browserprofil und auf derselben Domain. So kannst du z. B. mit Test-Lernende eine Kamera zurückgeben und mit Test-Admin die Rückgabe kontrollieren. Änderungen bleiben in diesem Browser. Ein Test-Admin simuliert Einladungen, Sperren und Löschungen mit Beispieldaten. Für Abnahmetests mit echten Datenbankbuchungen separate reguläre Konten in einem isolierten Projekt verwenden.

Im Gruppenprojekt ist die erste Developer-Rolle vergeben. Für ein neues Projekt zuerst die Migration `developer_test_accounts` und dann die Admin-Funktion bereitstellen. Ein bestätigtes Admin-Konto im SQL Editor über seine geprüfte Auth-UUID freischalten. Die bestehende Rolle `admin` bleibt für Buchungen erhalten.

```sql
update public.profiles p set is_developer = true
from auth.users u
where p.id = 'UUID-AUS-AUTH'::uuid and p.id = u.id
  and p.role = 'admin' and not p.blocked and not p.is_test
  and u.email_confirmed_at is not null and p.email = lower(u.email)
returning p.id, p.is_developer;
```

### 5. Railway und Installation

1. Railway baut die [Materialausleihe](https://gruppe6bljai-production.up.railway.app) aus GitHub `main`. Im Projekt `romantic-spontaneity` unter `production` → `Gruppe_6_BLJ_AI` → `Variables` alle drei Werte aus Schritt 4 mit `VITE_DEMO=false` hinterlegen. Die lokale `.env.local` bleibt auf dem Entwicklungsrechner. Vite übernimmt die Werte beim Build. Nach Änderungen neu bauen und den aktiven Commit prüfen.
2. Die Anmeldung in einem privaten Fenster prüfen. Erscheint die alte Konfigurationsmeldung nur im normalen Browser, alle Tabs der Website und die installierte App schliessen und die Website online neu öffnen. Für Einladungen die Site URL, die erlaubte Weiterleitung `https://gruppe6bljai-production.up.railway.app/?einladung=1` und die Domains aus Schritt 3 abgleichen.
3. Im Admin-Bestand pro Gerät «QR-Code» wählen. Die URL folgt dem Muster `https://material.schule.ch/?org=ORGANISATIONS-UUID&geraet=CAM-001`. Erst auf der endgültigen Domain drucken. Die URL bleibt beim Login erhalten. Jede Änderung der Domain erfordert neue Etiketten.
4. Android mit Chrome öffnen und im Menü die App installieren bzw. zum Startbildschirm hinzufügen. Auf iOS in Safari über «Teilen» → «Zum Home-Bildschirm» hinzufügen und als Web-App öffnen. Kamerazugriff erlauben. Für Smartphones HTTPS verwenden. Eine LAN-Adresse über unverschlüsseltes HTTP reicht für die Kamera in der Regel nicht aus.
5. Die App einmal online laden. Der Service Worker wird nur im Produktionsbuild registriert. Er speichert die Oberfläche und lokale Assets. Bei fehlendem Netz erscheint ein Hinweis und Buchungen sind deaktiviert. Nach einem Offline-Neustart können Anmeldung und Bestandsanzeige erst mit Netz aktualisiert werden.

## Buchungsregeln

- Eine Ausleihe läuft bis zur bestätigten Rückgabe. Die nächste Reservation setzt die Frist. Eine nachträgliche frühere Reservation verkürzt sie. Auch nach Fristablauf bleibt das Gerät ausgeliehen.
- Reservationen verwenden die lokale Eingabezeit des Browsers, intern UTC. Das Ende ist exklusiv. Zwei direkt aneinandergrenzende Zeiträume sind erlaubt. Während einer Reservation kann nur die reservierende Person ein freies Gerät nehmen.
- Unter «Reservationen» (mobil «Planen») das Gerät wählen, bei der Reservation «Stornieren» anklicken und mit «Jetzt stornieren» bestätigen. Die Geschäftsstelle kann eigene, ein Admin auch fremde Reservationen bis zum Ende stornieren. Der Zeitraum wird wieder buchbar. Die Historie bleibt erhalten. Bestimmte die Reservation die Rückgabefrist, gilt der nächste Termin oder die Frist entfällt. Die Ausleihe läuft weiter. Vor dem produktiven Einsatz die Migration [cancel_reservations](supabase/migrations/20261218120000_cancel_reservations.sql) einspielen.
- Die Datenbank sperrt die Gerätezeile für jede Buchung. Ein eindeutiger Teilindex verhindert mehrere offene Ausleihen, eine Ausschlussbedingung verhindert sich überschneidende Zeiträume.
- Beide Rückgabewege geben das Gerät direkt frei. Die spätere Kontrolle betrifft die konkrete Ausleihe. Eine laufende Reservation oder ein inaktiver Betriebsstatus kann die nächste Ausleihe weiterhin einschränken.
- Eine Kontosperre entzieht den Datenzugriff auch mit einer bestehenden Auth-Sitzung. Vor dem Sperren offene Ausleihen prüfen. Ein gesperrtes Konto kann erst nach Entsperrung selbst zurückgeben.

## Tests und Abnahme

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

Nach `npm ci` startet **`npm test`** die komplette App-Prüfung mit Node, Vitest und beiden Chrome-Suiten. Dafür muss Google Chrome installiert sein. Mit `npm run test:unit` laufen Node und Vitest auch ohne Browser. Alle Tests verwenden Beispieldaten und benötigen keinen Supabase-Zugang. Auf GitHub führt «App und Betrieb» die beiden Gruppen getrennt aus. «INP Restore» prüft zusätzlich die Betriebswerkzeuge und die Wiederherstellung der sechs Tabellen in einem temporären PostgreSQL-Cluster.

| Teilbereich | Einzelner Testlauf | Was geprüft wird |
| --- | --- | --- |
| [Geräte und Reservationen](tests/unit/manage.test.jsx) | `npx vitest run tests/unit/manage.test.jsx` | Eingaben, Gerätewahl, Sommerzeit, Stornierung |
| [Oberfläche](tests/unit/ui.test.jsx) | `npx vitest run tests/unit/ui.test.jsx` | Status, Dialoge, organisationsbezogene QR-Etiketten und Scanner |
| [API](tests/unit/api.test.js) | `npx vitest run tests/unit/api.test.js` | Anmeldung, Sitzungen, Passwortvergabe, Abruf und Buchungen mit simuliertem Supabase-Client |
| [Einladung](tests/unit/invitation.test.js) | `npx vitest run tests/unit/invitation.test.js` | Passwortänderung mit dem installierten Supabase-Client und simulierten HTTP-Antworten |
| [Navigation](tests/unit/main.test.jsx) | `npx vitest run tests/unit/main.test.jsx` | Rollen, Gerätelinks, Einladungen und Sitzungswechsel |

`npm run test:node` prüft unter anderem die Demoregeln, die Admin-Funktion, den Offline-Cache und die Migrationen mit PGlite. `npm run test:e2e` startet die [Demo](tests/browser.mjs) und den [Organisationsablauf](tests/organisation-browser.mjs) nacheinander in Chrome. Beide erstellen eigene Builds in `.cache/` und verwenden freie lokale Ports. Einzeln lassen sie sich mit `npm run test:browser` und `npm run test:organisations` starten. Die Kamera erhält das erzeugte Etikett als simulierten Videostream.

Für einen Datenbanktest `supabase/tests/access.sql` in einem isolierten Testprojekt nach der Migration im SQL Editor ausführen. Die Transaktion wird am Ende zurückgerollt. Zusätzlich folgende Abnahme mit realen Sitzungen durchführen.

- Mit zwei verschiedenen Konten in getrennten Browserprofilen dasselbe Gerät gleichzeitig ausleihen. Genau eine Buchung darf erfolgreich sein.
- Ein Etikett mit der Handykamera öffnen, anmelden, ausleihen und über «Meine Ausleihen» zurückgeben. Wiederholen und diesmal den App-Scanner zur Rückgabe verwenden. Freigabe und beide offenen Kontrollen im Admin-Dashboard prüfen.
- Als Geschäftsstelle zwei überschneidende Zeiten testen. Vor Beginn als Lernender die Frist prüfen. Nach Beginn die exklusive Ausleihe und das Ausbleiben einer automatischen Rückgabe prüfen.
- Ein Konto sperren und den Zugriff in dessen schon geöffneter Sitzung prüfen. Mit einem Lernenden keine Admin- oder Reservationsaktionen zulassen. Eine Einladung inklusive Passwortvergabe vollständig durchspielen.
- Mit einer bestehenden Anmeldung `/?einladung=1` ohne Bestätigungslink aufrufen. Die Passwortmaske muss geschlossen bleiben. Bei einer echten Einladung die angezeigte Adresse prüfen. Für den Abbruchtest im zweiten Tab das Konto wechseln. Anschliessend dürfen weder die Passwortmaske noch Gerätedialoge der vorherigen Person sichtbar sein.
- Installation, Kamera, Offline-Start und Wiederverbindung auf Android und iOS prüfen.

## Gestaltung und Code

Farben, Schrift, Abstände und responsive Regeln stehen in `src/style.css`. Gerätebilder und App-Icons liegen unter `public`. Die gemeinsamen Verfügbarkeitsregeln stehen in `src/model.ts`, lokale Beispieldaten in `src/demo.ts`, die Supabase-Anbindung in `src/api.ts`. Die Datenbank ist im Echtbetrieb für die endgültige Buchungsentscheidung zuständig.
