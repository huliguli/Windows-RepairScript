using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using WartungsToolbox.Kern;
using WartungsToolbox.Kern.Regeln;

namespace WartungsToolbox
{
    /// <summary>
    /// Die drei Wege von 8.5 neben dem einzelnen „Beheben“: „Etwas geht nicht“ (Leiter aus
    /// kern/Hilfe.cs), „Schutz verstärken“ (Punkte aus kern/Schutz.cs) und „Mehreres auf einmal
    /// beheben“ (Bündel).
    ///
    /// Gemeinsamer Gedanke: kein zweiter Ausführungsweg. Ein Schritt der Leiter und ein
    /// Schutzpunkt treten als gedachter Befund auf („hilfe:3“, „schutz:pua“), den der Host selbst
    /// aus dem Kern bildet; BefundFinden liefert ihn wie einen gemessenen. Vorschau, Bestätigung
    /// der Stufe 3, Sicherung, Nachweis, Verlauf und Rückgängig laufen deshalb durch denselben
    /// Code wie jede Maßnahme. Die Oberfläche nennt nie eine freie Kennung und nie einen
    /// Parameter, nur den Schlüssel; was dahinter steht, weiß allein der Host.
    /// </summary>
    public partial class ShellForm
    {
        // Die Leiter, die die Oberfläche gerade zeigt. Sie bleibt stehen, bis ein Thema neu geöffnet
        // wird: nach einer Maßnahme misst der Host neu, und eine neu berechnete Leiter hätte andere
        // Nummern als die Karten auf dem Bildschirm.
        volatile string _hilfeThema;
        volatile List<HilfeSchritt> _hilfeLeiter;

        /// <summary>Höchstens so viele Maßnahmen je Bündel; mehr hat kein Ergebnis, das noch jemand liest.</summary>
        const int BuendelMax = 40;

        // > 0, solange ein Bündel läuft: die Nummer seines laufenden Schritts. Maßnahmen mit eigenen
        // Teilschritten (Kontext.Fortschritt) dürfen den Balken des Bündels nicht zurücksetzen.
        volatile int _buendelSchritt;

        // ------------------------------------------------------------------ gedachte Befunde

        static bool IstHilfe(string schluessel) { return schluessel != null && schluessel.StartsWith(Hilfe.Vorsilbe, StringComparison.Ordinal); }
        static bool IstSchutz(string schluessel) { return schluessel != null && schluessel.StartsWith(Schutz.Vorsilbe, StringComparison.Ordinal); }

        /// <summary>Der gedachte Befund zu „hilfe:&lt;Nr&gt;“ oder „schutz:&lt;Punkt&gt;“; null, wenn es ihn nicht (mehr) gibt.</summary>
        Befund GedachterBefund(string schluessel)
        {
            if (IstHilfe(schluessel))
            {
                var leiter = _hilfeLeiter;
                int nr = 0;
                if (leiter == null || !Schritte.GanzeZahl(schluessel.Substring(Hilfe.Vorsilbe.Length), 0, leiter.Count - 1, out nr)) return null;
                HilfeSchritt s = leiter[nr];
                if (s.Art != HilfeSchritt.ArtMassnahme) return null;
                return new Befund
                {
                    Schluessel = schluessel, Titel = s.Titel, Satz = s.Warum, Quelle = "Hilfe", Zustand = Zustand.Warn,
                    Massnahmen = new List<string> { s.Kennung },
                    Parameter = new Dictionary<string, string>(s.Parameter, StringComparer.Ordinal),
                };
            }
            Schutzpunkt p = IstSchutz(schluessel) ? Schutz.Finde(schluessel.Substring(Schutz.Vorsilbe.Length)) : null;
            if (p == null) return null;
            return new Befund
            {
                Schluessel = schluessel, Titel = p.Titel, Satz = p.Nutzen, Quelle = "Schutz", Zustand = Zustand.Warn,
                Bereich = Bereich.Sicherheit,
                Massnahmen = new List<string> { Schutz.Kennung },
                Parameter = new Dictionary<string, string>(StringComparer.Ordinal) { { Schutz.Parameter, p.Schluessel } },
            };
        }

        /// <summary>null, wenn der Schutzpunkt hier einzuschalten ist; sonst der Satz, warum nicht (nur für „schutz:…“).</summary>
        string SchutzAbsage(string schluessel)
        {
            if (!IstSchutz(schluessel)) return null;
            string punkt = schluessel.Substring(Schutz.Vorsilbe.Length);
            return Schutz.Einschaltbar(_bild, punkt) ? null : Schutz.Stand(_bild, punkt).Satz + " Es gibt hier nichts einzuschalten.";
        }

