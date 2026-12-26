using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using WartungsToolbox.Kern;

namespace WartungsToolbox.Proben
{
    /// <summary>
    /// Proben fuer die Fassung 8.5: die Leitern zu "Etwas geht nicht" (kern/Hilfe.cs), die Punkte von
    /// "Schutz verstaerken" (kern/Schutz.cs), die Deutung der Dateireparatur (kern/Reparatur.cs), die
    /// neuen Nachweise (kern/Massnahmen.Hilfe.cs) und der Befund zur Rettungsumgebung.
    ///
    ///   (a) jede Leiter ueber JEDE Aufzeichnung: ein Massnahme-Schritt nennt eine ausfuehrbare Kennung
    ///       des Katalogs mit allen Pflichtparametern, ein Ziel steht in der festen Liste, jeder Satz
    ///       traegt; die Leiter beginnt nie mit Stufe 3 und endet nie mit einer Massnahme;
    ///   (b) was das Bild verraet, aendert die Leiter (Dienst aus, Geraet aus, fester Namensserver,
    ///       Windows-Fassung), jeweils mit Gegenprobe;
    ///   (c) Schutzpunkte: an, aus, gesperrt und unlesbar je Punkt; eine nicht gelesene Einstellung ist
    ///       nie "an" und nie "aus"; nur mitschreiben (2) zaehlt nicht als Schutz;
    ///   (d) Codes und Dateinamen der Reparatur, (e) Nachweise, (f) Rettungsumgebung.
    ///
    /// Wirksamkeitsproben 26.12.2026 (jeweils zurueckgebaut): Parameter "adapter" beim Neustart des
    /// Anschlusses weggelassen -> (a) rot; RegelAn zaehlt auch 2 -> (c) "nur mitschreiben" rot;
    /// PruefeRettung ohne die Bedingung RettungAn != false -> (f) "nicht gelesen" rot.
    /// </summary>
    public static class HilfeProben
    {
        // Die Werkzeuge der Leitern; dass Id und Titel zu src/ActionCatalog.cs passen, prueft die Suite.
        static readonly int[] Werkzeuge = { 20, 21, 22, 23, 27 };
        const string Gesund = "gepflanzt-sicherheit-gesund.json";

        public static void Laufen(Harness h)
        {
            Leitern(h);
            LeiternAusDemBild(h);
            Schutzpunkte(h);
            Schutzstaende(h);
            Dateireparatur(h);
            Nachweise(h);
            Rettungsumgebung(h);
        }

        static bool Traegt(string s)
        {
            return !string.IsNullOrWhiteSpace(s) && (s.Any(char.IsDigit) || new[] { "nicht", "kein", "wenn", "falls", "ohne", "nie" }.Any(s.Contains));
        }

        static bool Sauber(string s) { return s != null && s.IndexOf('—') < 0 && s.IndexOf('–') < 0 && s.IndexOf('"') < 0; }

        static void Keine(Harness h, string was, List<string> fehler) { h.Ist(was, fehler.Count == 0, string.Join(" | ", fehler.Distinct().Take(4))); }

        // ------------------------------------------------------------ (a)

