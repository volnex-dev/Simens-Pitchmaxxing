# THE GUARD — Siemens × hack@TUM 11 als Kamerafahrt

Interaktive Pitch-Inszenierung: eine durchgehende 3D-Kamerafahrt durch die simulierte
Datenzentrumshalle. Die neun Szenen folgen **1:1 dem Sprechtext** — jede Idee des Vortrags hat
ihren eigenen Flug, damit Sprecher und Bilder parallel laufen.

Stack: **HTML + CSS (3D-Transforms) + Three.js (WebGL, Bloom/FXAA) + GSAP** — alles lokal
gehandelt, läuft offline per Doppelklick. Bildschirmtext: Englisch (wie der Vortrag).

---

## Starten

**Variante A — Doppelklick:** `index.html` öffnen (keine ES-Module, damit funktioniert `file://`).

**Variante B — lokaler Server (empfohlen auf dem Pitch-Rechner):**

```powershell
./start.ps1          # startet http://127.0.0.1:8777 und öffnet den Browser
```

---

## Steuerung

| Eingabe | Wirkung |
|---|---|
| Scroll / Wheel | nächste / vorige Szene |
| `→` `←` · `PageUp/Dn` · `j` `k` | Szenenwechsel |
| `1`…`9` · `Pos1` `Ende` | direkt zu einer Szene |
| Leertaste oder `P` | **Kino-Modus** (selbstspielender Ablauf für die Bühne) |
| Ziehen mit der Maus | Kamera frei blicken (federt automatisch zurück) |
| Mausbewegung | Parallax der Kamera |
| `M` | Ton an/aus (synthetischer Hallen-Sound, keine Audiodateien) |
| `Q` | Qualität Hoch / Mittel / Niedrig (wenn der Beamer hakt) |
| Punkte rechts | direkt zu einer Szene – das einzige sichtbare Steuerelement |

**Für den Pitch bewusst entfernt:** Telemetrie-Block oben rechts, Hall-/Kamera-Karte unten links,
der gesamte untere Balken (Folienzahl, Kino, Ton, Qualität), die Tasten-Hinweiszeile sowie die
Phasen-Chips in Szene 02/06. Die Brennstadien laufen in Szene 06 automatisch durch; die
Werte stecken weiter in `js/world.js` und können jederzeit wieder eingeblendet werden.

---

## Szenen ↔ Sprechtext

| # | Szene | Flug | Was in der 3D-Welt passiert | Sprich darüber |
|---|---|---|---|---|
| 00 | Trust | vor verschlossenen Hallentüren | Türen fahren auf, Fokus | „LLMs provide a solution … but LLMs may fail … control at any cost“ |
| 01 | The Guard | an der Leitung entlang zur Guard-Hülle | Agent → Hülle → Controller, Pakete im Pfad | „we designed the guard … a manager … intervenes only when critical“ |
| 02 | The Stage | vom Gang bis zum God-View | 10 Racks, 200 Sensoren, 80 Aktuatoren, Phasen-Chips | „features that handle the specific fire scenario“ |
| 03 | Sensors 01 | Weben zwischen die Racks | **Sensorpunkte zittern (Rauschen), dann legt der Filter sie glatt** | „sensor fault tolerance … Bayesian filter … reduce the noise“ |
| 04 | Missing 01b | Nahansicht Rack 7 | **Sensoren sterben aus, Bogen CO₂ → O₂ zündet, Telemetrie markiert O₂ mit ≈** | „what happens if sensor values are totally missing … calculate oxygen from CO₂“ |
| 05 | Blacklist 02 | Blick auf die Guard-Hülle | **Alle Pakete werden an der Hülle blockiert, Aktuator rotiert kurz rot und bleibt aus** | „type 2 error … hallucinate … blacklisting with sensors“ |
| 06 | Fail-safe 03 | Ritt an Rack 7 | Brand; Guard-Regel zündet Alarm/Evac **vor** der Modellentscheidung; Latenz-Messer | „the model may be very slow … fail-safe default … used very carefully“ |
| 07 | Three things | God-View über Leitung + Audit-Kette | Wahrnehmung / Schutz / Geschwindigkeit | „we give a way to handle noise, prevent hallucinations, act quick“ |
| 08 | Thank you | Rückzug nach draußen | Feuer wird unterdrückt, Halle erlischt kontrolliert | „that's our guard, thank you“ |

Die drei Feature-Szenen (03, 04, 05, 06) nutzen eigene Welt-Zustände:
`WORLD.state.noise / filter / dead / derive / blockAll` — beim Szenenwechsel automatisch
zurückgesetzt, jede Szene baut ihren Zustand selbst auf.

---

## Inhaltliche Quellen (aus `../HackaTUM11-README-Package`)

* Challenge-Text & Anlage: `README.md`, `docs/specification/factory_model.md`
* 10 Racks · 200 Sensoren · 80 Aktuatoren · Sensor-/Aktorarten: `datacenter/code/simulation.md`
* Agent, `hermes3:8b`, Bearer-Token, `blocked`-Response: `docs/api/agent_contract.md`
* Fire-Zustandsautomat, Zündband 160–300 °C, Re-Ignition: `controller/EventEngine.py`
* Scoring `0.8·safety + 0.2·asset`, `FATAL_DOSE = 20`, TRAPPED ×2, Near-Miss 4: `controller/Scoring.py`
* Netzwerk-/VM-Setup: `QUICK-START.md`, `JUMP-START.md`

Telemetrie oben rechts wird **während des Flugs aus dem Fire-Level berechnet**. Die beiden
Messstrecken in den Feature-Szenen (Rauschen ±°C, Latenz Sekunden) sind **illustrativ** und im
Panel entsprechend gekennzeichnet — keine Benchmark-Aussage über die Challenge.