        // ------------------------------------------------------------------ Etwas geht nicht

        void HilfeThemenSenden()
        {
            UiPost(new { type = "hilfeThemen", themen = Hilfe.Themen().Select(t => new { schluessel = t.Schluessel, titel = t.Titel, satz = t.Satz, symbol = t.Symbol }).ToArray() });
        }

        /// <summary>
        /// Befehl „hilfeThema“: die Leiter zu einem Thema. Sie braucht ein Systembild; läuft der erste
        /// Blick noch, wird er abgewartet, gab es keinen, misst der Host jetzt (ohne Rechte, lesend).
        /// </summary>
        void HilfeOeffnen(string thema)
        {
            HilfeThema t = Hilfe.Thema(thema);
            if (t == null)
            {
                AppLog.Warn("Hilfe: unbekanntes Thema „" + (thema ?? "") + "“.");
                UiPost(new { type = "flowError", message = "Dieses Thema kennt die Hilfe nicht; bitte wählen Sie eines aus der Liste." });
                return;
            }
            MitSystembild("hilfe", "die Hilfe zu „" + t.Titel + "“", delegate
            {
                List<HilfeSchritt> leiter = Hilfe.Leiter(t.Schluessel, _bild);
                _hilfeLeiter = leiter;
                _hilfeThema = t.Schluessel;
                AppLog.Info("Hilfe „" + t.Titel + "“ geöffnet: " + leiter.Count + " Schritte.");
                UiPost(new
                {
                    type = "hilfe",
                    thema = new { schluessel = t.Schluessel, titel = t.Titel, satz = t.Satz, symbol = t.Symbol },
                    schritte = leiter.Select((s, i) =>
                    {
                        Massnahme m = s.Art == HilfeSchritt.ArtMassnahme ? Massnahmen.Finde(s.Kennung) : null;
                        return new
                        {
                            art = s.Art,
                            titel = s.Titel,
                            warum = s.Warum,
                            schluessel = Hilfe.Vorsilbe + i,
                            kennung = s.Kennung,
                            stufe = m != null ? m.Stufe : 0,
                            dauer = m != null ? m.DauerSekunden : 0,
                            werkzeug = s.Werkzeug,
                            ziel = s.Ziel,
                            knopf = s.Knopf,
                        };
                    }).ToArray(),
                });
            });
        }

        /// <summary>Befehl „ansichtOeffnen“: eine Einstellungsseite von Windows, nur aus der festen Liste in kern/Hilfe.cs.</summary>
        void AnsichtOeffnen(string ziel)
        {
            string adresse = Hilfe.AnsichtAdresse(ziel);
            if (adresse == null)
            {
                AppLog.Warn("Ansicht „" + (ziel ?? "") + "“ nicht geöffnet: keine feste Zuordnung.");
                UiPost(new { type = "flowError", message = "Die Ansicht „" + (ziel ?? "") + "“ kennt dieses Programm nicht; es wurde nichts geöffnet." });
                return;
            }
            AppLog.Info("Ansicht „" + ziel + "“ geöffnet (" + adresse + ", im Nutzerkontext).");
            Shell.OeffneImNutzerkontext(adresse);
        }

        /// <summary>
        /// Befehl „hilfeErgebnis“: der Nutzer sagt, ob es wieder geht. Das steht im Verlauf, weil es
        /// beim nächsten Mal die nützlichste Zeile ist: welcher Schritt damals geholfen hat.
        /// </summary>
        void HilfeErgebnis(int schritt, bool geholfen)
        {
            HilfeThema t = Hilfe.Thema(_hilfeThema);
            var leiter = _hilfeLeiter;
            if (t == null || leiter == null) return;
            HilfeSchritt s = schritt >= 0 && schritt < leiter.Count ? leiter[schritt] : null;
            string satz = geholfen
                ? (s == null ? "Geht wieder" : "Geht wieder nach Schritt " + (schritt + 1) + ": „" + s.Titel + "“")
                : "Nach " + leiter.Count + " Schritten noch nicht behoben";
            AppLog.Info("Hilfe „" + t.Titel + "“: " + satz + ".");
            History.Add("Hilfe: " + t.Titel, geholfen ? "good" : "warn", satz, 0);
        }

