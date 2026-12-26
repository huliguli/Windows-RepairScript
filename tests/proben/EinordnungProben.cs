using System.Collections.Generic;
using System.Linq;
using WartungsToolbox.Kern;
using WartungsToolbox.Kern.Regeln;

namespace WartungsToolbox.Proben
{
    /// <summary>
    /// Proben fuer die Fehlalarme, die am 26.12.2026 aus 170 echten Laeufen des Betreibers
    /// abgelesen wurden (v8.4.0), und fuer kern/Regeln/Einordnung.cs:
    ///
    ///  (a) Anlauf: ein Geraetefehler in Minute 1 nach dem Start hat kein Urteil und keine Massnahme;
    ///      derselbe Fehler in Minute 10 ist bad. Ohne Startzeit gilt nie "Anlauf".
    ///  (b) Abhaken: die Antwort gilt fuer genau den Stand in der Kennung; ein neuer Stand meldet sich.
    ///  (c) Update: ein Erfolg NACH dem letzten Fehlschlag erledigt ihn, einer davor nicht.
    ///  (d) Speicherplatz: der Anteil zaehlt nur, solange auch die absolute Zahl klein ist.
    ///  (e) Reparatur der Windows-Dateien nur mit einem Beleg gegen Windows selbst.
    ///  (f) Vollscan nach dem Fund erledigt die Warnung, einer davor nicht.
    ///  (g) Windows 11 26H2 (Build 26300) steht in der Support-Tabelle.
    /// </summary>
    public static class EinordnungProben
    {
        const string Karte = @"PCI\VEN_10DE&DEV_2684&SUBSYS_00000000&REV_A1\4&1A2B3C4D&0&0009";
        const string Software = @"SWD\SYNTHETICGAMEPADENUM\SYNTHETICGAMEPAD0";
        const string Jetzt = "2026-12-26T10:00:00Z";
        const long GB = 1073741824;

        public static void Laufen(Harness h)
        {
            var alle = new List<Befund>();
            Anlauf(h, alle);
            AnlaufNetz(h, alle);
            Abhaken(h, alle);
            UpdateErledigt(h, alle);
            Platz(h, alle);
            Reparatur(h, alle);
            Vollscan(h, alle);
            Support(h, alle);

            h.Gruppe("Einordnung: Saetze aller Befunde tragen Zahl, Bedingung oder Absage");
            h.Ist("Grundmenge: mindestens 15 Befunde gesammelt", alle.Count >= 15, alle.Count.ToString());
            h.SaetzeTragen(alle);
        }

        /// <summary>Kleinstes Bild mit Aufzeichnungszeit; jede Gruppe pflanzt nur, was sie braucht.</summary>
        static Systembild Leer()
        {
            var s = new Systembild { AufgezeichnetUtc = Jetzt };
            s.Windows.Build = 26300; s.Windows.Edition = "Professional"; s.Windows.ProduktTyp = 1; s.Windows.DisplayVersion = "26H2";
            return s;
        }

        static Systembild MitGeraet(string instanz, int code, string start)
        {
            var s = Leer();
            s.Windows.LetzterStartUtc = start;
            s.Geraete.Add(new Geraet { InstanzId = instanz, Name = "Beispielgerät", Klasse = "Display", Present = true, ProblemCode = code });
            for (int i = 0; i < 5; i++) s.Geraete.Add(new Geraet { InstanzId = @"PCI\VEN_0000&DEV_000" + i + @"\1", Name = "Gerät " + i, Present = true, ProblemCode = 0 });
            return s;
        }

        // ---------------------------------------------------------------- (a)