        static void Leitern(Harness h)
        {
            h.Gruppe("Hilfe (a): jede Leiter ueber jede Aufzeichnung");
            var themen = Hilfe.Themen().ToList();
            h.Ist("Grundmenge: 8 Themen mit eindeutigem Schluessel", themen.Count == 8 && themen.Select(t => t.Schluessel).Distinct().Count() == 8, themen.Count.ToString());
            Keine(h, "Titel, Satz und Symbol je Thema gesetzt und sauber", themen.Where(t => !Sauber(t.Titel) || !Sauber(t.Satz) || string.IsNullOrEmpty(t.Symbol)).Select(t => t.Schluessel).ToList());
            var dateien = Directory.GetFiles(h.Aufzeichnungen, "*.json").Select(Path.GetFileName).OrderBy(x => x, StringComparer.Ordinal).ToList();
            h.Ist("Grundmenge: mindestens 150 Aufzeichnungen", dateien.Count >= 150, dateien.Count.ToString());

            var schlechtePlaene = new List<string>(); var schlechteTexte = new List<string>(); var schlechteZiele = new List<string>();
            var schlechteFolgen = new List<string>();
            var arten = new HashSet<string>(); var kennungen = new HashSet<string>(); var ziele = new HashSet<string>();
            int schritte = 0;
            foreach (string datei in dateien)
            {
                Systembild bild = h.Bild(datei); if (bild == null) continue;
                foreach (HilfeThema t in themen)
                {
                    List<HilfeSchritt> l = Hilfe.Leiter(t.Schluessel, bild);
                    string wo = datei + "/" + t.Schluessel;
                    schritte += l.Count;
                    if (l.Count < 3 || l[l.Count - 1].Art == HilfeSchritt.ArtMassnahme) schlechteFolgen.Add(wo + ": " + l.Count + " Schritte");
                    if (l.Select(s => s.Titel).Distinct().Count() != l.Count) schlechteFolgen.Add(wo + ": doppelter Titel");
                    HilfeSchritt erste = l.FirstOrDefault(s => s.Art == HilfeSchritt.ArtMassnahme);
                    foreach (HilfeSchritt s in l)
                    {
                        arten.Add(s.Art);
                        if (!Sauber(s.Titel) || !Sauber(s.Warum) || !Traegt(s.Warum)) schlechteTexte.Add(wo + ": " + s.Titel);
                        if (s.Art == HilfeSchritt.ArtMassnahme)
                        {
                            Massnahme m = Massnahmen.Finde(s.Kennung);
                            kennungen.Add(s.Kennung);
                            if (m == null || m.Art != Massnahme.ArtAusfuehren) { schlechtePlaene.Add(wo + ": " + s.Kennung); continue; }
                            if (m.Parameter.Any(p => !s.Parameter.ContainsKey(p) || string.IsNullOrEmpty(s.Parameter[p])) || s.Parameter.Keys.Any(p => !m.Parameter.Contains(p)))
                                schlechtePlaene.Add(wo + ": Parameter von " + s.Kennung);
                            if (s == erste && m.Stufe == Massnahme.StufeUnumkehrbar && l.Any(x => x.Art == HilfeSchritt.ArtMassnahme && Massnahmen.Finde(x.Kennung).Stufe < 3)) schlechteFolgen.Add(wo + ": beginnt mit Stufe 3");
                        }
                        else if (s.Art == HilfeSchritt.ArtWerkzeug)
                        {
                            if (!Werkzeuge.Contains(s.Werkzeug) || string.IsNullOrEmpty(s.WerkzeugTitel)) schlechteZiele.Add(wo + ": Werkzeug " + s.Werkzeug);
                        }
                        else if (s.Art == HilfeSchritt.ArtAnsicht || s.Art == HilfeSchritt.ArtInnen)
                        {
                            ziele.Add(s.Art + ":" + s.Ziel);
                            bool gut = s.Art == HilfeSchritt.ArtAnsicht ? Hilfe.AnsichtAdresse(s.Ziel) != null : Hilfe.InnenZiele.Contains(s.Ziel);
                            if (!gut || string.IsNullOrEmpty(s.Knopf)) schlechteZiele.Add(wo + ": " + s.Art + " " + s.Ziel);
                        }
                    }
                }
            }
            h.Ist("Grundmenge: mindestens 5000 Schritte, alle fuenf Arten kommen vor", schritte >= 5000 && arten.Count == 5, schritte + " / " + string.Join(",", arten));
            Keine(h, "jeder Massnahme-Schritt: ausfuehrbare Kennung mit genau ihren Parametern", schlechtePlaene);
            Keine(h, "jeder Schritt: Titel und Begruendung sauber, Begruendung mit Zahl, Bedingung oder Absage", schlechteTexte);
            Keine(h, "jedes Ziel und jedes Werkzeug steht in der festen Liste, mit Knopftext", schlechteZiele);
            Keine(h, "jede Leiter: mindestens 3 Schritte, keine doppelten, Stufe 3 nicht zuerst, am Ende keine Massnahme", schlechteFolgen);
            foreach (string k in new[] { Massnahmen.KTon, Massnahmen.KAdapter, Massnahmen.KShell })
                h.Ist("die Leitern nutzen " + k, kennungen.Contains(k));
            h.Ist("jede innere Ansicht der Liste kommt vor", Hilfe.InnenZiele.All(z => ziele.Contains("innen:" + z)), string.Join(",", ziele));
            Keine(h, "jede Adresse ist eine Einstellungsseite von Windows (ms-settings:)", Hilfe.AnsichtZiele().Where(z => !Hilfe.AnsichtAdresse(z).StartsWith("ms-settings:", StringComparison.Ordinal)).ToList());
            h.Ist("eine fremde Adresse, null und ein unbekanntes Thema ergeben nichts", Hilfe.AnsichtAdresse("https://example.org") == null && Hilfe.AnsichtAdresse(null) == null && Hilfe.Leiter("gibtesnicht", new Systembild()).Count == 0 && Hilfe.Thema(null) == null);
            // Ein Bild ohne jeden Messwert (Sammler gescheitert) darf die Leiter kuerzen, nie werfen.
            var wirft = new List<string>();
            foreach (HilfeThema t in themen) try { if (Hilfe.Leiter(t.Schluessel, new Systembild()).Count < 3) wirft.Add(t.Schluessel + " zu kurz"); } catch (Exception ex) { wirft.Add(t.Schluessel + ": " + ex.Message); }
            Keine(h, "ein leeres Systembild ergibt trotzdem eine Leiter", wirft);
        }