        /// <summary>
        /// Führt tun aus, sobald ein Systembild da ist, außerhalb des Threads der Oberfläche. Fehlt es
        /// (erster Blick gescheitert), misst dieser Weg selbst; scheitert auch das, kommt eine Meldung.
        /// </summary>
        void MitSystembild(string kennung, string was, Action tun)
        {
            var t = new Thread(delegate ()
            {
                try
                {
                    var g = _glanceThread;
                    if (_bild == null && g != null && g.IsAlive) g.Join(120 * 1000);
                    if (_bild == null && !FlowRunning) { Messen(); Bewerten(); }
                    if (_bild == null) throw new InvalidOperationException("Es liegt noch keine Messung vor");
                    tun();
                }
                catch (Exception ex)
                {
                    AppLog.Error("Ansicht " + kennung, ex);
                    UiPost(new { type = "flowError", message = "Für " + was + " fehlt eine Messung dieses PCs (" + ex.Message.TrimEnd('.') + "). Bitte starten Sie zuerst „PC prüfen“." });
                }
            }) { IsBackground = true, Name = kennung };
            t.Start();
        }

        [DllImport("user32.dll")] static extern IntPtr GetShellWindow();

        /// <summary>
        /// Der Helfer hat die Oberfläche beendet, Windows hat sie aber nicht von selbst neu gestartet
        /// (AutoRestartShell aus). Der Host läuft im Konto des Nutzers ohne erhöhte Rechte, also
        /// startet er sie: Desktop und Taskleiste dürfen nie als Administrator laufen.
        /// </summary>
        void TaskleisteNachstarten(PlanErgebnis erg)
        {
            if (erg.Wert(Massnahmen.ShellFehlt) != "1") return;
            Shell.OeffneImNutzerkontext(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"));
            for (int i = 0; i < 60 && GetShellWindow() == IntPtr.Zero; i++) Thread.Sleep(250);
            bool da = GetShellWindow() != IntPtr.Zero;
            AppLog.Info("Taskleiste im Konto des Nutzers nachgestartet: " + (da ? "läuft" : "nach 15 s nicht da") + ".");
            erg.Werte[WertNachweisBestanden] = da ? "1" : "0";
            erg.Werte[WertNachweisSatz] = da
                ? "Desktop, Taskleiste und Startmenü wurden neu gestartet; Ihre offenen Programme laufen weiter."
                : "Die Taskleiste ist nach 30 Sekunden noch nicht wieder da; drücken Sie Strg+Umschalt+Esc, dann „Neuen Task ausführen“ und geben Sie explorer ein.";
            if (!da) return;
            erg.Exit = PlanErgebnis.Ok;
            erg.Problem = false;
        }

        // ------------------------------------------------------------------ Schutz verstärken

        /// <summary>Befehl „schutzZeigen“: alle Schutzpunkte mit ihrem heutigen Stand.</summary>
        void SchutzZeigen()
        {
            MitSystembild("schutz", "die Ansicht „Schutz verstärken“", delegate
            {
                UiPost(new
                {
                    type = "schutz",
                    kennung = Schutz.Kennung,
                    erhoeht = _bild.Erhoeht,
                    punkte = Schutz.Alle().Select(p =>
                    {
                        Schutzstand st = Schutz.Stand(_bild, p.Schluessel);
                        return new
                        {
                            schluessel = Schutz.Vorsilbe + p.Schluessel,
                            titel = p.Titel,
                            nutzen = p.Nutzen,
                            nachteil = p.Nachteil,
                            zustand = st.Zustand,
                            satz = st.Satz,
                            schaltbar = Schutz.Einschaltbar(_bild, p.Schluessel),
                            empfohlen = p.Empfohlen,
                        };
                    }).ToArray(),
                });
            });
        }

        // ------------------------------------------------------------------ Bündel

        sealed class BuendelPosten
        {
            public Massnahme M;
            public Befund B;
            public Dictionary<string, string> Parameter;
            public string Titel;
            public PlanErgebnis Erg;
            public double Sekunden;
        }

        /// <summary>
        /// Befehl „buendelVorschau“: was sich aus dem letzten Ergebnis auf einmal beheben ließe. Je
        /// Problem genau eine Maßnahme, die mit der niedrigsten Stufe; Stufe 3 nie, die verlangt ihre
        /// eigene Vorschau mit Häkchen. Fragen und abgehakte Befunde zählen nicht: dort hat der Nutzer
        /// das Wort. Vorgewählt ist nur Stufe 1 (gefahrlos, kein Rückweg nötig).
        /// </summary>
        void BuendelVorschau()
        {
            var posten = new List<BuendelPosten>();
            var gesehen = new HashSet<string>(StringComparer.Ordinal);
            foreach (Befund b in Alle.AlleBefunde(_ergebnisse).Where(b => b.IstProblem && b.Frage == null && b.Massnahmen != null))
            {
                BuendelPosten bester = null;
                foreach (string k in b.Massnahmen)
                {
                    BuendelPosten p;
                    if (BuendelPruefen(k, b.Schluessel, out p) == null && (bester == null || p.M.Stufe < bester.M.Stufe)) bester = p;
                }
                if (bester != null && gesehen.Add(bester.M.Kennung + "|" + ParameterText(bester.Parameter))) posten.Add(bester);
            }
            posten = Reihenfolge(posten).Take(BuendelMax).ToList();
            UiPost(new
            {
                type = "buendelVorschau",
                posten = posten.Select(p => new
                {
                    kennung = p.M.Kennung,
                    schluessel = p.B.Schluessel,
                    titel = p.Titel,
                    befund = p.B.Titel,
                    risiko = p.M.Risiko,
                    stufe = p.M.Stufe,
                    dauer = p.M.DauerSekunden,
                    neustart = p.M.Neustart,
                    vorgewaehlt = p.M.Stufe <= 1,
                }).ToArray(),
            });
        }

        /// <summary>Dieselbe Prüfung wie bei der einzelnen Maßnahme, dazu: keine Stufe 3. null = passt.</summary>
        string BuendelPruefen(string kennung, string schluessel, out BuendelPosten posten)
        {
            posten = null;
            Massnahme m; Befund b; Dictionary<string, string> parameter;
            string grund = MassnahmePruefen(kennung, schluessel, out m, out b, out parameter);
            if (grund != null) return grund;
            if (m.Stufe >= Massnahme.StufeUnumkehrbar)
                return "„" + m.Titel + "“ lässt sich nicht umkehren und läuft deshalb nur einzeln, mit Vorschau und Häkchen.";
            posten = new BuendelPosten { M = m, B = b, Parameter = parameter, Titel = Schutz.TitelMit(m, parameter) };
            return null;
        }

        /// <summary>
        /// Der Wiederherstellungspunkt zuerst (er soll den Stand VOR allem anderen festhalten), dann nach
        /// Stufe, was einen Neustart braucht zuletzt. OrderBy ist stabil: sonst bleibt die Reihenfolge.
        /// </summary>
        static IEnumerable<BuendelPosten> Reihenfolge(IEnumerable<BuendelPosten> posten)
        {
            return posten.OrderBy(p => p.M.Kennung == Kern.Regeln.Datentraeger.MPunktAnlegen ? 0 : 1)
                         .ThenBy(p => p.M.Neustart ? 1 : 0).ThenBy(p => p.M.Stufe);
        }

        /// <summary>
        /// Befehl „buendelAusfuehren“ mit einer Liste aus Kennung und Befundschlüssel. Jeder Posten
        /// geht noch einmal durch dieselbe Prüfung; passt einer nicht, startet nichts: der Nutzer hat
        /// genau diese Liste bestätigt, nicht einen Rest davon.
        /// </summary>
        void BuendelAusfuehren(Dictionary<string, object> nachricht)
        {
            object roh;
            var liste = nachricht.TryGetValue("posten", out roh) ? roh as object[] : null;
            var posten = new List<BuendelPosten>();
            string grund = liste == null || liste.Length == 0 ? "Es ist nichts ausgewählt; es wurde nichts geändert."
                         : liste.Length > BuendelMax ? "Es sind mehr als " + BuendelMax + " Maßnahmen ausgewählt; es wurde nichts geändert." : null;
            var gesehen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; grund == null && i < liste.Length; i++)
            {
                var e = liste[i] as Dictionary<string, object>;
                BuendelPosten p = null;
                grund = e == null ? "Die Auswahl ist unlesbar; es wurde nichts geändert." : BuendelPruefen(Str(e, "kennung"), Str(e, "schluessel"), out p);
                if (grund == null && gesehen.Add(p.M.Kennung + "|" + ParameterText(p.Parameter))) posten.Add(p);
            }
            if (grund != null)
            {
                AppLog.Warn("Bündel nicht gestartet: " + grund);
                UiPost(new { type = "flowError", message = grund });
                return;
            }
            string titel = posten.Count == 1 ? posten[0].Titel : posten.Count + " Maßnahmen";
            if (StartAbgelehnt("Bündel „" + titel + "“")) return;
            _flowCancel = false;
            AppLog.Info("Bündel gestartet: " + string.Join(", ", posten.Select(p => p.M.Kennung)) + ".");
            posten = Reihenfolge(posten).ToList();
            _flowThread = new Thread(delegate () { BuendelWorker(posten, titel); }) { IsBackground = true, Name = "buendel" };
            _flowBeginnUtc = DateTime.UtcNow;
            _flowThread.Start();
        }

