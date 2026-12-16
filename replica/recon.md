# Recon: Habit-Tracker nach dem Vorbild von „Grit: Habits, Routines, Goals" (iOS)

Clean-Room-Nachbau: nur Funktionen und Abläufe, keine Texte, Grafiken, Logos oder Code des Originals.
Quellen (öffentlich, einmal gelesen):

| Quelle | URL |
| --- | --- |
| App-Store-Listing (US) | https://apps.apple.com/us/app/grit-daily-habit-tracker/id6446997766 |

## Scope
- Plattform: Original iOS. Nachbau: installierbare Web-App (PWA), Offline, deutsch.
- Slice: Kern-Loop „Gewohnheit anlegen → heute abhaken → Serie/Statistik sehen" plus Gruppen und Challenges.
- Für: den Nutzer selbst (privat, kostenlos).

## Screens
| ID | Screen | Weg | Zweck | Komponenten | Zustände |
| --- | --- | --- | --- | --- | --- |
| S01 | Heute | Tab 1 | Fällige Gewohnheiten des gewählten Tages abhaken | Wochenleiste, Gruppen-Sektionen, Habit-Karte (Ring), Fortschritt | leer, teil-erledigt, alles erledigt |
| S02 | Gewohnheit anlegen/bearbeiten | „+" / Karte → Bearbeiten | Name, Typ, Ziel, Einheit, Wiederholung, Gruppe, Farbe, Erinnerung | Formular, Segmented Control, Wochentag-Chips | neu, bearbeiten, Validierungsfehler |
| S03 | Gewohnheit-Detail | Karte antippen | Serie, Quote, Kalender-Heatmap, Verlauf, Fehlschlag/Überspringen | Statistik-Kacheln, Monatsraster | ohne Daten, mit Daten |
| S04 | Statistik | Tab 2 | Gesamtquote, 7-Tage-Balken, Ranking | Balkendiagramm, Liste | leer |
| S05 | Ziele/Challenges | Tab 3 | Challenge anlegen (Habits + Tage), Fortschritt, Abzeichen | Fortschrittsbalken, Abzeichen | leer, laufend, geschafft, gescheitert |
| S06 | Einstellungen | Tab 4 | Gruppen, Design, Export/Import, Erinnerungen, Daten löschen | Liste, Toggle | — |

## Flows
- F01 Gewohnheit anlegen und heute abhaken: S01 → S02 → S01 (Tap) — Ziel ≤ 4 Taps.
- F02 Zähl-Gewohnheit: Tap +1 bis Ziel; Long-Press/Detail für Korrektur.
- F03 Timer: Start → Stop, Minuten werden addiert, Auto-Abschluss bei Ziel.
- F04 Challenge: S05 → Habits + Tage wählen → täglicher Fortschritt → Abzeichen.
- Edge: Tag in der Vergangenheit nachtragen, Woche-Ziel „3× pro Woche", „alle N Tage ab letzter Erledigung", Überspringen bricht Serie nicht.

## Datenmodell (abgeleitet)
- Habit: id, name, type (check|count|timer|checklist), target, unit, schedule {kind: daily|weekdays|perWeek|everyN, days[], n}, groupId, color, reminder, steps[], createdAt, archived
- Log: habitId + date → {value, status: done|failed|skipped, steps[]}
- Group: id, name, order
- Challenge: id, name, habitIds[], days, startDate
Konfidenz: mittel (aus Listing abgeleitet).

## Nicht nachbaubar / skip
- Apple Health, Screen Time, App-Blocker, Siri, Apple Watch, iCloud-Sync, Home-Screen-Widgets: brauchen native iOS-APIs (siehe xtool-Bewertung in README).
- Zeitgesteuerte Push-Erinnerungen bei geschlossener App: brauchen in einer PWA einen Push-Server → nur Erinnerung bei geöffneter App.

## Größe
S–M. Schwierig: Wiederholungslogik + Serien, Timer, Offline-Installierbarkeit.
