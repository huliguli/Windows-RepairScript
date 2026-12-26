using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace WartungsToolbox.Kern
{
    /// <summary>Ein Thema der Ansicht „Etwas geht nicht“ (seit 8.5): womit der Nutzer kommt, in seinen Worten.</summary>
    public class HilfeThema
    {
        public string Schluessel;
        public string Titel;
        public string Satz;
        public string Symbol;   // Name aus ui/icons.js
    }

    /// <summary>
    /// Ein Schritt der Leiter. Art bestimmt, welche Felder zählen:
    /// massnahme (Kennung, Parameter: läuft mit Vorschau, Sicherung und Nachweis über den Helfer),
    /// werkzeug (Werkzeug = Id aus src/ActionCatalog.cs, WerkzeugTitel zur Gegenprobe),
    /// ansicht (Ziel aus Hilfe.Ansichten: eine Windows-Einstellungsseite),
    /// innen (Ziel = Ansicht dieses Programms) und rat (nur Text).
    /// </summary>
    public class HilfeSchritt
    {
        public const string ArtMassnahme = "massnahme", ArtWerkzeug = "werkzeug", ArtAnsicht = "ansicht", ArtInnen = "innen", ArtRat = "rat";
        public string Art;
        public string Titel;
        public string Warum;
        public string Kennung;
        public Dictionary<string, string> Parameter = new Dictionary<string, string>(StringComparer.Ordinal);
        public int Werkzeug = -1;
        public string WerkzeugTitel;
        public string Ziel;
        public string Knopf;    // Beschriftung bei ansicht und innen
    }

    /// <summary>
    /// Die Leitern zu „Etwas geht nicht“: je Thema eine Folge von Schritten, das Harmlose zuerst,
    /// das Einschneidende zuletzt, am Ende ein ehrlicher Rat. Reine Funktion über Thema und
    /// Systembild: was der PC schon verraten hat (abgeschalteter Dienst, abgeschaltetes Gerät,
    /// fester Namensserver, volle Platte), rückt nach vorn oder fällt weg, statt den Nutzer durch
    /// Schritte zu schicken, die hier nichts bewirken können.
    ///
    /// Der Host führt nur Schritte aus, die er selbst über Leiter(...) erzeugt hat; die Oberfläche
    /// nennt ihm lediglich die Nummer. Eine Maßnahme der Leiter durchläuft dieselbe Prüfung,
    /// Vorschau, Sicherung und denselben Nachweis wie eine Maßnahme an einem Befund.
    /// </summary>
    public static class Hilfe
    {
        /// <summary>Vorsilbe des Befundschlüssels, unter dem der Host einen Schritt wie einen Befund führt („hilfe:3“).</summary>
        public const string Vorsilbe = "hilfe:";

        public const string Internet = "internet", Ton = "ton", Drucker = "drucker", Suche = "suche", Update = "update",
            Apps = "apps", Langsam = "langsam", Absturz = "absturz";

        /// <summary>Ab dieser Build-Nummer (Windows 11 22H2) gibt es „Probleme mithilfe von Windows Update beheben“ unter Einstellungen > Wiederherstellung.</summary>
        public const int BuildNeuinstallation = 22621;

        const int NeustartRatTage = 7;   // Wahl: ab einer Woche ohne Neustart steht der Neustart an erster Stelle mit Zahl

        static readonly HilfeThema[] _themen =
        {
            new HilfeThema { Schluessel = Internet, Symbol = "globe", Titel = "Internet geht nicht", Satz = "Seiten laden nicht, das WLAN hängt oder die Verbindung bricht ab." },
            new HilfeThema { Schluessel = Ton, Symbol = "play", Titel = "Kein Ton", Satz = "Lautsprecher oder Kopfhörer bleiben stumm." },
            new HilfeThema { Schluessel = Drucker, Symbol = "printer", Titel = "Drucker druckt nicht", Satz = "Aufträge hängen fest oder der Drucker gilt als offline." },
            new HilfeThema { Schluessel = Suche, Symbol = "search", Titel = "Startmenü, Suche oder Taskleiste hängt", Satz = "Ein Klick bewirkt nichts, Symbole fehlen oder die Suche findet nichts." },
            new HilfeThema { Schluessel = Update, Symbol = "download", Titel = "Windows-Update schlägt fehl", Satz = "Updates laden nicht, brechen ab oder kommen immer wieder." },
            new HilfeThema { Schluessel = Apps, Symbol = "package", Titel = "Store oder Apps starten nicht", Satz = "Der Microsoft Store oder eine App geht nicht auf oder schließt sich sofort." },
            new HilfeThema { Schluessel = Langsam, Symbol = "activity", Titel = "Der PC ist langsam", Satz = "Starten, Öffnen und Umschalten dauern länger als früher." },
            new HilfeThema { Schluessel = Absturz, Symbol = "alert", Titel = "Abstürze oder blauer Bildschirm", Satz = "Der PC geht aus, startet neu oder zeigt einen blauen Bildschirm." },
        };

        /// <summary>Die einzigen Adressen, die der Host für einen Schritt der Art „ansicht“ öffnet.</summary>
        static readonly Dictionary<string, string> _ansichten = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            { "netz", "ms-settings:network-status" },
            { "proxy", "ms-settings:network-proxy" },
            { "ton", "ms-settings:sound" },
            { "drucker", "ms-settings:printers" },
            { "apps", "ms-settings:appsfeatures" },
            { "update", "ms-settings:windowsupdate" },
            { "treiber", "ms-settings:windowsupdate-optionalupdates" },
            { "wiederherstellung", "ms-settings:recovery" },
        };

        /// <summary>Ansichten dieses Programms, die ein Schritt „innen“ öffnen darf (Schlüssel aus SUBS in ui/app.js).</summary>
        public static readonly string[] InnenZiele = { "storage", "autostart", "techniker" };

        public static IEnumerable<HilfeThema> Themen() { return _themen; }

        public static HilfeThema Thema(string schluessel)
        {
            return string.IsNullOrEmpty(schluessel) ? null : _themen.FirstOrDefault(t => t.Schluessel == schluessel);
        }

        public static IEnumerable<string> AnsichtZiele() { return _ansichten.Keys; }

        /// <summary>Adresse einer Einstellungsseite oder null; nie eine Adresse von außen.</summary>
        public static string AnsichtAdresse(string ziel)
        {
            string a;
            return ziel != null && _ansichten.TryGetValue(ziel, out a) ? a : null;
        }

        // ------------------------------------------------------------------ Leitern

        /// <summary>Die Schritte zu einem Thema, leer bei unbekanntem Thema. bild darf nicht null sein.</summary>
        public static List<HilfeSchritt> Leiter(string thema, Systembild bild)
        {
            if (bild == null) throw new ArgumentNullException("bild");
            var l = new List<HilfeSchritt>();
            switch (thema)
            {
                case Internet: InternetLeiter(l, bild); break;
                case Ton: TonLeiter(l, bild); break;
                case Drucker: DruckerLeiter(l, bild); break;
                case Suche: SucheLeiter(l, bild); break;
                case Update: UpdateLeiter(l, bild); break;
                case Apps: AppsLeiter(l, bild); break;
                case Langsam: LangsamLeiter(l, bild); break;
                case Absturz: AbsturzLeiter(l, bild); break;
            }
            return l;
        }

        static void InternetLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            Rat(l, "Erst ein zweites Gerät prüfen",
                "Öffnen Sie auf dem Handy im selben WLAN eine Seite, ohne mobile Daten. Geht sie dort auch nicht, liegt es nicht an diesem PC: ziehen Sie den Stecker des Routers für 30 Sekunden und warten Sie danach 3 Minuten.");
            GeraeteEinschalten(l, bild, "NET", "Der Netzwerkanschluss");
            Adapter a = Anschluss(bild);
            if (a != null && a.OpStatus != 1)
                Rat(l, "Kabel oder WLAN prüfen",
                    "Der Anschluss „" + Name(a) + "“ meldet keine Verbindung. Steckt das Netzwerkkabel an beiden Enden, und ist das WLAN an? Ohne diese Verbindung helfen die nächsten Schritte nicht.");
            Massnahme(l, "netz.dnscache.leeren", "Gemerkte Internet-Adressen verwerfen",
                "Hat Windows sich eine veraltete Adresse gemerkt, laden einzelne Seiten nicht, obwohl das Internet geht. Das dauert unter 1 Sekunde.");
            if (a != null)
            {
                string index = a.Index.ToString(CultureInfo.InvariantCulture);
                if (a.Dhcp != false && a.OpStatus == 1)
                    Massnahme(l, "netz.dhcp.erneuern", "Neue Adresse vom Router holen",
                        "Nach dem Aufwachen oder einem Routerwechsel hält der PC manchmal an einer Adresse fest, die nicht mehr gilt.", "adapter", index);
                Massnahme(l, "netz.adapter.neustarten", "Netzwerkanschluss neu starten",
                    "Schaltet den Anschluss „" + Name(a) + "“ 1-mal aus und wieder an; das hilft, wenn der Treiber hängt, und erspart den Neustart des PCs.", "adapter", index);
                bool fest = bild.Netz.Dns.Any(d => d.AdapterIndex == a.Index && d.Familie == 2 && d.Statisch == true);
                if (fest)
                    Massnahme(l, "netz.dns.zuruecksetzen", "Fest eingetragene Namensserver entfernen",
                        "Auf diesem PC ist ein Namensserver von Hand eingetragen. Antwortet er nicht mehr, findet der PC keine Seite, auch wenn die Leitung steht.", "adapter", index);
            }
            if (bild.Netz.Proxy.WinInetAktiv == true || !string.IsNullOrEmpty(bild.Netz.Proxy.PacUrl))
                Ansicht(l, "proxy", "Umleitung (Proxy) prüfen", "Ihr Internetverkehr läuft über einen Proxy. Haben Sie den nicht selbst eingerichtet, schalten Sie ihn dort ab; in Firmennetzen gehört er dazu und bleibt an.", "Proxy-Einstellungen öffnen");
            Werkzeug(l, 21, "Uhrzeit richtig stellen",
                "Geht die Uhr falsch, lehnen fast alle Seiten die Verbindung mit einem Sicherheitsfehler ab, obwohl das Internet nicht gestört ist.");
            Massnahme(l, "netz.winsock.zuruecksetzen", "Netzwerkschicht von Windows zurücksetzen",
                "Reste gelöschter VPN- oder Virenschutzprogramme können die Netzwerkschicht blockieren. Das Zurücksetzen wirkt nicht sofort, sondern erst nach 1 Neustart.");
            Rat(l, "Wenn es jetzt noch nicht geht",
                "Trennen Sie ein laufendes VPN und starten Sie den PC 1-mal neu. Hilft das nicht, ist entweder der Netzwerktreiber oder der Anschluss selbst defekt; ein USB-WLAN-Stift zeigt in 5 Minuten, welches von beiden.");
        }

        static void TonLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            GeraeteEinschalten(l, bild, "MEDIA", "Die Soundkarte");
            DienstEinschalten(l, bild, "AudioEndpointBuilder", "Der Dienst, der Lautsprecher und Kopfhörer findet,");
            DienstEinschalten(l, bild, "Audiosrv", "Der Tondienst von Windows");
            Ansicht(l, "ton", "Richtiges Ausgabegerät wählen",
                "Windows schaltet beim Anstecken von Bildschirm, Headset oder Bluetooth oft das Ausgabegerät um. Wählen Sie dort Ihre Lautsprecher aus und prüfen Sie, dass die Lautstärke nicht auf 0 steht.", "Ton-Einstellungen öffnen");
            Massnahme(l, "ton.dienste.neustarten", "Tondienste neu starten",
                "Hängt der Tondienst, bleibt der PC stumm, obwohl alles richtig eingestellt ist. Das dauert unter 30 Sekunden und erspart den Neustart.");
            Geraet kaputt = bild.Geraete.FirstOrDefault(g => g.Present && Klasse(g, "MEDIA") && g.ProblemCode.HasValue && g.ProblemCode.Value != 0 && g.ProblemCode.Value != 22 && !string.IsNullOrEmpty(g.InstanzId));
            if (kaputt != null)
                Massnahme(l, "geraet.treiber.neu", "Tontreiber neu einrichten",
                    "„" + (kaputt.Name ?? kaputt.InstanzId) + "“ meldet Fehlercode " + kaputt.ProblemCode.Value + "; Windows richtet das Gerät dabei von vorn ein.", "instanzId", kaputt.InstanzId);
            Rat(l, "Wenn es jetzt noch stumm ist",
                "Stecken Sie Kopfhörer oder Lautsprecher an eine andere Buchse und an ein zweites Gerät. Bleiben sie auch dort stumm, sind sie defekt; wenn sie dort gehen, fehlt meist der Treiber des PC- oder Mainboard-Herstellers.");
        }

        static void DruckerLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            Rat(l, "Drucker aus- und einschalten",
                "Schalten Sie den Drucker für 10 Sekunden aus und wieder an, und prüfen Sie Papier und Tinte. Druckt er über WLAN, muss er im selben Netz sein wie dieser PC, nicht im Gastnetz.");
            DienstEinschalten(l, bild, "Spooler", "Der Druckdienst von Windows");
            Werkzeug(l, 20, "Drucker wieder zum Laufen bringen",
                "1 festhängender Auftrag blockiert alle folgenden. Alle wartenden Aufträge werden verworfen und müssen neu gedruckt werden; der Drucker selbst bleibt eingerichtet.");
            Ansicht(l, "drucker", "Drucker entfernen und neu hinzufügen",
                "Hat der Drucker eine neue Adresse bekommen, zeigt der alte Eintrag ins Leere. Entfernen Sie ihn dort und fügen Sie ihn neu hinzu; das dauert etwa 2 Minuten.", "Drucker-Einstellungen öffnen");
            Rat(l, "Wenn er jetzt noch nicht druckt",
                "Druckt er eine Testseite über sein eigenes Menü, fehlt nur der Treiber: den gibt es auf der Seite des Herstellers. Druckt er auch die nicht, liegt es am Drucker, nicht am PC.");
        }

        static void SucheLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            Massnahme(l, "shell.neustarten", "Taskleiste und Startmenü neu starten",
                "Desktop, Taskleiste, Startmenü und Suche sind eigene Programme und können hängen bleiben. Der Neustart dauert unter 15 Sekunden; offene Ordnerfenster schließen sich dabei, Ihre Programme laufen weiter.");
            DienstEinschalten(l, bild, "WSearch", "Der Suchdienst von Windows");
            Werkzeug(l, 22, "Windows-Suche neu aufbauen",
                "Nur nötig, wenn die Suche nichts oder das Falsche findet: das Verzeichnis wird gelöscht und in den nächsten Stunden neu angelegt.");
            DateienReparieren(l);
            Neuinstallation(l, bild);
        }

        static void UpdateLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            NeustartRat(l, bild, "Ein angefangenes Update wartet oft nur auf den Neustart.");
            foreach (string name in new[] { "wuauserv", "bits", "cryptsvc" })
            {
                Dienst d = DienstVon(bild, name);
                if (d != null && string.Equals(d.Startart, "Disabled", StringComparison.OrdinalIgnoreCase))
                    Massnahme(l, "update.dienst.aktivieren", "Update-Dienst „" + (d.Anzeige ?? d.Name) + "“ wieder einschalten",
                        "Der Dienst ist abgeschaltet, oft durch ein Tuning-Programm; ohne ihn lädt Windows keine Updates.", "name", name);
            }
            DienstEinschalten(l, bild, "UsoSvc", "Der Dienst, der Updates sucht und einplant,");
            Ansicht(l, "update", "Suche noch einmal anstoßen",
                "Manche Fehler liegen bei Microsoft und sind nach 1 Stunde weg. Notieren Sie sich den Fehlercode (0x…), wenn einer dasteht.", "Windows Update öffnen");
            Massnahme(l, "update.zuruecksetzen", "Windows-Update von vorn starten",
                "Sind die heruntergeladenen Teile beschädigt, scheitert jedes Update, auch wenn es selbst in Ordnung ist. Der Zwischenspeicher wird beiseitegelegt und neu aufgebaut.");
            DateienReparieren(l);
            Neuinstallation(l, bild);
        }

        static void AppsLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            Werkzeug(l, 27, "Microsoft Store zurücksetzen",
                "Leert den Zwischenspeicher des Stores; Ihre Apps und Käufe gehen nicht verloren. Es öffnet sich kurz ein schwarzes Fenster, danach der Store.");
            foreach (string name in new[] { "ClipSVC", "InstallService", "AppXSvc" })
                DienstEinschalten(l, bild, name, "Ein Dienst, ohne den Apps nicht starten oder installieren,", "Manual");
            Ansicht(l, "apps", "Die App reparieren lassen",
                "Suchen Sie die App in der Liste, öffnen Sie „Erweiterte Optionen“ und klicken Sie auf „Reparieren“. Erst wenn das nicht hilft, auf „Zurücksetzen“: dabei gehen die Einstellungen dieser App verloren.", "Installierte Apps öffnen");
            Massnahme(l, "shell.neustarten", "Taskleiste und Startmenü neu starten",
                "Reagieren Apps aus dem Startmenü nicht, hängt oft nur das Startmenü selbst; Ihre Programme laufen dabei weiter.");
            DateienReparieren(l);
            Neuinstallation(l, bild);
        }

        static void LangsamLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            NeustartRat(l, bild, "Speicher und hängende Programme räumt nur ein Neustart ganz auf.");
            Volume c = bild.Volumes.FirstOrDefault(v => v.IstNutzerVolume && (v.Boot || string.Equals(v.Buchstabe, "C", StringComparison.OrdinalIgnoreCase)));
            double? frei = c != null && c.GroesseBytes > 0 ? c.FreiBytes * 100.0 / c.GroesseBytes : (double?)null;
            bool eng = frei.HasValue && frei.Value < Regeln.Schwellen.PlatzWarnPct;
            if (eng) Platz(l, frei);
            Innen(l, "autostart", "Startprogramme ausmisten",
                "Jedes Programm, das mit Windows startet, kostet Startzeit und Arbeitsspeicher. Was Sie nicht täglich brauchen, können Sie dort abschalten; gelöscht wird nichts.", "Startprogramme öffnen");
            if (bild.Sicherheit.Defender != null && Schutz.DefenderGrund(bild) == null)
                Massnahme(l, "sicherheit.schnellscan", "Nach Schadsoftware sehen",
                    "Schadprogramme, die im Hintergrund rechnen, bremsen den PC, ohne dass ein Fenster aufgeht. Der Schnellscan dauert meist 2 bis 10 Minuten.");
            if (!eng) Platz(l, frei);
            if (c != null && !string.IsNullOrEmpty(c.Buchstabe))
                Massnahme(l, "volume.optimieren", "Laufwerk " + c.Buchstabe + ": optimieren",
                    "Windows ordnet eine Festplatte neu oder meldet einer SSD die freien Bereiche; das geschieht sonst 1-mal in der Woche von selbst, wenn die Aufgabe nicht abgeschaltet ist.", "buchstabe", c.Buchstabe);
            bool hdd = bild.Datentraeger.Count > 0 && bild.Datentraeger.All(d => d.IstHdd);
            Rat(l, "Wenn es jetzt noch langsam ist",
                hdd ? "In diesem PC steckt keine SSD, sondern nur eine Festplatte mit drehenden Scheiben. Eine SSD für Windows bringt hier mehr als jede Software; der Umbau dauert in einer Werkstatt etwa 1 Stunde."
                    : "Öffnen Sie den Task-Manager (Strg+Umschalt+Esc) und klicken Sie nacheinander auf CPU, Arbeitsspeicher und Datenträger: das oberste Programm der Liste ist der Grund, wenn sein Wert dauerhaft über 50 % liegt.");
        }

        static void AbsturzLeiter(List<HilfeSchritt> l, Systembild bild)
        {
            Werkzeug(l, 23, "Abstürze der letzten Zeit anzeigen",
                "Zeigt, wann der PC abgestürzt ist und mit welchem Fehlercode. Häufen sie sich seit einem Datum, ist das, was Sie an dem Tag eingebaut oder installiert haben, der erste Verdacht; geändert wird dabei nichts.");
            Ansicht(l, "treiber", "Treiber-Updates nachsehen",
                "Die meisten blauen Bildschirme kommen von Treibern. Installieren Sie dort nur Treiber für Geräte, die Probleme machen, nicht wahllos alle.", "Optionale Updates öffnen");
            Volume c = bild.Volumes.FirstOrDefault(v => v.IstNutzerVolume && (v.Boot || string.Equals(v.Buchstabe, "C", StringComparison.OrdinalIgnoreCase)));
            if (c != null && !string.IsNullOrEmpty(c.Buchstabe))
                Massnahme(l, "volume.scan", "Laufwerk " + c.Buchstabe + ": auf Fehler prüfen",
                    "Ein beschädigtes Dateisystem lässt Windows an zufälligen Stellen abstürzen. Die Prüfung läuft im Betrieb und repariert noch nichts.", "buchstabe", c.Buchstabe);
            DateienReparieren(l);
            Massnahme(l, "stabilitaet.speichertest.planen", "Arbeitsspeicher testen",
                "Defekter Arbeitsspeicher ist die häufigste Hardware-Ursache. Der Test läuft beim nächsten Neustart 10 bis 30 Minuten; das Ergebnis meldet Windows nach dem Anmelden.");
            Rat(l, "Übertaktung und Wärme ausschließen",
                "Stellen Sie im BIOS die Voreinstellungen wieder her (auch XMP oder EXPO für den Arbeitsspeicher aus) und entfernen Sie Staub aus den Lüftern. Hören die Abstürze danach auf, war es keine Software.");
            Innen(l, "techniker", "Bericht für einen Fachmann",
                "Alle Messwerte dieser Prüfung in einer Tabelle zum Kopieren; ohne die Fehlercodes daraus kann auch ein Fachmann nur raten.", "Bericht öffnen");
            Neuinstallation(l, bild);
        }

        // ------------------------------------------------------------------ Bausteine

        static void Platz(List<HilfeSchritt> l, double? frei)
        {
            Innen(l, "storage", "Speicherplatz schaffen",
                (frei.HasValue ? "Auf dem Windows-Laufwerk sind " + frei.Value.ToString("0", CultureInfo.InvariantCulture) + " % frei. " : "")
                + "Unter etwa 10 % freiem Platz wird Windows spürbar langsamer; die Ansicht zeigt, was sich gefahrlos wegräumen lässt, und löscht nichts ohne Ihre Auswahl.", "Speicherplatz ansehen");
        }

        static void NeustartRat(List<HilfeSchritt> l, Systembild bild, string grund)
        {
            DateTime? start = Zeit.Lesen(bild.Windows.LetzterStartUtc), jetzt = Zeit.Lesen(bild.AufgezeichnetUtc);
            double tage = start.HasValue && jetzt.HasValue ? (jetzt.Value - start.Value).TotalDays : -1;
            Rat(l, "Den PC neu starten",
                (tage >= NeustartRatTage ? "Dieser PC läuft seit " + ((int)tage).ToString(CultureInfo.InvariantCulture) + " Tagen ohne Neustart. " : "") + grund
                + " Wählen Sie „Neu starten“, nicht „Herunterfahren“: beim Herunterfahren hebt Windows einen Teil des alten Zustands auf.");
        }

        static void DateienReparieren(List<HilfeSchritt> l)
        {
            Massnahme(l, "dateien.reparieren", "Windows-Dateien reparieren",
                "Prüft alle Systemdateien und ersetzt beschädigte durch einwandfreie von Microsoft. Das dauert 10 bis 40 Minuten; Ihre eigenen Dateien werden nicht angefasst.");
        }

        /// <summary>Letzte Stufe: Windows über sich selbst installieren. Dateien, Programme und Einstellungen bleiben; Windows macht das selbst, dieses Programm öffnet nur die Seite.</summary>
        static void Neuinstallation(List<HilfeSchritt> l, Systembild bild)
        {
            if (bild.Windows.Build >= BuildNeuinstallation)
                Ansicht(l, "wiederherstellung", "Letzter Schritt: Windows über sich selbst installieren",
                    "Unter „Probleme mithilfe von Windows Update beheben“ installiert Windows seine aktuelle Fassung noch einmal; Dateien, Programme und Einstellungen bleiben. Das dauert 1 bis 2 Stunden. Fehlt der Punkt, wird der PC von einer Firma verwaltet.", "Wiederherstellung öffnen");
            else
                Rat(l, "Letzter Schritt: Windows über sich selbst installieren",
                    "Laden Sie das Installationsabbild (ISO) Ihrer Windows-Fassung von microsoft.com, öffnen Sie es im laufenden Windows und starten Sie „setup.exe“ mit „Persönliche Dateien und Apps behalten“. Vom USB-Stick aus gestartet geht das nicht, dort ginge alles verloren.");
        }

        static void GeraeteEinschalten(List<HilfeSchritt> l, Systembild bild, string klasse, string wer)
        {
            foreach (Geraet g in bild.Geraete.Where(g => g.Present && Klasse(g, klasse) && g.ProblemCode == 22 && EchteHardware(g)).Take(2))
                Massnahme(l, "geraet.aktivieren", "„" + (g.Name ?? "Gerät") + "“ wieder einschalten",
                    wer + " ist abgeschaltet (Code 22). Haben Sie das nicht selbst so gewollt, ist das sehr wahrscheinlich schon der Grund.", "instanzId", g.InstanzId);
        }

        static void DienstEinschalten(List<HilfeSchritt> l, Systembild bild, string name, string wer, string startart = "Automatic")
        {
            Dienst d = DienstVon(bild, name);
            if (d == null || !string.Equals(d.Startart, "Disabled", StringComparison.OrdinalIgnoreCase)) return;
            Massnahme(l, "leistung.dienst.startart", "Dienst „" + (d.Anzeige ?? d.Name) + "“ wieder einschalten",
                wer + " ist abgeschaltet, meist durch ein Tuning-Programm; ohne ihn geht es nicht.", "name", d.Name, "startart", startart);
        }

        static Dienst DienstVon(Systembild bild, string name)
        {
            return bild.Autostart.Dienste.FirstOrDefault(d => d != null && string.Equals(d.Name, name, StringComparison.OrdinalIgnoreCase));
        }

        static bool Klasse(Geraet g, string klasse) { return string.Equals(g.Klasse, klasse, StringComparison.OrdinalIgnoreCase); }

        /// <summary>Nur Steckkarten und USB-Geräte: abgeschaltete virtuelle Anschlüsse (VPN, Hyper-V) sind fast immer Absicht.</summary>
        static bool EchteHardware(Geraet g)
        {
            string id = g.InstanzId ?? "";
            return id.StartsWith("PCI\\", StringComparison.OrdinalIgnoreCase) || id.StartsWith("USB\\", StringComparison.OrdinalIgnoreCase) || id.StartsWith("HDAUDIO\\", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Der Anschluss, um den es geht: der erste verbundene physische, sonst der erste physische; null ohne einen.</summary>
        static Adapter Anschluss(Systembild bild)
        {
            var phys = bild.Netz.Adapter.Where(a => a.Physisch && !a.Virtuell).ToList();
            return phys.FirstOrDefault(a => a.OpStatus == 1) ?? phys.FirstOrDefault(a => a.OpStatus == 2);
        }

        static string Name(Adapter a) { return !string.IsNullOrEmpty(a.Name) ? a.Name : !string.IsNullOrEmpty(a.Beschreibung) ? a.Beschreibung : "Anschluss " + a.Index; }

        static void Massnahme(List<HilfeSchritt> l, string kennung, string titel, string warum, params string[] paare)
        {
            var s = new HilfeSchritt { Art = HilfeSchritt.ArtMassnahme, Kennung = kennung, Titel = titel, Warum = warum };
            for (int i = 0; i + 1 < paare.Length; i += 2) s.Parameter[paare[i]] = paare[i + 1];
            l.Add(s);
        }

        static void Werkzeug(List<HilfeSchritt> l, int id, string titel, string warum)
        {
            l.Add(new HilfeSchritt { Art = HilfeSchritt.ArtWerkzeug, Werkzeug = id, WerkzeugTitel = titel, Titel = titel, Warum = warum });
        }

        static void Ansicht(List<HilfeSchritt> l, string ziel, string titel, string warum, string knopf)
        {
            l.Add(new HilfeSchritt { Art = HilfeSchritt.ArtAnsicht, Ziel = ziel, Titel = titel, Warum = warum, Knopf = knopf });
        }

        static void Innen(List<HilfeSchritt> l, string ziel, string titel, string warum, string knopf)
        {
            l.Add(new HilfeSchritt { Art = HilfeSchritt.ArtInnen, Ziel = ziel, Titel = titel, Warum = warum, Knopf = knopf });
        }

        static void Rat(List<HilfeSchritt> l, string titel, string warum)
        {
            l.Add(new HilfeSchritt { Art = HilfeSchritt.ArtRat, Titel = titel, Warum = warum });
        }
    }
}