        /// <summary>
        /// Ein Plan je Posten auf demselben Ausführer (ein UAC-Dialog), dann einmal nachmessen und je
        /// Posten Nachweis, Protokollzeile und Verlaufseintrag mit eigener Sicherung. Eine
        /// gescheiterte Maßnahme hält die übrigen nicht auf; ein Abbruch und ein weggebrochener
        /// Helfer schon. Was davor fertig wurde, bekommt trotzdem seinen Nachweis.
        /// </summary>
        void BuendelWorker(List<BuendelPosten> posten, string titel)
        {
            const string kennung = "buendel";
            try
            {
                int gesamt = posten.Count + 2;
                UiPost(new { type = "flowStart", mode = kennung, total = gesamt, titel = titel });
                ErstbefundAbwarten();
                if (_protokoll == null) _protokoll = new Protokoll(Protokoll.NeueLaufId());
                _protokoll.Schreibe(Protokoll.Host, Protokoll.Anfang, kennung, "Bündel mit " + posten.Count + " Maßnahmen gestartet",
                    new { massnahmen = posten.Select(p => p.M.Kennung).ToArray(), befunde = posten.Select(p => p.B.Schluessel).ToArray() });

                bool dialog = !HelferClient.Verbunden && !HelferClient.Abnahmeweg;
                FlowStep(1, dialog ? "Windows fragt nach Administratorrechten" : posten[0].Titel);
                IAusfuehrer a = AusfuehrerHolen("das Beheben", kennung);
                if (a == null) return;
                if (_flowCancel) { FlowCancelled(); return; }

                string ausgelassen = null;
                for (int i = 0; i < posten.Count && ausgelassen == null; i++)
                {
                    BuendelPosten p = posten[i];
                    _buendelSchritt = i + 1;
                    FlowStep(i + 1, p.Titel);
                    var uhr = System.Diagnostics.Stopwatch.StartNew();
                    var plan = Plan.Neu(p.Titel);
                    var schritt = new PlanSchritt { Kennung = p.M.Kennung };
                    foreach (var kv in p.Parameter) schritt.Parameter[kv.Key] = kv.Value;
                    plan.Schritte.Add(schritt);
                    p.Erg = PlanAusfuehren(a, plan, p.M.Kennung);
                    p.Sekunden = uhr.Elapsed.TotalSeconds;
                    if (_flowCancel || p.Erg.Abgebrochen || p.Erg.Exit == PlanErgebnis.AbgebrochenExit) ausgelassen = "abgebrochen";
                    else if (p.Erg.Exit == PlanErgebnis.Ausnahme && !HelferClient.Verbunden) ausgelassen = "der Helfer ist nicht mehr da";
                }
                _buendelSchritt = 0;

                // Nichts fertig geworden und nichts gesichert: das ist ein gewöhnlicher Abbruch.
                if (ausgelassen == "abgebrochen" && posten.All(p => p.Erg == null || (NichtGelaufen(p.Erg) && SicherungName(p.Erg.Wert(WertSicherungDatei)) == null)))
                {
                    FlowCancelled();
                    return;
                }

                FlowStep(gesamt - 1, "Ihr PC wird erneut gelesen");
                Messen(false);
                FlowStep(gesamt, "Das Ergebnis wird zusammengestellt");
                Bewerten();

                var karten = new List<object>();
                bool neustart = false;
                foreach (BuendelPosten p in posten)
                {
                    if (p.Erg == null)
                    {
                        karten.Add(new { titel = p.Titel, kennung = p.M.Kennung, schluessel = p.B.Schluessel, bestanden = false, ausgelassen = true, satz = "Nicht gelaufen: " + ausgelassen + ". Es wurde nichts geändert." });
                        continue;
                    }
                    bool jetzt;
                    karten.Add(PostenNachweisen(p.M, p.Titel, p.B, p.Parameter, p.Erg, p.Sekunden, out jetzt));
                    neustart |= jetzt;
                }
                AbbruchNachPruefungMelden();
                PublishResult(kennung, null, neustart, new { titel = titel, posten = karten.ToArray() });
            }
            catch (Exception ex)
            {
                AppLog.Error("Bündel fehlgeschlagen", ex);
                FlowFehler(kennung, "Das Beheben konnte nicht abgeschlossen werden; was schon erledigt ist, steht in den Zeilen darüber und im Verlauf. Sie können es jederzeit erneut versuchen.", ex.Message);
            }
            finally { _buendelSchritt = 0; }
        }

        static bool NichtGelaufen(PlanErgebnis e) { return e.Exit != PlanErgebnis.Ok && e.Exit != PlanErgebnis.MitProblem; }
    }
}