        // ------------------------------------------------------------ (b)

        static bool Hat(string thema, Systembild b, string kennung) { return Hilfe.Leiter(thema, b).Any(s => s.Kennung == kennung); }

        static void LeiternAusDemBild(Harness h)
        {
            h.Gruppe("Hilfe (b): was das Bild verraet, aendert die Leiter");
            var b = h.Bild("gepflanzt-netz-gesund.json"); if (b == null) return;

            b.Autostart.Dienste.RemoveAll(d => d.Name == "Audiosrv");
            h.Ist("Tondienst nicht im Bild: kein Schritt dazu", !Hat(Hilfe.Ton, b, "leistung.dienst.startart"));
            var ton = new Dienst { Name = "Audiosrv", Anzeige = "Windows-Audio", Startart = "Automatic", Zustand = "Running" };
            b.Autostart.Dienste.Add(ton);
            h.Ist("Tondienst startet automatisch: kein Schritt dazu", !Hat(Hilfe.Ton, b, "leistung.dienst.startart"));
            ton.Startart = "Disabled";
            HilfeSchritt an = Hilfe.Leiter(Hilfe.Ton, b).FirstOrDefault(s => s.Kennung == "leistung.dienst.startart");
            h.Ist("Tondienst abgeschaltet: erster Schritt, Ziel Automatic", an != null && an == Hilfe.Leiter(Hilfe.Ton, b)[0] || an != null && an.Parameter["startart"] == "Automatic" && an.Parameter["name"] == "Audiosrv");
            h.Ist("Einschalten steht vor dem Neustart der Tondienste", Hilfe.Leiter(Hilfe.Ton, b).FindIndex(s => s.Kennung == "leistung.dienst.startart") < Hilfe.Leiter(Hilfe.Ton, b).FindIndex(s => s.Kennung == Massnahmen.KTon));

            b.Geraete.Add(new Geraet { Name = "Probe-WLAN", Klasse = "Net", Present = true, ProblemCode = 22, InstanzId = "PCI\\VEN_0000&DEV_0001\\1" });
            HilfeSchritt g = Hilfe.Leiter(Hilfe.Internet, b).FirstOrDefault(s => s.Kennung == "geraet.aktivieren");
            h.Ist("abgeschaltete Netzwerkkarte: Einschalten mit ihrer Instanz", g != null && g.Parameter["instanzId"] == "PCI\\VEN_0000&DEV_0001\\1");
            b.Geraete.Last().InstanzId = "ROOT\\VPN\\0000";
            h.Ist("abgeschalteter virtueller Anschluss: kein Schritt (meist Absicht)", !Hat(Hilfe.Internet, b, "geraet.aktivieren"));

            var up = b.Netz.Adapter.First(a => a.Physisch && !a.Virtuell && a.OpStatus == 1);
            b.Netz.Dns.Clear();
            h.Ist("ohne festen Namensserver kein Schritt, ihn zu entfernen", !Hat(Hilfe.Internet, b, "netz.dns.zuruecksetzen"));
            b.Netz.Dns.Add(new DnsKonfig { AdapterIndex = up.Index, Familie = 2, Statisch = true });
            h.Ist("fester Namensserver: Schritt mit dem Index dieses Anschlusses", Hilfe.Leiter(Hilfe.Internet, b).Any(s => s.Kennung == "netz.dns.zuruecksetzen" && s.Parameter["adapter"] == up.Index.ToString()));
            up.OpStatus = 2;
            foreach (var a in b.Netz.Adapter) if (a.OpStatus == 1) a.OpStatus = 2;
            h.Ist("ohne Verbindung: erst Kabel oder WLAN, keine neue Adresse vom Router", !Hat(Hilfe.Internet, b, "netz.dhcp.erneuern") && Hilfe.Leiter(Hilfe.Internet, b).Any(s => s.Titel == "Kabel oder WLAN prüfen"));

            b.Windows.Build = Hilfe.BuildNeuinstallation;
            h.Ist("ab Build 22621: Neuinstallation ueber die Einstellungen", Hilfe.Leiter(Hilfe.Update, b).Last().Ziel == "wiederherstellung");
            b.Windows.Build = 19045;
            h.Ist("Windows 10: Neuinstallation als Anleitung ohne Knopf", Hilfe.Leiter(Hilfe.Update, b).Last().Art == HilfeSchritt.ArtRat);
        }