        static void Anlauf(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (a): Geraetefehler in den ersten 10 Minuten nach dem Start: kein Urteil, keine Massnahme");
            string key = "geraet.problem." + Karte;
            // Minute 1: Code 18 (Treiber neu installieren) waere sonst bad mit "Treiber neu installieren".
            var erg = h.Pruefen(MitGeraet(Karte, 18, "2026-12-26T09:59:00Z"));
            var b = Harness.Einer(erg, key);
            h.Ist("Minute 1: unknown", b != null && b.Zustand == Zustand.Unknown, b == null ? "null" : b.Zustand);
            h.Ist("Minute 1: keine Massnahme (vorher: Treiber neu installieren)", b != null && b.Massnahmen.Count == 0, b == null ? "null" : string.Join(",", b.Massnahmen));
            h.Ist("Minute 1: Satz nennt eine Minute und 10 Minuten, Rat sagt noch einmal pruefen", b != null && b.Satz.Contains("seit einer Minute") && b.Satz.Contains("ab 10 Minuten") && b.Rat.Contains("noch einmal"), b == null ? "null" : b.Satz);
            var hw = Harness.Bereich(erg, Bereich.Hardware);
            h.Ist("Bereich Geraete: unknown, nicht ok und nicht bad", hw.Zustand == Zustand.Unknown, hw.Zustand);
            h.Ist("Fehlend nennt den Punkt und den Grund", hw.Fehlend.Any(f => f.Contains("Treiberproblem") && f.Contains("10 Minuten")), string.Join("; ", hw.Fehlend));
            h.Ist("Host sieht in 9 Minuten nach", Einordnung.NachmessenInMinuten(MitGeraet(Karte, 18, "2026-12-26T09:59:00Z"), erg) == 9.0);
            alle.AddRange(Harness.Befunde(erg, Bereich.Hardware));

            // Genau 10 Minuten: das Urteil gilt, die Massnahme ist da.
            var s10 = MitGeraet(Karte, 18, "2026-12-26T09:50:00Z");
            var erg10 = h.Pruefen(s10);
            var b10 = Harness.Einer(erg10, key);
            h.Ist("Gegenprobe Minute 10: bad mit geraet.treiber.neu", b10 != null && b10.Zustand == Zustand.Bad && b10.Massnahmen.Contains(Kern.Regeln.Hardware.MTreiberNeu), b10 == null ? "null" : b10.Zustand);
            h.Ist("Gegenprobe Minute 10: nichts nachzumessen", !Einordnung.NachmessenInMinuten(s10, erg10).HasValue);
            alle.AddRange(Harness.Befunde(erg10, Bereich.Hardware));
            // 9 Minuten 59 Sekunden liegen noch davor.
            h.Ist("9 min 59 s: noch unknown", Harness.Einer(h.Pruefen(MitGeraet(Karte, 18, "2026-12-26T09:50:01Z")), key).Zustand == Zustand.Unknown);
            // Ohne Startzeit oder mit einer Startzeit in der Zukunft (Uhr verstellt) wird nichts entschaerft.
            h.Ist("ohne Startzeit: bad", Harness.Einer(h.Pruefen(MitGeraet(Karte, 18, null)), key).Zustand == Zustand.Bad);
            h.Ist("Startzeit in der Zukunft: bad", Harness.Einer(h.Pruefen(MitGeraet(Karte, 18, "2026-12-26T10:05:00Z")), key).Zustand == Zustand.Bad);
            // Eine Frage (Code 22) ist kein Fehler und bleibt auch im Anlauf stehen.
            var frage = Harness.Einer(h.Pruefen(MitGeraet(Karte, 22, "2026-12-26T09:59:00Z")), key);
            h.Ist("Code 22 in Minute 1: die Frage bleibt", frage != null && frage.Frage != null);
            // Was mit dem Start nichts zu tun hat, wird nicht entschaerft.
            var platz = MitGeraet(Karte, 0, "2026-12-26T09:59:00Z");
            platz.Volumes.Add(Volume("C", 500, 5));
            h.Ist("volles Laufwerk in Minute 1: bad bleibt bad", Harness.Einer(h.Pruefen(platz), "speicherplatz.C").Zustand == Zustand.Bad);

            // Software-Geraet: Warnung statt Problem; echte Hardware bleibt bad.
            var sw = Harness.Einer(h.Pruefen(MitGeraet(Software, 10, "2026-12-26T08:00:00Z")), "geraet.problem." + Software);
            h.Ist("SWD-Geraet Code 10: warn, abhakbar mit dem Code", sw != null && sw.Zustand == Zustand.Warn && sw.Abhaken == "befund:geraet.problem." + Software + ":10", sw == null ? "null" : sw.Zustand + " " + sw.Abhaken);
            h.Ist("PCI-Geraet Code 10: bad", Harness.Einer(h.Pruefen(MitGeraet(Karte, 10, "2026-12-26T08:00:00Z")), key).Zustand == Zustand.Bad);
            if (sw != null) alle.Add(sw);
        }

