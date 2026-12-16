# Dranbleiben – Gewohnheiten-Tracker

Eine eigene, kostenlose Habit-Tracker-App, gebaut nach dem Vorbild von Apps wie „Grit" (Funktionen nachgebaut, keine Texte, Grafiken oder Code übernommen). Läuft als installierbare Web-App (PWA): offline, ohne Konto, alle Daten bleiben auf dem Gerät.

**Live:** https://leonyx23.github.io/Tracker/ (GitHub Pages, Branch `gh-pages`)

## Funktionen
- **Arten:** Ja/Nein, Zählen (Ziel + Einheit, z. B. 8 Gläser), Timer (Minuten, Start/Stopp, Auto-Abschluss), Checkliste (Schritte)
- **Wiederholung:** täglich, bestimmte Wochentage, X-mal pro Woche, alle N Tage (ab letzter Erledigung)
- **Status pro Tag:** erledigt, Pause (bricht die Serie nicht), verpasst, offen – auch rückwirkend
- **Gruppen/Routinen** (z. B. Morgen, Tagsüber, Abend)
- **Serien, beste Serie, Quote, Kalender-Heatmap** pro Gewohnheit
- **Statistik:** 7-/30-Tage-Quote, perfekte Tage in Folge, Wochenbalken, Ranking
- **Ziele:** Challenges (7/21/30/66/75/90 Tage) und Serien-Abzeichen
- **Erinnerungen** pro Gewohnheit: in der App (solange sie offen ist) und als **Kalender-Export** (Mehr → „In den Kalender übernehmen“) für zuverlässige Erinnerungen bei geschlossener App
- Dunkel/Hell/System, 20 Symbole, 10 Farben, Backup als JSON (Export/Import), Archiv, Rückgängig
- Unbegrenzt viele Gewohnheiten – nichts kostenpflichtig

## Starten
```bash
python3 -m http.server 8000   # dann http://localhost:8000 öffnen
npm test                      # Logik-Tests (Node ≥ 20, keine Abhängigkeiten)
```
Keine Build-Schritte, keine Abhängigkeiten: reines HTML/CSS/JavaScript.

## Aufs iPhone bringen (kostenlos)
1. Die Dateien auf einem kostenlosen statischen Host veröffentlichen, z. B. **GitHub Pages** (Repo → Settings → Pages → Branch wählen). Für private Repos ist Pages bei GitHub Free nicht verfügbar – dann Repo öffentlich machen oder Cloudflare Pages / Netlify (Free-Tarif) nutzen.
2. Auf dem iPhone die Seite in **Safari** öffnen → **Teilen** → **Zum Home-Bildschirm**.
3. Die App startet dann im Vollbild mit eigenem Icon und funktioniert offline.

## Bewertung: xtool
Einen fertigen „xtool"-Skill gibt es in den verfügbaren Skills nicht. Gemeint ist vermutlich das Open-Source-Tool **xtool** (github.com/xtool-org/xtool, MIT): ein Xcode-Ersatz, der auf Linux/WSL/macOS Swift-Pakete zu iOS-Apps baut, signiert und per USB installiert.

| Punkt | Einschätzung |
| --- | --- |
| Kosten | 0 € möglich mit kostenloser Apple-ID |
| Haken | Mit Gratis-Apple-ID läuft die App nach **7 Tagen** ab und muss neu installiert werden; max. 3 solcher Apps gleichzeitig |
| Voraussetzung | Eigener Rechner mit iPhone per USB, Download von Xcode.xip (~ mehrere GB) für das iOS-SDK; Apples Lizenz erlaubt das SDK offiziell nur auf Apple-Hardware |
| Aufwand | App müsste in **Swift/SwiftUI** neu geschrieben werden – diese Web-App lässt sich nicht direkt damit bauen |
| Gewinn | Echte native Features: Widgets, Apple Health, Erinnerungen, die Erledigtes auslassen |

**Fazit:** Für „kostenlos und dauerhaft auf dem iPhone" ist die PWA (Home-Bildschirm) der bessere Weg: kein Ablauf nach 7 Tagen, kein Mac, kein Neu-Signieren. xtool lohnt sich nur, wenn du später native Features (Widgets, Health) willst und das wöchentliche Neu-Installieren in Kauf nimmst.

## Aufbau
```
index.html, css/app.css      Oberfläche
js/logic.js                  Wiederholung, Serien, Quoten, Challenges (getestet)
js/store.js                  lokale Speicherung, Import-Prüfung
js/app.js                    Ansichten und Interaktion
sw.js, manifest.webmanifest  Offline + Installierbarkeit
replica/                     Recon-Notizen und Feature-Matrix (Entwicklungsdoku)
```