        // ------------------------------------------------------------ (c)

        static void Schutzpunkte(Harness h)
        {
            h.Gruppe("Schutz (c): die Punkte selbst");
            var alle = Schutz.Alle().ToList();
            h.Ist("Grundmenge: 8 Punkte mit eindeutigem Schluessel, 6 empfohlen", alle.Count == 8 && alle.Select(p => p.Schluessel).Distinct().Count() == 8 && alle.Count(p => p.Empfohlen) == 6, alle.Count + "/" + alle.Count(p => p.Empfohlen));
            Keine(h, "jeder Text sauber, WasPassiert mit Zahl, Bedingung oder Absage, Nachteil genannt",
                  alle.Where(p => !Sauber(p.Titel) || !Sauber(p.Nutzen) || !Sauber(p.Nachteil) || !Sauber(p.WasPassiert) || !Traegt(p.WasPassiert) || string.IsNullOrWhiteSpace(p.Nachteil)).Select(p => p.Schluessel).ToList());
            var regeln = alle.SelectMany(p => Schutz.Regeln(p.Schluessel)).ToList();
            Guid _;
            h.Ist("8 Regeln, jede eine gueltige GUID in Kleinschrift, keine doppelt", regeln.Count == 8 && regeln.Distinct().Count() == 8 && regeln.All(r => Guid.TryParseExact(r, "D", out _) && r == r.ToLowerInvariant()), regeln.Count.ToString());
            Massnahme m = Massnahmen.Finde(Schutz.Kennung);
            h.Ist("die Kennung ist Stufe 2 mit gemerkten Werten und Rueckweg", m != null && m.Stufe == 2 && m.Sicherung == Massnahme.SicherungWerte && m.Rueckweg == Massnahme.RueckwegSicherung);
            h.Ist("der Titel im Verlauf nennt den Punkt", Schutz.TitelMit(m, new Dictionary<string, string> { { "punkt", "pua" } }).EndsWith(Schutz.Finde("pua").Titel, StringComparison.Ordinal) && Schutz.TitelMit(m, null) == m.Titel);
        }

        /// <summary>Alles aus, alles gelesen, Defender aktiv, Windows Pro.</summary>
        static Systembild SchutzBild(Harness h)
        {
            var b = h.Bild(Gesund); if (b == null) return null;
            b.Sicherheit.Defender = new Defender { Modus = "Normal", DienstAn = true, Echtzeit = true };
            b.Sicherheit.RdpAn = true; b.Sicherheit.RdpHerkunft = "system";
            b.Windows.Edition = "Professional";
            b.Sicherheit.Schutz = new Schutzwerte
            {
                DefenderGelesen = true, Pua = 0, Netzschutz = 0, Cloud = 0, Regeln = new List<string>(),
                RegistryGelesen = true, AusfuehrenGesperrt = null, AutorunSperre = null, Fernhilfe = 1,
            };
            return b;
        }

        static string St(Systembild b, string punkt) { return Schutz.Stand(b, punkt).Zustand; }