        static void AnlaufNetz(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (a2): Netzfehler kurz nach dem Start");
            var s = h.Bild("gepflanzt-netz-gateway-tot.json"); if (s == null) return;
            var vorher = Harness.Einer(h.Pruefen(s), "netz.sonde.gateway");
            h.Ist("Grundmenge: ohne Startzeit bad", vorher != null && vorher.Zustand == Zustand.Bad);
            s.Windows.LetzterStartUtc = Zeit.Utc(Zeit.Lesen(s.AufgezeichnetUtc).Value.AddMinutes(-2));
            var erg = h.Pruefen(s);
            var b = Harness.Einer(erg, "netz.sonde.gateway");
            h.Ist("Minute 2: unknown, Satz nennt 2 Minuten", b != null && b.Zustand == Zustand.Unknown && b.Satz.Contains("seit 2 Minuten"), b == null ? "null" : b.Satz);
            h.Ist("Bereich Netzwerk unknown", Harness.Bereich(erg, Bereich.Netz).Zustand == Zustand.Unknown, Harness.Bereich(erg, Bereich.Netz).Zustand);
            alle.AddRange(Harness.Befunde(erg, Bereich.Netz));
        }

        // ---------------------------------------------------------------- (b)

        static void Abhaken(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (b): abgehakt gilt fuer genau diesen Stand");
            var s = h.Bild("gepflanzt-stabilitaet-blauschirm.json"); if (s == null) return;
            var b = Harness.Einer(h.Pruefen(s), "stabilitaet.blauschirm");
            h.Ist("Grundmenge: ein Blauschirm, warn, abhakbar", b != null && b.Zustand == Zustand.Warn && b.Abhaken != null, b == null ? "null" : b.Abhaken);
            if (b == null || b.Abhaken == null) return;
            var e = new Entscheidungen();
            e.Setze(b.Abhaken, Entscheidungen.Absicht, Jetzt);
            var erg = h.Pruefen(s, e);
            var a = Harness.Einer(erg, "stabilitaet.blauschirm");
            h.Ist("abgehakt: absicht, kein Problem mehr", a.Zustand == Zustand.Absicht && !a.IstProblem, a.Zustand);
            h.Ist("abgehakt: Rat und Massnahmen weg, die Kennung bleibt (Weg zurueck)", a.Rat == null && a.Massnahmen.Count == 0 && a.Abhaken == b.Abhaken);
            h.Ist("abgehakt: Detail nennt den Zustand ohne Abhaken", a.Detail.Any(d => d.Contains("abgehakt") && d.Contains("„warn“")), string.Join(" | ", a.Detail));
            h.Ist("abgehakt: Satz bleibt woertlich stehen", a.Satz == b.Satz);
            h.Ist("IstAbgehakt: ja fuer den abgehakten, nein fuer den offenen Befund", Einordnung.IstAbgehakt(a) && !Einordnung.IstAbgehakt(b) && !Einordnung.IstAbgehakt(null));
            alle.Add(a);

            // Eine beantwortete Frage (Code 22) ist "so gewollt", nicht "abgehakt"; sie traegt ihre
            // Frage-Kennung, damit die Oberflaeche "Noch einmal fragen" anbieten kann. Vergessen = Frage wieder da.
            var geraet = MitGeraet(Karte, 22, "2026-12-26T08:00:00Z");
            string frageId = Harness.Einer(h.Pruefen(geraet), "geraet.problem." + Karte).Frage.Id;
            var ge = new Entscheidungen(); ge.Setze(frageId, Entscheidungen.Absicht, Jetzt);
            var gewollt = Harness.Einer(h.Pruefen(geraet, ge), "geraet.problem." + Karte);
            h.Ist("Code 22 so gewollt: absicht, Kennung der Frage, nicht abgehakt", gewollt.Zustand == Zustand.Absicht && gewollt.Abhaken == frageId && !Einordnung.IstAbgehakt(gewollt), gewollt.Abhaken);
            ge.Vergiss(frageId);
            h.Ist("Code 22 vergessen: die Frage ist wieder da", Harness.Einer(h.Pruefen(geraet, ge), "geraet.problem." + Karte).Frage != null);

            // Der naechste Blauschirm hat einen anderen Zeitpunkt: die alte Antwort gilt nicht mehr.
            var ev = s.Ereignisse.Von("Microsoft-Windows-Kernel-Power", 41).First(x => x.FeldZahl("BugcheckCode", 0) != 0);
            ev.ZeitUtc = Zeit.Utc(Zeit.Lesen(ev.ZeitUtc).Value.AddHours(5));
            var neu = Harness.Einer(h.Pruefen(s, e), "stabilitaet.blauschirm");
            h.Ist("Gegenprobe: neuer Zeitpunkt meldet sich wieder", neu.Zustand == Zustand.Warn && neu.Abhaken != b.Abhaken, neu.Zustand);

            // Eine Antwort "reparieren" unter derselben Kennung ist kein Abhaken.
            var r = new Entscheidungen(); r.Setze(neu.Abhaken, Entscheidungen.Reparieren, Jetzt);
            h.Ist("Antwort reparieren hakt nichts ab", Harness.Einer(h.Pruefen(s, r), "stabilitaet.blauschirm").Zustand == Zustand.Warn);

            // Stufen: 52 Startprogramme abgehakt heisst Ruhe bis 64.
            h.Ist("Bis(52) = bis64, Bis(64) = bis64, Bis(65) = bis128, Bis(3) = bis4, Bis(1) = bis1, Bis(0) = bis1",
                Einordnung.Bis(52) == "bis64" && Einordnung.Bis(64) == "bis64" && Einordnung.Bis(65) == "bis128" && Einordnung.Bis(3) == "bis4" && Einordnung.Bis(1) == "bis1" && Einordnung.Bis(0) == "bis1");
            h.Ist("Bis(int.MaxValue) endet", Einordnung.Bis(int.MaxValue) == "bis1073741824");

            // Was nie abhakbar ist: volles Laufwerk und ausgeschalteter Schutz, auch mit passender Antwort.
            var voll = Leer(); voll.Volumes.Add(Volume("C", 500, 5));
            var ev2 = new Entscheidungen(); ev2.Setze(Einordnung.Kennung("speicherplatz.C"), Entscheidungen.Absicht, Jetzt);
            var vb = Harness.Einer(h.Pruefen(voll, ev2), "speicherplatz.C");
            h.Ist("volles Laufwerk: keine Kennung, bleibt bad trotz Antwort", vb.Abhaken == null && vb.Zustand == Zustand.Bad);
            var schutz = h.Bild("gepflanzt-sicherheit-echtzeit-aus.json");
            if (schutz != null)
                h.Ist("Schutz aus: kein bad-Befund der Sicherheit ist abhakbar", Harness.Befunde(h.Pruefen(schutz), Bereich.Sicherheit).Any(x => x.Zustand == Zustand.Bad)
                    && Harness.Befunde(h.Pruefen(schutz), Bereich.Sicherheit).Where(x => x.Zustand == Zustand.Bad).All(x => x.Abhaken == null));
            var aktiv = h.Bild("gepflanzt-sicherheit-fund-aktiv.json");
            if (aktiv != null)
                h.Ist("aktiver Schaedling: nicht abhakbar", Harness.AlleMit(h.Pruefen(aktiv), "sicherheit.fund.aktiv").Any() && Harness.AlleMit(h.Pruefen(aktiv), "sicherheit.fund.aktiv").All(x => x.Abhaken == null));

            // Ausschluss eines Laufwerks und Konto ohne Kennwortpflicht: der Schluessel allein ist der Stand.
            var lw = h.Bild("gepflanzt-sicherheit-ausschluss-laufwerk.json");
            if (lw != null)
            {
                var x = Harness.Einer(h.Pruefen(lw), "sicherheit.ausschluss.laufwerk.");
                h.Ist("Laufwerks-Ausschluss: abhakbar unter seinem Schluessel", x != null && x.Abhaken == "befund:" + x.Schluessel, x == null ? "null" : x.Abhaken);
            }
            var ko = h.Bild("gepflanzt-sicherheit-konto-ohne-kennwort.json");
            if (ko != null)
            {
                var x = Harness.Einer(h.Pruefen(ko), "sicherheit.konto.ohnekennwort.");
                h.Ist("Konto: abhakbar; der Satz behauptet nicht, dass kein Kennwort gesetzt ist", x != null && x.Abhaken == "befund:" + x.Schluessel && x.Satz.Contains("ist keines gesetzt") && x.Detail.Any(d => d.Contains("verrät Windows nicht")), x == null ? "null" : x.Satz);
                if (x != null) alle.Add(x);
            }
        }