---

## Dateien

```
index.html      Aufbau + alle Texte der 9 Szenen (Englisch)
styles.css      Design-System: Petrol/Glut auf Graphit, Panels mit abgeschnittenen Ecken
fonts.css       Oswald (Display), IBM Plex Mono (Daten), Inter (Text) — lokal
fonts/          woff2
libs/           three r128 + EffectComposer/UnrealBloom/FXAA/Gamma, GSAP 3.12.5
js/world.js     Halle: Racks, Sensorpunkte (Rauschen/Filter/Ausfall/Ableitung), Rauch/Funken/Glut,
                Konduit mit Blocking, Personen, Audit-Kette; Regie-Fokus, Environment, Schatten
js/detail.js    Detailstufe (aufsteckbar): Kabeltrassen + Abgriffe, Traverse, Sprinkler, Rauchmelder,
                Leuchten, Wandrippen, Sockel, Griffe, Typenschilder, Lochblenden, Bodenplaketten,
                Feuerlöscher/Handdruckmelder, Schaltschrank, Werkzeugwagen — alle Texturen im Canvas
js/ui.js        Boot, Typo-Effekte, Folien-Index (Punkte), Holo-Labels, Sound
js/flight.js    Kurvenflug, Szenen-Choreografie, Input, Loop, Auto-Qualität
start.ps1       lokaler Server
```

---

## Kamera, Tempo, Lesbarkeit

* **Slideshow, keine Drohne**: pro Szene gibt es genau **eine** Kamerabeeinstellung (der letzte Punkt
  von `wp`/`look`). Der Wechsel ist eine gleichmäßige, distanzabhängige Fahrt (1,1–1,9 s,
  `power2.inOut`), die **vollständig unter einer weichen Blende** (`#veil`) liegt – man sieht den
  Schnitt und die neue Einstellung, aber keine rasante Bewegung. Kein Orbit, kein Bob, kein Banking,
  Parallax auf 0,05 reduziert, einhauchdünner Push-in (0,5 Einheiten in 10 s) hält das Bild lebendig.
  Nur der Flashover-Moment schüttelt kurz.
* Basis-Typografie skaliert mit der Bildschirmgröße (`html{font-size:clamp(15px … 25px)}`):
  Stichpunkte bleiben aus dem Saal lesbar. Texte sind kurz (Stichwortlisten), Titel groß.
  Rote Akzentzeilen (`.creed em`, `.bad`, `.dec-bad h4`) tragen einen langen harten Feuer-Schatten,
  damit sie vor heller Glut und auf weiten Flächen stehen bleiben.
* **Ein Abschnitt pro Folie (Regie)**: `SCENES[i].focus = [x, z]` plus `fAmt`/`fR` wandert mit der
  Blende auf den Abschnitt, den die Folie gerade erklärt (Guard-Hülle, Rack A3, Rack B4, das brennende
  Rack 7 …). `world.js` dimmt daraufhin alles Weitere: Rack-Gehäuse und LED-Leisten auf 22 %/14 %
  Grundhelligkeit, Blades in 0,22-s-Schüben, Deckenbalken und Streiflichter nach Abstand,
  Hemisphere/Key/Fill um bis zu 72 % zurück, Fog dichter, dazu ein weiches Spotlicht am fokussierten
  Abschnitt. Der Rest der Halle wird wirklich unwichtig — nicht nur dunkler gemalt.
* **Miniatur-Optik, dezent**: eigener ShaderPass zwischen Gamma und FXAA, der erst ab ~26 %
  Bildradius greift (leichte Unschärfe am Rand, Mitte knackscharf). Stärke 0,0022 + 0,0026 · Fokus,
  bei Qualität < Hoch aus.
* **Material realistischer**: prozedurale Equirect-Aufnahme → PMREM-`scene.environment`
  (`envMapIntensity` 0,12–0,34), weiche Schlagschatten von einer Key-Light, Rack-Front offen mit
  Rahmen statt zugezogener Platte, Geräte-Einsübe (0,92 × 0,085 × 1,24) bündig an der Gangseite,
  Griffe/Schlösser/Typenschilder (A1–B5), Kabelabgriffe rückseitig in die Rack-Oberkante.
  Brandlicht schwächer und kürzer getragen (13 statt 28, Distanz 24), Bloom 0,22 / Threshold 0,8.
* Keine Film-Körnung, keine Scanlines, kein Panel-Blur.
* Pixelbudget je Qualitätsstufe (Hoch ≤ 3,6 M Pixel), Bloom/FXAA/Staub abschaltbar,
  automatische Rückstufung unter 30 fps.
* `prefers-reduced-motion`: keine Drift, kein Shake, kein Partikelflug, nur Ein-/Ausblendungen.
* `gsap.ticker.lagSmoothing(0)`: Choreografie läuft in Realzeit, auch bei Framedrops.
* Tastaturbedienung vollständig; Szenenwahl über die Punktleiste rechts.

## Eigene Texte anpassen

Alle Inhalte stehen selbsterklärend in `index.html` pro Szene.
Kameraführung pro Szene in `js/flight.js` im `SCENES`-Array:
`wp` = Kamerapunkte, `look` = Blickpunkte – **der jeweilige letzte Punkt ist die feste Einstellung
dieser Szene**, die früheren Punkte sind nur Reserve. Dazu `fov`, `hold` (Sekunden im Kino-Modus),
`fire`, `doors`, `conduit`/`people`/`chain`/`lattice` und optionale `enter()`/`tick(sceneT)`-Haken.
`fire`, `conduit/people/chain/lattice` (Gruppen), `labels` (Holo-Labels), `phases` (Auto-Eskalation),
`enter/tick/exit` (Effekt-Momente).