        static void Schutzstaende(Harness h)
        {
            h.Gruppe("Schutz (c): Stand je Punkt");
            var b = SchutzBild(h); if (b == null) return;
            var alle = Schutz.Alle().Select(p => p.Schluessel).ToList();
            var w = b.Sicherheit.Schutz;
            Func<string, List<string>> nicht = z => alle.Where(p => St(b, p) != z).ToList();

            Keine(h, "alles aus: jeder Punkt aus und einschaltbar", nicht(Schutzstand.Aus).Concat(alle.Where(p => !Schutz.Einschaltbar(b, p))).ToList());
            w.Pua = 2; w.Netzschutz = 2; w.Regeln = Schutz.Regeln("skripte").Concat(Schutz.Regeln("kennwoerter")).Select(r => r + "=2").ToList();
            Keine(h, "nur mitschreiben (2) zaehlt nicht als Schutz", new[] { "pua", "netzschutz", "skripte", "kennwoerter" }.Where(p => St(b, p) != Schutzstand.Aus).ToList());

            w.Pua = 1; w.Netzschutz = 1; w.Cloud = 2; w.AusfuehrenGesperrt = 1; w.AutorunSperre = 255; w.Fernhilfe = 0; b.Sicherheit.RdpAn = false;
            w.Regeln = Schutz.Regeln("skripte").Concat(Schutz.Regeln("kennwoerter")).Select((r, i) => r.ToUpperInvariant() + "=" + (i % 2 == 0 ? 1 : 6)).ToList();
            Keine(h, "alles an: jeder Punkt an und nicht noch einmal einschaltbar", nicht(Schutzstand.An).Concat(alle.Where(p => Schutz.Einschaltbar(b, p))).ToList());
            w.Regeln.RemoveAt(0);
            h.Ist("eine von 6 Regeln fehlt: aus, und der Satz nennt 5 von 6", St(b, "skripte") == Schutzstand.Aus && Schutz.Stand(b, "skripte").Satz.Contains("5 von 6"), Schutz.Stand(b, "skripte").Satz);

            w.Pua = null; w.Netzschutz = null; w.Cloud = null; w.Regeln = null;
            Keine(h, "Defender liefert keinen Wert: unlesbar, nie an oder aus", alle.Where(p => Schutz.BrauchtDefender(p) && St(b, p) != Schutzstand.Unlesbar).ToList());
            h.Ist("fehlen nur die Rechte fuer die Regeln, bleibt der Knopf; ohne PUA-Wert nicht", Schutz.Einschaltbar(b, "skripte") && Schutz.Einschaltbar(b, "kennwoerter") && !Schutz.Einschaltbar(b, "pua"));
            w.DefenderGelesen = false; w.RegistryGelesen = false;
            Keine(h, "nichts gelesen: jeder Punkt unlesbar, keiner einschaltbar", nicht(Schutzstand.Unlesbar).Concat(alle.Where(p => Schutz.Einschaltbar(b, p))).ToList());
            b.Sicherheit.Schutz = null;
            Keine(h, "Aufzeichnung vor 8.5: unlesbar", nicht(Schutzstand.Unlesbar).Where(p => !Schutz.BrauchtDefender(p) || St(b, p) != Schutzstand.Gesperrt).ToList());

            b = SchutzBild(h); w = b.Sicherheit.Schutz;
            b.Sicherheit.Defender.Modus = "Passive Mode"; b.Sicherheit.DrittAv = new List<string> { "Probe-Schutz" };
            Keine(h, "fremder Virenschutz: genau die 5 Defender-Punkte gesperrt", alle.Where(p => (St(b, p) == Schutzstand.Gesperrt) != Schutz.BrauchtDefender(p)).ToList());
            h.Ist("der Satz nennt den fremden Virenschutz", Schutz.Stand(b, "pua").Satz.Contains("Probe-Schutz"), Schutz.Stand(b, "pua").Satz);
            b = SchutzBild(h); b.Sicherheit.Defender.Echtzeit = false;
            h.Ist("Echtzeitschutz aus: gesperrt mit Hinweis", St(b, "cloud") == Schutzstand.Gesperrt && Schutz.Stand(b, "cloud").Satz.Contains("Echtzeitschutz"));
            b = SchutzBild(h); b.Windows.Edition = "Core";
            h.Ist("Windows Home: nur der Netzwerkschutz gesperrt", b.Windows.IstHome && St(b, "netzschutz") == Schutzstand.Gesperrt && St(b, "pua") == Schutzstand.Aus);
            b = SchutzBild(h); b.Sicherheit.RdpHerkunft = "richtlinie";
            h.Ist("Remotedesktop per Richtlinie: gesperrt, kein Eingriff", St(b, "fernzugriff") == Schutzstand.Gesperrt && !Schutz.Einschaltbar(b, "fernzugriff"));
            b = SchutzBild(h); b.Sicherheit.RdpAn = null;
            h.Ist("Remotedesktop nicht lesbar: unlesbar statt aus", St(b, "fernzugriff") == Schutzstand.Unlesbar);
            h.Ist("ein unbekannter Punkt ist unlesbar und nicht einschaltbar", St(b, "gibtesnicht") == Schutzstand.Unlesbar && !Schutz.Einschaltbar(b, "gibtesnicht") && !Schutz.Einschaltbar(null, "pua"));

            b = SchutzBild(h); w = b.Sicherheit.Schutz;
            Func<string, Nachweis> n = p => Massnahmen.Finde(Schutz.Kennung).Pruefen(b, new Dictionary<string, string> { { "punkt", p } });
            h.Ist("Nachweis: aus ist Nein, an ist Ja, unbekannt ist Unlesbar", !n("pua").Bestanden && !n("pua").Unbestimmt && n("gibtesnicht").Unbestimmt);
            w.Pua = 1; w.AusfuehrenGesperrt = 1;
            h.Ist("Nachweis nach dem Einschalten: Ja; bei „Ausführen“ mit dem Hinweis auf die Neuanmeldung", n("pua").Bestanden && n("ausfuehren").Bestanden && n("ausfuehren").Satz.Contains("angemeldet"));
        }