        // ---------------------------------------------------------------- (c)

        static void UpdateErledigt(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (c): ein Update, das spaeter doch installiert wurde, ist kein Fehlschlag mehr");
            const string Id = "03095886-2dee-4e03-a436-a7de29d7a647";
            const string Titel = "2026-12 Sicherheitsupdate (KB5135566) (26300.10248)";
            System.Func<Systembild> bild = () =>
            {
                var s = Leer();
                s.Ereignisse.BeginnSystemUtc = "2026-11-03T18:45:34Z";
                s.WindowsUpdate.LetzteSucheUtc = Jetzt; s.WindowsUpdate.LetztesSicherheitsupdateUtc = "2026-12-10T00:00:00Z";
                s.WindowsUpdate.FehlschlaegeLog.Add(new UpdateFehler { ZeitUtc = "2026-12-09T16:37:29Z", UpdateId = "{" + Id.ToUpperInvariant() + "}", Titel = Titel, FehlerCode = 0x800704C7 });
                s.WindowsUpdate.FehlschlaegeLog.Add(new UpdateFehler { ZeitUtc = "2026-12-10T11:46:03Z", UpdateId = Id, Titel = Titel, FehlerCode = 0x800F0820 });
                return s;
            };
            var offen = Harness.Einer(h.Pruefen(bild()), "update.fehlschlag.");
            h.Ist("Grundmenge: ohne Erfolg warn, abhakbar mit dem letzten Fehlschlag", offen != null && offen.Zustand == Zustand.Warn && offen.Abhaken.EndsWith(":2026-12-10T11:46:03Z"), offen == null ? "null" : offen.Abhaken);
            if (offen != null) alle.Add(offen);

            var log = bild(); log.WindowsUpdate.ErfolgeLog.Add(new UpdateFehler { ZeitUtc = "2026-12-10T22:06:45Z", UpdateId = Id, Titel = Titel });
            h.Ist("Erfolg danach im Protokoll: kein Befund", Harness.Einer(h.Pruefen(log), "update.fehlschlag.") == null);
            var ver = bild(); ver.WindowsUpdate.Verlauf.Add(new UpdateEintrag { ZeitUtc = "2026-12-10T19:01:16Z", UpdateId = Id, Titel = Titel, Ergebnis = 2 });
            h.Ist("Erfolg danach im Verlauf: kein Befund", Harness.Einer(h.Pruefen(ver), "update.fehlschlag.") == null);
            var kb = bild(); kb.WindowsUpdate.ErfolgeLog.Add(new UpdateFehler { ZeitUtc = "2026-12-10T22:06:45Z", UpdateId = "ffffffff-0000-4000-8000-000000000001", Titel = "2026-12 Sicherheitsupdate (KB5135566) (26300.10249)" });
            h.Ist("neue Revision mit derselben KB-Nummer: kein Befund", Harness.Einer(h.Pruefen(kb), "update.fehlschlag.") == null);

            var davor = bild(); davor.WindowsUpdate.ErfolgeLog.Add(new UpdateFehler { ZeitUtc = "2026-12-10T08:00:00Z", UpdateId = Id, Titel = Titel });
            h.Ist("Gegenprobe Erfolg VOR dem letzten Fehlschlag: Befund bleibt", Harness.Einer(h.Pruefen(davor), "update.fehlschlag.") != null);
            var fremd = bild(); fremd.WindowsUpdate.ErfolgeLog.Add(new UpdateFehler { ZeitUtc = "2026-12-12T09:00:00Z", UpdateId = "ffffffff-0000-4000-8000-000000000002", Titel = "2026-12 Update (KB5143899) (26300.10253)" });
            h.Ist("Gegenprobe anderes Update danach: Befund bleibt", Harness.Einer(h.Pruefen(fremd), "update.fehlschlag.") != null);
            var weg = bild(); weg.WindowsUpdate.Verlauf.Add(new UpdateEintrag { ZeitUtc = "2026-12-11T19:01:16Z", UpdateId = Id, Titel = Titel, Ergebnis = 2, Vorgang = 2 });
            h.Ist("Gegenprobe Deinstallation danach zaehlt nicht als Erfolg", Harness.Einer(h.Pruefen(weg), "update.fehlschlag.") != null);
        }

