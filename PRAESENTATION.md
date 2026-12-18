# Landingpage und Vorführdemo

Die Präsentation besteht aus zwei eigenständigen Websites. Die Landingpage zeigt den Film und die Kurzanleitung. Über «Demo starten» oder den QR-Code öffnet sich eine Kopie der App mit Beispieldaten. «Zur App» führt zur echten Anmeldung.

| Ziel | Railway-Service | Veröffentlichung |
| --- | --- | --- |
| [Landingpage](https://material-landing-production.up.railway.app/) | `material-landing` | Automatisch aus `main` mit `npm run build:landing` |
| [Demo öffnen und zurücksetzen](https://material-demo-production.up.railway.app/?praesentation=1) | `material-demo` | Automatisch aus `main` mit `npm run build:demo` |
| [Produktive App](https://gruppe6bljai-production.up.railway.app/) | `Gruppe_6_BLJ_AI` | Automatisch aus `main`, mit Supabase |

Jeder Push auf `main` startet drei unabhängige Builds. Auch bei reinen Medienänderungen die Ergebnisse aller drei Dienste prüfen. Ein Push auf `codex/landingpage` allein aktualisiert die Websites nicht.

## Vom frischen Klon zur lokalen Vorschau

Benötigt werden Git, Node.js ab 22.18 (empfohlen 24 LTS) und npm. Alle Befehle laufen in PowerShell im Git-Stammverzeichnis mit `package.json`. Auf anderen Systemen `npm` statt `npm.cmd` verwenden.

1. Im vorhandenen Projekt zuerst `git status -sb` und `git log -3 --oneline` prüfen. Lokale Änderungen erhalten. Bei einem neuen Arbeitsplatz das [Repository](https://github.com/DamianP9-01/Gruppe_6_BLJ_AI) klonen und ins Projektverzeichnis wechseln.
2. Auf dem aktuellen Stand von `main` prüfen, ob `apps/landing/main.tsx` und `scripts/presentation.mjs` vorhanden sind. Neue Änderungen auf einem Arbeitsbranch vorbereiten.
3. Im frischen Klon `npm.cmd ci` ausführen. Die Präsentation braucht weder Zugangsdaten noch Migrationen. Eine vorhandene `.env.local` unverändert lassen.

**Terminal 1 – Landingpage**

```powershell
npm.cmd run dev:landing
```

[localhost:5174](http://localhost:5174/) öffnen. Bei belegtem Port die von Vite ausgegebene Adresse verwenden. Änderungen an der Landingpage erscheinen direkt. Die Demo-Links zeigen auch hier auf die veröffentlichte Demo.

**Terminal 2 – lokale Demo**

Für Änderungen mit automatischem Neuladen `npm.cmd run dev:demo` starten und [localhost:5175](http://localhost:5175/?praesentation=1) aufrufen. Für die gebaute Version mit Service Worker stattdessen die folgenden Befehle verwenden.

```powershell
npm.cmd run build:demo
if ($LASTEXITCODE -eq 0) { npm.cmd run preview:demo }
```

[Mit Beispieldaten starten](http://localhost:4174/?praesentation=1) oder [aktuellen Stand fortsetzen](http://localhost:4174/). Die Vorschau verwendet fest Port 4174. Nach Quellcodeänderungen mit Strg+C stoppen, neu bauen und wieder starten. Auf dem Smartphone verweist `localhost` auf das Smartphone selbst. Für einen Test per QR-Code die veröffentlichte HTTPS-Demo verwenden.

Die separate Datei `Demo.html` ist eine ältere Momentaufnahme. `npm run dev` im Projektstamm startet die reguläre App mit der lokalen Umgebung und kann auf Echtdaten zugreifen.

## Inhalte und Gestaltung ändern

| Aufgabe | Datei und Vorgehen |
| --- | --- |
| Texte, Funktionen und Links | [apps/landing/content.ts](apps/landing/content.ts) enthält `headline`, `description`, `about`, `features`, `app` und `demo`. Bei zusätzlichen Funktionen auch die zugehörigen Symbole in `icons` ergänzen. |
| Film ersetzen | In `video` die Felder `file`, `poster`, `title` und `description` pflegen. Aktuell sind es `materialausleihe.mp4` und `kamera.webp` im Hochformat 9:16. Ein leeres `file` blendet den Film aus. |
| Kurzanleitung ändern | `materials` bestimmt die Reihenfolge. Zuerst `kamera-leihen.png`, dann `so-gehts.png`, beide 1080 × 1350 Pixel. Pro Motiv `title`, `image` und einen verständlichen Alternativtext in `alt` angeben. Optional sind `text` und `pdf`. Mit `materials: [] as Material[]` verschwindet die Anleitung. |
| Layout und Bedienung | [apps/landing/main.tsx](apps/landing/main.tsx) enthält `Landing`, `Film` und `Guide`. [apps/landing/style.css](apps/landing/style.css) regelt Farben, Abstände und Bildschirmgrössen. Bis 680 px Breite sind Wischen und Pfeiltasten im Bildbereich vorgesehen. |
| App-Abbildungen | `apps/landing/overview.png` und `apps/landing/detail.png` sind feste Screenshots. Nach UI-Änderungen mit Beispieldaten erneuern. Logo und Kamerabild kommen aus `public/icon.svg` und `public/devices/camera.webp`. |

Öffentliche Medien unter [apps/landing/public/medien/](apps/landing/public/medien/) ablegen. In `content.ts` mit `/medien/dateiname.png` referenzieren und die Gross- und Kleinschreibung beachten. Vite kopiert **alle** Dateien aus `apps/landing/public/`, auch ungenutzte. ZIPs, Entwürfe und persönliche Daten dort weglassen. Die verwendeten Medien liegen bereits in Git. Die ursprünglichen Lieferordner sind für einen Build entbehrlich.

Bei einem Domainwechsel `app` und `demo` in `content.ts` sowie die Links in der Dokumentation aktualisieren. Der generierte Demo-QR-Code übernimmt `demo` automatisch. Eingebettete Adressen und QR-Codes in PNGs oder im Film separat prüfen. Für die produktive Domain zusätzlich die [App-Einrichtung](README.md) beachten.

## Wie der Demostand funktioniert

[scripts/presentation.mjs](scripts/presentation.mjs) wählt über [vite.config.ts](vite.config.ts) den Einstieg [apps/demo/main.ts](apps/demo/main.ts) und baut die gemeinsame Oberfläche aus `src/` mit `VITE_DEMO=true`, ausgeschlossenen Supabase-Werten und deaktiviertem Laden von Umgebungsdateien. [src/api.ts](src/api.ts) wählt den Datenzugriff. [src/demo.ts](src/demo.ts) enthält die Beispielkonten, `sample()`, die Buchungsregeln und `restartDemo()`.

[apps/demo/main.ts](apps/demo/main.ts) prüft beim Start im Demomodus exakt `?praesentation=1`. Weitere Abfrageparameter verhindern diesen Neustart. Danach entfernt die App den Parameter aus der Adresszeile. Der Neustart ersetzt Bestand und Anmeldung in `localStorage` unter `material-demo-v1` und `material-demo-v1-login`. Er betrifft alle Tabs desselben Browserprofils mit gleichem Protokoll, Host und Port. Andere Geräte, Profile und die produktive App behalten ihren Stand.

## Abnahme vor der Übergabe

1. `npm.cmd run build:landing` und `npm.cmd run build:demo` ausführen. Beide müssen erfolgreich enden. Bei Änderungen an gemeinsamem App-Code zusätzlich `npm.cmd test` und `npm.cmd run build` ausführen.
2. Bei etwa 390 und 1366 px Breite «Video ansehen» öffnen. Das Vorschaubild erscheint, die MP4 lädt erst beim Start. Wiedergabe, Pause und Vollbild prüfen. Die Seite darf horizontal nicht überlaufen.
3. «Kurzanleitung» aufrufen. Am Desktop beide Bilder nebeneinander prüfen. Mobil vorwärts und zurück wischen, beide Pfeile und den Bildzähler testen. Die Bilder müssen vollständig lesbar bleiben.
4. Die lokale Demo über den Neustart-Link öffnen. Erwartet werden Max Keller, ein ausgeliehenes MacBook (`LAP-002`) und die verfügbare Canon EOS R6 (`CAM-001`). Kamera ausleihen, normal neu laden und unter «Meine Ausleihen» prüfen. Über den Avatar die Rolle wechseln. Neustart-Link erneut öffnen. Max und der Ausgangsbestand müssen wieder sichtbar sein.
5. Im Netzwerk-Tab der Demo prüfen, dass keine Anfragen an Supabase gehen. «Zur App» anhand der Zieladresse prüfen. Für die Präsentationsabnahme sind keine produktiven Buchungen erforderlich.
6. Nach einer Veröffentlichung die betroffenen öffentlichen URLs in einem frischen Browserprofil öffnen. Demo-Button und QR-Code müssen zur selben Demo führen. Für den Kamera-Test auf einem echten Smartphone die Kamerafreigabe erlauben und `CAM-001` alternativ manuell eingeben.

## Auf Railway veröffentlichen

Die drei Dienste im Projekt `romantic-spontaneity`, Umgebung `production`, sind mit `DamianP9-01/Gruppe_6_BLJ_AI` auf GitHub verbunden. Alle verwenden den Projektstamm und das gemeinsame [Dockerfile](Dockerfile).

1. Vor der Freigabe die Tests ausführen und Branch, Commits sowie Dateiauswahl prüfen. Nur die gewünschten Änderungen in `main` übernehmen und auf GitHub pushen.
2. Railway übergibt `RAILWAY_SERVICE_NAME` beim Docker-Build. Der Name bestimmt den npm-Befehl und den ausgelieferten Ordner. Bei einer Umbenennung die Zuordnung im Dockerfile mitändern. Unbekannte Namen stoppen den Build.
3. `Gruppe_6_BLJ_AI` baut `dist/` mit den drei produktiven Vite-Variablen und verwendet [Caddyfile](Caddyfile). Demo und Landingpage bauen jeweils `.cache/material-<Ziel>/site/` ohne Supabase und verwenden [scripts/presentation.Caddyfile](scripts/presentation.Caddyfile).
4. Im Railway-Dashboard oder mit `railway service list` alle drei Dienste prüfen. Für jeden Dienst mit `railway deployment list --service NAME --environment production --limit 1 --json` den Status `SUCCESS` und `meta.commitHash` mit dem Commit auf GitHub vergleichen. Die Builds können unterschiedlich lange dauern.
5. Auf allen drei Domains `/health` auf HTTP 200 und `ok` prüfen. Zusätzlich den oben beschriebenen Browser-Test durchführen. Die HTML-Markierung `material-target` muss je nach Dienst `production`, `demo` oder `landing` enthalten.

Die älteren Befehle `npm run deploy:demo` und `npm run deploy:landing` laden direkt vom lokalen Rechner hoch. Nur für einen ausdrücklich gewünschten manuellen Eingriff verwenden. Im Normalbetrieb genügt der Push auf `main`. Der nächste automatische Build ersetzt einen manuellen Upload.

## Typische Probleme und Rücknahme

- **Alte Demo sichtbar** – Alle Tabs der Demo schliessen und neu öffnen, damit der aktualisierte Service Worker aktiv werden kann. Mit einem frischen Browserprofil gegenprüfen. Der Neustart-Link ersetzt nur Beispieldaten.
- **Bild oder Film fehlt** – Dateinamen und Pfad in `content.ts` mit `.cache/material-landing/site/medien/` vergleichen. Prüfen, ob der richtige Build hochgeladen wurde.
- **Fehler nach dem Push** – Beim betroffenen Dienst Build-Logs und Commit prüfen. Bei Bedarf dessen letztes funktionierendes Deployment reaktivieren und die Korrektur über `main` veröffentlichen.
- **Demo abschalten** – `demo` in `apps/landing/content.ts` auf `''` setzen, Landingpage veröffentlichen und prüfen, dass Demo-Links und QR-Code verschwunden sind. Vor dem dauerhaften Abschalten die automatische GitHub-Anbindung für `material-demo` trennen. Anschliessend nur das aktive Deployment von `material-demo` stoppen. Bereits gespeicherte Offline-Kopien können lokal nutzbar bleiben.