        // ------------------------------------------------------------ (d)

        static void Dateireparatur(Harness h)
        {
            h.Gruppe("Reparatur (d): Codes und Dateinamen");
            var codes = Reparatur.Codes().ToList();
            h.Ist("Grundmenge: mindestens 15 Codes", codes.Count >= 15, codes.Count.ToString());
            Keine(h, "jede Deutung sauber und mit Rat", codes.Where(c => !Sauber(Reparatur.Deuten(c).Bedeutung) || !Sauber(Reparatur.Deuten(c).Hilft)).Select(c => c.ToString("X8")).ToList());
            h.Ist("0x800F081F in jeder Schreibweise", Reparatur.Deuten("0x800F081F") != null && Reparatur.Deuten(" 0x800f081f ") == Reparatur.Deuten("800F081F") && Reparatur.Deuten(0x800F081F) == Reparatur.Deuten("0x800F081F"));
            h.Ist("ein unbekannter Code, Text und nichts bleiben ohne Deutung", Reparatur.Deuten("0x80004005") == null && Reparatur.Deuten("abc?") == null && Reparatur.Deuten((string)null) == null && Reparatur.Deuten("") == null);
            h.Ist("nur Netzfehler sind einen zweiten Versuch wert", Reparatur.Deuten("0x80072EE2").Voruebergehend && !Reparatur.Deuten("0x80073712").Voruebergehend && !Reparatur.Deuten("0x80070070").Voruebergehend);
            h.Ist("Dateiname in beiden Schreibweisen", Reparatur.Dateiname("2026-12-26 10:00:00, Info CSI 0000 [SR] Cannot repair member file [l:12]'settings.dat' of Paket") == "settings.dat"
                  && Reparatur.Dateiname("[SR] Cannot repair member file [l:24{12}]\"utc.app.json\" of Paket") == "utc.app.json");
            h.Ist("eine Zeile ohne Datei ergibt nichts", Reparatur.Dateiname("[SR] Verify complete") == null && Reparatur.Dateiname(null) == null && Reparatur.Dateiname("[SR] Cannot repair member file [l:0]''") == null);
            Massnahme m = Massnahmen.Finde("dateien.reparieren");
            var bild = new Systembild();
            Nachweis n = m.Pruefen(bild, new Dictionary<string, string> { { "dism.zustand", "healthy" }, { "sfc.zustand", "nichtRepariert" }, { "sfc.dateien", "settings.dat" } });
            h.Ist("Nachweis nennt die Datei, die beschaedigt blieb", !n.Bestanden && n.Satz.Contains("settings.dat"), n.Satz);
            n = m.Pruefen(bild, new Dictionary<string, string> { { "dism.zustand", "fehler" }, { "dism.hresult", "0x800F081F" }, { "sfc.zustand", "ohneBefund" } });
            h.Ist("Nachweis uebersetzt den Code von DISM", !n.Bestanden && n.Satz.Contains("0x800F081F") && n.Satz.Contains(Reparatur.Deuten("0x800F081F").Bedeutung), n.Satz);
        }

        // ------------------------------------------------------------ (e)