        // ---------------------------------------------------------------- (d)

        static Volume Volume(string buchstabe, long gb, long frei)
        {
            return new Volume { Buchstabe = buchstabe, Dateisystem = "NTFS", Typ = 3, GroesseBytes = gb * GB, FreiBytes = frei * GB, Boot = buchstabe == "C" };
        }

        static void Platz(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (d): der Anteil zaehlt nur, solange auch die absolute Zahl klein ist");
            var faelle = new[]
            {
                new { Gb = 3726L, Frei = 319L, Soll = Zustand.Ok,   Was = "319 GB von 3.726 GB (9 %), der Fall des Betreibers" },
                new { Gb = 3726L, Frei = 99L,  Soll = Zustand.Warn, Was = "99 GB von 3.726 GB" },
                new { Gb = 3726L, Frei = 100L, Soll = Zustand.Ok,   Was = "100 GB von 3.726 GB" },
                new { Gb = 3726L, Frei = 49L,  Soll = Zustand.Bad,  Was = "49 GB von 3.726 GB" },
                new { Gb = 3726L, Frei = 50L,  Soll = Zustand.Warn, Was = "50 GB von 3.726 GB" },
                new { Gb = 237L,  Frei = 20L,  Soll = Zustand.Bad,  Was = "20 GB von 237 GB (8 %)" },
                new { Gb = 237L,  Frei = 40L,  Soll = Zustand.Warn, Was = "40 GB von 237 GB (17 %)" },
                new { Gb = 237L,  Frei = 60L,  Soll = Zustand.Ok,   Was = "60 GB von 237 GB (25 %)" },
                new { Gb = 30L,   Frei = 9L,   Soll = Zustand.Bad,  Was = "9 GB von 30 GB (30 %), unter 10 GB" },
            };
            foreach (var f in faelle)
            {
                var s = Leer(); s.Volumes.Add(Volume("D", f.Gb, f.Frei));
                var b = Harness.Einer(h.Pruefen(s), "speicherplatz.D");
                h.Ist(f.Was + ": " + f.Soll, b != null && b.Zustand == f.Soll, b == null ? "null" : b.Zustand + " " + b.Satz);
                if (b != null) alle.Add(b);
            }
        }

        // ---------------------------------------------------------------- (e)

        static Ereignis Absturz(string programm, string programmPfad, string modul, string modulPfad, string zeit)
        {
            return new Ereignis
            {
                Log = "Application", Anbieter = "Application Error", Id = 1000, Level = 2, ZeitUtc = zeit,
                Felder = new Dictionary<string, string> { { "AppName", programm }, { "AppPath", programmPfad }, { "ModuleName", modul }, { "ModulePath", modulPfad }, { "ExceptionCode", "c0000005" } },
            };
        }

        static void Reparatur(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (e): Reparatur der Windows-Dateien nur mit Beleg gegen Windows");
            const string Combase = @"C:\WINDOWS\System32\combase.dll", Kernelbase = @"C:\WINDOWS\System32\KERNELBASE.dll";
            System.Func<string, string, string, string, Systembild> bild = (prog, pfad, modul, mpfad) =>
            {
                var s = Leer();
                s.Ereignisse.BeginnSystemUtc = "2026-09-01T00:00:00Z"; s.Ereignisse.BeginnApplicationUtc = "2026-09-01T00:00:00Z";
                foreach (string t in new[] { "2026-12-03T14:24:00Z", "2026-12-06T17:39:00Z", "2026-12-16T08:58:00Z" }) s.Ereignisse.Eintraege.Add(Absturz(prog, pfad, modul, mpfad, t));
                return s;
            };
            const string Key = "stabilitaet.programmabsturz.";
            var ein = bild("ArmouryCrate.Service.exe", @"C:\Program Files\ASUS\ArmouryCrate.Service.exe", "combase.dll", Combase);
            var b = Harness.Einer(h.Pruefen(ein), Key);
            h.Ist("ein Programm in combase.dll: keine Reparatur", b != null && b.Massnahmen.Count == 0, b == null ? "null" : string.Join(",", b.Massnahmen));
            h.Ist("ein Programm: der Rat sagt, warum nicht", b != null && b.Rat.Contains("kein zweites Programm") && b.Rat.Contains("combase.dll"), b == null ? "null" : b.Rat);
            h.Ist("abhakbar bis zur naechsten Stufe (3 Abstuerze: bis4)", b != null && b.Abhaken.EndsWith(":bis4"), b == null ? "null" : b.Abhaken);
            if (b != null) alle.Add(b);

            // Ein einziger Absturz eines zweiten Programms im selben Modul ist der Beleg.
            ein.Ereignisse.Eintraege.Add(Absturz("anderes.exe", @"C:\Program Files\Anderes\anderes.exe", "combase.dll", Combase, "2026-12-20T10:00:00Z"));
            var z = Harness.Einer(h.Pruefen(ein), Key + "armourycrate");
            h.Ist("zwei Programme in combase.dll: Reparatur angeboten, Detail nennt 2 Programme", z != null && z.Massnahmen.SequenceEqual(new[] { Stabilitaet.MDateienReparieren }) && z.Detail.Any(d => d.Contains("2 verschiedenen Programmen")), z == null ? "null" : z.Rat);

            // kernelbase.dll zaehlt nie, auch nicht mit zwei Programmen: dort endet jeder .NET-Fehler.
            var net = bild("VSIXAutoUpdate.exe", @"C:\Program Files (x86)\VS\VSIXAutoUpdate.exe", "KERNELBASE.dll", Kernelbase);
            net.Ereignisse.Eintraege.Add(Absturz("anderes.exe", @"C:\Program Files\Anderes\anderes.exe", "KERNELBASE.dll", Kernelbase, "2026-12-20T10:00:00Z"));
            var n = Harness.Einer(h.Pruefen(net), Key + "vsix");
            h.Ist("KERNELBASE.dll in zwei Programmen: keine Reparatur, Rat sagt Opfer", n != null && n.Massnahmen.Count == 0 && n.Rat.Contains("Opfer"), n == null ? "null" : n.Rat);

            // Ein Programm, das zu Windows gehoert, laesst sich nicht neu installieren: Reparatur.
            var win = Harness.Einer(h.Pruefen(bild("taskhostw.exe", @"C:\Windows\System32\taskhostw.exe", "combase.dll", Combase)), Key);
            h.Ist("Windows-Programm: Reparatur, Rat ohne 'neu installieren' als Auftrag", win != null && win.Massnahmen.Contains(Stabilitaet.MDateienReparieren) && win.Rat.Contains("gehört zu Windows") && !win.Rat.StartsWith("Das Programm aktualisieren"), win == null ? "null" : win.Rat);
            if (win != null) alle.Add(win);
        }