        static void Nachweise(Harness h)
        {
            h.Gruppe("Hilfe (e): Nachweise der neuen Massnahmen");
            var b = h.Bild("gepflanzt-netz-gesund.json"); if (b == null) return;
            var leer = new Dictionary<string, string>();
            Func<string, Dictionary<string, string>, Nachweis> n = (k, p) => Massnahmen.Finde(k).Pruefen(b, p);

            b.Autostart.Dienste.RemoveAll(d => Massnahmen.TonDienste.Contains(d.Name));
            h.Ist("Tondienste nicht im Bild: Unlesbar", n(Massnahmen.KTon, leer).Unbestimmt);
            foreach (string name in Massnahmen.TonDienste) b.Autostart.Dienste.Add(new Dienst { Name = name, Startart = "Automatic", Zustand = "Running" });
            h.Ist("beide Tondienste laufen: Ja", n(Massnahmen.KTon, leer).Bestanden);
            b.Autostart.Dienste.Last().Zustand = "Stopped";
            h.Ist("ein Tondienst steht: Nein, mit Namen", !n(Massnahmen.KTon, leer).Bestanden && !n(Massnahmen.KTon, leer).Unbestimmt && n(Massnahmen.KTon, leer).Satz.Contains("Audiosrv"));

            var up = b.Netz.Adapter.First(a => a.OpStatus == 1);
            var pa = new Dictionary<string, string> { { "adapter", up.Index.ToString() } };
            h.Ist("Anschluss verbunden: Ja; ohne Parameter und unbekannt: Unlesbar", n(Massnahmen.KAdapter, pa).Bestanden && n(Massnahmen.KAdapter, leer).Unbestimmt && n(Massnahmen.KAdapter, new Dictionary<string, string> { { "adapter", "99999" } }).Unbestimmt);
            up.OpStatus = 2;
            h.Ist("Anschluss ohne Verbindung: Nein", !n(Massnahmen.KAdapter, pa).Bestanden && !n(Massnahmen.KAdapter, pa).Unbestimmt);

            b.Systemschutz.RettungAn = null; bool un = n(Massnahmen.KRettung, leer).Unbestimmt;
            b.Systemschutz.RettungAn = false; bool nein = !n(Massnahmen.KRettung, leer).Bestanden && !n(Massnahmen.KRettung, leer).Unbestimmt;
            b.Systemschutz.RettungAn = true;
            h.Ist("Rettungsumgebung: nicht gelesen Unlesbar, aus Nein, an Ja", un && nein && n(Massnahmen.KRettung, leer).Bestanden);

            // Meldet der Helfer einen Fehler, zaehlt er, auch wenn das Bild gut aussieht.
            var fehler = new Dictionary<string, string> { { "nachweis.bestanden", "0" }, { "nachweis.satz", "Probe: abgelehnt." }, { "adapter", up.Index.ToString() }, { "punkt", "pua" } };
            up.OpStatus = 1; b.Autostart.Dienste.Last().Zustand = "Running";
            Keine(h, "Fehler des Helfers macht jeden neuen Nachweis zum Nein", new[] { Massnahmen.KTon, Massnahmen.KAdapter, Massnahmen.KShell, Massnahmen.KRettung, Schutz.Kennung }.Where(k => n(k, fehler).Bestanden || !n(k, fehler).Satz.Contains("abgelehnt")).ToList());
        }

        // ------------------------------------------------------------ (f)

        static void Rettungsumgebung(Harness h)
        {
            h.Gruppe("Datentraeger (f): Rettungsumgebung");
            var b = h.Bild("gepflanzt-datentraeger-gesund.json"); if (b == null) return;
            const string s = "systemschutz.rettung";
            b.Systemschutz.RettungAn = null;
            h.Ist("nicht gelesen: kein Befund", Harness.Einer(h.Pruefen(b), s) == null);
            b.Systemschutz.RettungAn = true;
            h.Ist("eingeschaltet: kein Befund", Harness.Einer(h.Pruefen(b), s) == null);
            b.Systemschutz.RettungAn = false;
            Befund f = Harness.Einer(h.Pruefen(b), s);
            h.Ist("abgeschaltet: Warnung mit der Massnahme, sie einzuschalten", f != null && f.Zustand == Zustand.Warn && f.Massnahmen.SequenceEqual(new[] { Massnahmen.KRettung }));
            if (f != null) h.SaetzeTragen(new[] { f });
        }
    }
}