        // ---------------------------------------------------------------- (f)

        static void Vollscan(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (f): ein vollstaendiger Scan nach dem Fund erledigt die Warnung");
            System.Func<int, Systembild> bild = alter =>
            {
                var s = Leer();
                s.Sicherheit.Defender = new Defender { VollscanAlterTage = alter };
                s.Sicherheit.Defender.Funde.Add(new Fund { Name = "Trojan:Win32/Beispiel", Schwere = 5, Kategorie = 8, Aktiv = false, ZeitUtc = "2026-12-17T01:39:34Z" });
                return s;
            };
            // Fund vor 9,3 Tagen.
            var nie = Harness.Einer(h.Pruefen(bild(Schwellen.NieWert)), "sicherheit.fund.");
            h.Ist("nie gescannt: warn, abhakbar mit dem Fundzeitpunkt", nie != null && nie.Zustand == Zustand.Warn && nie.Abhaken.EndsWith(":2026-12-17T01:39:34Z"), nie == null ? "null" : nie.Zustand);
            h.Ist("nicht gelesen (-1): warn", Harness.Einer(h.Pruefen(bild(-1)), "sicherheit.fund.").Zustand == Zustand.Warn);
            var gut = Harness.Einer(h.Pruefen(bild(3)), "sicherheit.fund.");
            h.Ist("Vollscan vor 3 Tagen: ok, Satz nennt den Scan", gut != null && gut.Zustand == Zustand.Ok && gut.Schluessel.StartsWith("sicherheit.fund.geprueft.") && gut.Satz.Contains("vollständige Scan"), gut == null ? "null" : gut.Satz);
            h.Ist("Vollscan vor 9 Tagen (derselbe Tag wie der Fund, Reihenfolge unklar): warn", Harness.Einer(h.Pruefen(bild(9)), "sicherheit.fund.").Zustand == Zustand.Warn);
            h.Ist("Vollscan vor 20 Tagen (vor dem Fund): warn", Harness.Einer(h.Pruefen(bild(20)), "sicherheit.fund.").Zustand == Zustand.Warn);
            if (nie != null) alle.Add(nie);
            if (gut != null) alle.Add(gut);
        }

        // ---------------------------------------------------------------- (g)

        static void Support(Harness h, List<Befund> alle)
        {
            h.Gruppe("Einordnung (g): Windows 11 26H2 steht in der Support-Tabelle");
            h.Ist("26300 Home/Pro bis 10.10.2028", SupportEnde.Fuer(26300, SupportEnde.SpalteHomePro) == new System.DateTime(2028, 10, 10));
            h.Ist("26300 Enterprise bis 09.10.2029", SupportEnde.Fuer(26300, SupportEnde.SpalteEnterprise) == new System.DateTime(2029, 10, 9));
            var b = Harness.Einer(h.Pruefen(MitGeraet(Karte, 0, "2026-12-26T08:00:00Z")), "windows.support");
            h.Ist("Bild mit Build 26300 Professional: ok statt unknown", b != null && b.Zustand == Zustand.Ok, b == null ? "null" : b.Zustand);
            if (b != null) alle.Add(b);
        }
    }
}
