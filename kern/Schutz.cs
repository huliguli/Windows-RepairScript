using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace WartungsToolbox.Kern
{
    /// <summary>
    /// Ein Punkt der Ansicht „Schutz verstärken“ (seit 8.5): eine Schutzfunktion, die Windows schon
    /// mitbringt, die ab Werk aber aus ist oder aus sein kann. Reine Daten; den Stand liest
    /// Schutz.Stand aus dem Systembild, eingeschaltet wird im Helfer (helfer/Massnahmen/Schutz.cs)
    /// über die eine Kennung schutz.punkt.setzen mit dem Parameter „punkt“.
    /// </summary>
    public class Schutzpunkt
    {
        public string Schluessel;
        public string Titel;
        public string Nutzen;
        public string Nachteil;     // was danach nicht mehr geht oder anders ist, ehrlich
        public string WasPassiert;  // der technische Vorgang für die Vorschau
        public bool Empfohlen;      // ohne spürbaren Nachteil im Alltag: für „Empfohlene einschalten“
        public bool Neuanmeldung;   // wirkt erst nach Ab- und Anmelden
    }

    /// <summary>Stand eines Schutzpunkts: an, aus, gesperrt (auf diesem PC nicht möglich, mit Grund) oder unlesbar.</summary>
    public class Schutzstand
    {
        public const string An = "an", Aus = "aus", Gesperrt = "gesperrt", Unlesbar = "unlesbar";
        public string Zustand;
        public string Satz;
    }

    /// <summary>
    /// Die Schutzpunkte und ihre Auswertung. Zwei Grundsätze:
    ///
    /// 1. Es gibt nur „einschalten“. Der Helfer kennt keinen Weg „aus“: wer die Pipe oder die
    ///    Oberfläche in die Hand bekommt, kann den PC hierüber nicht schwächen. Zurück geht es
    ///    allein über die Sicherung der eigenen Maßnahme (Verlauf, „Rückgängig“).
    /// 2. Ein Punkt, der auf diesem PC nicht wirken würde (fremder Virenschutz, Windows Home,
    ///    Richtlinie), ist „gesperrt“ mit Grund und bekommt keinen Knopf: ein eingeschalteter
    ///    Schalter ohne Wirkung wäre schlechter als keiner.
    ///
    /// Quellen: Microsoft Learn „Attack surface reduction rules reference“, „MSFT_MpPreference“,
    /// „Enable network protection“ (nur Pro und Enterprise genannt).
    /// </summary>
    public static class Schutz
    {
        public const string Kennung = "schutz.punkt.setzen";
        public const string Parameter = "punkt";
        /// <summary>Vorsilbe des Befundschlüssels, unter dem der Host einen Schutzpunkt wie einen Befund führt.</summary>
        public const string Vorsilbe = "schutz:";

        public const string Pua = "pua", Cloud = "cloud", Skripte = "skripte", Kennwoerter = "kennwoerter",
            Netzschutz = "netzschutz", Ausfuehren = "ausfuehren", Fernzugriff = "fernzugriff", Autorun = "autorun";

        /// <summary>NoDriveTypeAutoRun: jedes Bit eine Laufwerksart, 255 = alle.</summary>
        public const int AutorunAlle = 255;

        /// <summary>Regeln zur Verringerung der Angriffsfläche (ASR), GUID klein. Microsofts Referenz, geprüft am 26.12.2026.</summary>
        static readonly string[] RegelnSkripte =
        {
            "5beb7efe-fd9a-4556-801d-275e5ffc04cc",   // verschleierte Skripte
            "d3e037e1-3eb8-44c8-a917-57927947596d",   // JavaScript/VBScript startet heruntergeladene Programme
            "be9ba2d9-53ea-4cdc-84e5-9b1eeee46550",   // ausführbare Inhalte aus Mailprogramm und Webmail
            "d4f940ab-401b-4efc-aadc-ad5f3c50688a",   // Office startet untergeordnete Prozesse
            "3b576869-a4ec-4529-8536-b80a7769e899",   // Office erstellt ausführbare Dateien
            "e6db77e5-3df2-4cf1-b95a-636979351e5b",   // Dauerverankerung über WMI-Ereignisse
        };

        static readonly string[] RegelnKennwoerter =
        {
            "9e6c4e1f-7d60-472f-ba1a-a39ef669e4b2",   // Diebstahl von Anmeldedaten aus LSASS
            "56a863a9-875e-4185-98a7-b882c64b5ce5",   // Missbrauch angreifbarer signierter Treiber
        };

        static readonly Schutzpunkt[] Punkte =
        {
            new Schutzpunkt
            {
                Schluessel = Pua, Empfohlen = true,
                Titel = "Unerwünschte Beipack-Programme blockieren",
                Nutzen = "Windows Defender hält auch Werbeprogramme und Beipack-Installer auf, die kein Virus sind, aber ungefragt mitkommen.",
                Nachteil = "Einzelne Installer kostenloser Programme werden dann blockiert; freigeben können Sie sie in der Windows-Sicherheit unter „Schutzverlauf“, wenn Sie der Quelle trauen.",
                WasPassiert = "In Windows Defender wird der Schutz vor potenziell unerwünschten Anwendungen auf „blockieren“ gestellt (PUAProtection = 1); das dauert unter 5 Sekunden.",
            },
            new Schutzpunkt
            {
                Schluessel = Cloud, Empfohlen = true,
                Titel = "Unbekannte Dateien sofort prüfen lassen",
                Nutzen = "Windows Defender fragt bei unbekannten Dateien in Sekunden bei Microsoft nach, statt auf das nächste Signatur-Update zu warten.",
                Nachteil = "Dafür sendet Defender Angaben zu verdächtigen Dateien an Microsoft; ohne Internet wirkt der Punkt nicht.",
                WasPassiert = "In Windows Defender wird der cloudbasierte Schutz auf die erweiterte Stufe gestellt (MAPSReporting = 2); das dauert unter 5 Sekunden.",
            },
            new Schutzpunkt
            {
                Schluessel = Skripte, Empfohlen = true,
                Titel = "Einfallswege aus Mail, Office und Skripten sperren",
                Nutzen = "Die meisten Angriffe beginnen mit einem Mailanhang, einem Office-Dokument oder einem Skript; 6 Regeln von Windows Defender halten genau diese Wege auf.",
                Nachteil = "Firmenprogramme, die aus Word oder Excel heraus andere Programme starten, können blockiert werden; „Rückgängig“ im Verlauf stellt die 6 Regeln wieder zurück.",
                WasPassiert = "In Windows Defender werden 6 Regeln zur Verringerung der Angriffsfläche auf „blockieren“ gestellt; andere Regeln, die es schon gibt, bleiben unverändert.",
            },
            new Schutzpunkt
            {
                Schluessel = Kennwoerter, Empfohlen = true,
                Titel = "Angemeldete Kennwörter vor Diebstahl schützen",
                Nutzen = "Schadsoftware liest Kennwörter gern aus dem Speicher von Windows oder bringt dafür einen angreifbaren Treiber mit; 2 Regeln von Windows Defender verhindern beides.",
                Nachteil = "Sehr alte Werkzeuge zum Übertakten oder Auslesen der Hardware können ihren Treiber nicht mehr ablegen, wenn er als angreifbar bekannt ist.",
                WasPassiert = "In Windows Defender werden 2 Regeln zur Verringerung der Angriffsfläche auf „blockieren“ gestellt; andere Regeln, die es schon gibt, bleiben unverändert.",
            },
            new Schutzpunkt
            {
                Schluessel = Netzschutz, Empfohlen = true,
                Titel = "Betrugsseiten in jedem Programm sperren",
                Nutzen = "Bekannte Betrugs- und Schadseiten werden nicht nur im Browser Edge gesperrt, sondern in allen Programmen auf diesem PC.",
                Nachteil = "Wird eine Seite zu Unrecht gesperrt, lässt sie sich in keinem Browser öffnen, bis Sie den Punkt über „Rückgängig“ zurücknehmen.",
                WasPassiert = "In Windows Defender wird der Netzwerkschutz auf „blockieren“ gestellt (EnableNetworkProtection = 1); er wirkt nur zusammen mit dem Punkt „Unbekannte Dateien sofort prüfen lassen“.",
            },
            new Schutzpunkt
            {
                Schluessel = Autorun, Empfohlen = true,
                Titel = "Automatischen Start von USB-Sticks abschalten",
                Nutzen = "Ein eingesteckter USB-Stick oder eine CD startet dann nichts mehr von selbst, auch nicht über das Fenster „Automatische Wiedergabe“.",
                Nachteil = "Sticks, Kameras und CDs öffnen Sie danach selbst über den Explorer; ein Fenster mit Vorschlägen erscheint nicht mehr.",
                WasPassiert = "In der Registrierung wird die automatische Wiedergabe für alle Laufwerksarten abgeschaltet (NoDriveTypeAutoRun = 255); das dauert unter 1 Sekunde.",
            },
            new Schutzpunkt
            {
                Schluessel = Ausfuehren, Neuanmeldung = true,
                Titel = "Das Fenster „Ausführen“ sperren",
                Nutzen = "Gefälschte „Ich bin kein Roboter“-Seiten fordern dazu auf, Windows+R zu drücken und einen Befehl einzufügen; ohne dieses Fenster läuft die Masche ins Leere.",
                Nachteil = "Windows+R und der Menüpunkt „Ausführen“ gehen dann nicht mehr, und Netzwerkpfade lassen sich nicht mehr in die Adresszeile des Explorers tippen; Programme starten weiter normal.",
                WasPassiert = "Für Ihr Benutzerkonto wird die Richtlinie „Ausführen aus dem Startmenü entfernen“ gesetzt (NoRun = 1); sie wirkt, sobald Sie sich 1-mal ab- und wieder angemeldet haben.",
            },
            new Schutzpunkt
            {
                Schluessel = Fernzugriff,
                Titel = "Fernzugriff auf diesen PC schließen",
                Nutzen = "Niemand kann sich dann noch über Remotedesktop oder die Windows-Remoteunterstützung auf diesen PC schalten.",
                Nachteil = "Wenn Sie selbst von unterwegs per Remotedesktop auf diesen PC zugreifen, geht das nicht mehr; Programme wie TeamViewer oder AnyDesk sind davon nicht betroffen.",
                WasPassiert = "In der Registrierung werden Remotedesktop (fDenyTSConnections = 1) und Remoteunterstützung (fAllowToGetHelp = 0) abgeschaltet; läuft dieses Programm selbst über Fernzugriff, lehnt es ab.",
            },
        };

        public static IEnumerable<Schutzpunkt> Alle() { return Punkte; }

        public static Schutzpunkt Finde(string schluessel)
        {
            return string.IsNullOrEmpty(schluessel) ? null : Punkte.FirstOrDefault(p => p.Schluessel == schluessel);
        }

        /// <summary>Die ASR-Regeln eines Punkts; leer, wenn er keine setzt.</summary>
        public static string[] Regeln(string schluessel)
        {
            return schluessel == Skripte ? (string[])RegelnSkripte.Clone() : schluessel == Kennwoerter ? (string[])RegelnKennwoerter.Clone() : new string[0];
        }

        /// <summary>Titel einer Maßnahme für Ablauf und Verlauf: beim Schutz steht der Punkt dabei, sonst hießen alle gleich.</summary>
        public static string TitelMit(Massnahme m, IDictionary<string, string> parameter)
        {
            if (m == null) return "";
            string s;
            Schutzpunkt p = m.Kennung == Kennung && parameter != null && parameter.TryGetValue(Parameter, out s) ? Finde(s) : null;
            return p == null ? m.Titel : m.Titel + ": " + p.Titel;
        }

        // ------------------------------------------------------------------ Stand

        /// <summary>Braucht der Punkt Windows Defender als aktiven Virenschutz?</summary>
        public static bool BrauchtDefender(string schluessel)
        {
            return schluessel == Pua || schluessel == Cloud || schluessel == Skripte || schluessel == Kennwoerter || schluessel == Netzschutz;
        }

        public static Schutzstand Stand(Systembild bild, string schluessel)
        {
            if (bild == null || Finde(schluessel) == null) return Neu(Schutzstand.Unlesbar, "Diesen Schutzpunkt gibt es in dieser Fassung nicht.");
            Schutzwerte w = bild.Sicherheit.Schutz;
            if (w == null) return Neu(Schutzstand.Unlesbar, "Der Stand wurde in dieser Prüfung nicht gelesen; eine neue Prüfung holt ihn nach.");

            if (BrauchtDefender(schluessel))
            {
                string grund = DefenderGrund(bild);
                if (grund != null) return Neu(Schutzstand.Gesperrt, grund);
                if (schluessel == Netzschutz && bild.Windows.IstHome)
                    return Neu(Schutzstand.Gesperrt, "Microsoft nennt diese Funktion nur für Windows Pro und Enterprise; auf Windows Home schaltet das Programm sie nicht ein.");
                if (!w.DefenderGelesen) return Neu(Schutzstand.Unlesbar, "Die Einstellungen von Windows Defender ließen sich nicht lesen; ohne sie gibt es keine Aussage.");
            }
            else if (!w.RegistryGelesen) return Neu(Schutzstand.Unlesbar, "Die Registrierung ließ sich dafür nicht lesen; ohne sie gibt es keine Aussage.");

            switch (schluessel)
            {
                case Pua: return Schalter(w.Pua, "PUAProtection");
                case Netzschutz: return Schalter(w.Netzschutz, "EnableNetworkProtection");
                case Cloud:
                    if (!w.Cloud.HasValue) return Neu(Schutzstand.Unlesbar, "Defender hat keinen Wert für den cloudbasierten Schutz geliefert (MAPSReporting fehlt).");
                    return w.Cloud.Value > 0
                        ? Neu(Schutzstand.An, "Der cloudbasierte Schutz ist an (MAPSReporting " + w.Cloud.Value + ").")
                        : Neu(Schutzstand.Aus, "Der cloudbasierte Schutz ist aus (MAPSReporting 0).");
                case Skripte:
                case Kennwoerter: return RegelStand(w, Regeln(schluessel));
                case Ausfuehren:
                    return w.AusfuehrenGesperrt == 1
                        ? Neu(Schutzstand.An, "„Ausführen“ ist für Ihr Konto gesperrt (NoRun 1).")
                        : Neu(Schutzstand.Aus, "„Ausführen“ ist für Ihr Konto offen (NoRun " + Zahl(w.AusfuehrenGesperrt) + ").");
                case Autorun:
                    return w.AutorunSperre.HasValue && (w.AutorunSperre.Value & AutorunAlle) == AutorunAlle
                        ? Neu(Schutzstand.An, "Die automatische Wiedergabe ist für alle Laufwerksarten aus (NoDriveTypeAutoRun 255).")
                        : Neu(Schutzstand.Aus, "Die automatische Wiedergabe ist nicht für alle Laufwerksarten abgeschaltet (NoDriveTypeAutoRun " + Zahl(w.AutorunSperre) + ").");
                default: return FernzugriffStand(bild, w);
            }
        }

        /// <summary>
        /// Lohnt der Knopf „Einschalten“? Ja, wenn der Punkt aus ist, und auch, wenn nur die Rechte zum
        /// Nachsehen fehlen (Defender zeigt seine Regeln erst dem Administrator): der Helfer liest dann
        /// selbst nach und ändert nichts, falls der Punkt schon an ist.
        /// </summary>
        public static bool Einschaltbar(Systembild bild, string schluessel)
        {
            Schutzstand s = Stand(bild, schluessel);
            return s.Zustand == Schutzstand.Aus
                || (s.Zustand == Schutzstand.Unlesbar && Regeln(schluessel).Length > 0 && bild != null && bild.Sicherheit.Schutz != null
                    && bild.Sicherheit.Schutz.DefenderGelesen && bild.Sicherheit.Schutz.Regeln == null);
        }

        /// <summary>
        /// null = Windows Defender ist der aktive Virenschutz mit Echtzeitschutz; sonst der Satz,
        /// warum die Defender-Punkte hier nichts bewirken würden (im passiven Modus setzt Windows
        /// weder ASR-Regeln noch Netzwerkschutz durch).
        /// </summary>
        public static string DefenderGrund(Systembild bild)
        {
            Defender d = bild.Sicherheit.Defender;
            if (d == null) return "Der Stand von Windows Defender ließ sich nicht lesen; ohne Defender als Virenschutz wirkt dieser Punkt nicht.";
            bool passiv = !string.IsNullOrEmpty(d.Modus) && !string.Equals(d.Modus, "Normal", StringComparison.OrdinalIgnoreCase);
            if (passiv || !d.DienstAn)
            {
                string fremd = bild.Sicherheit.DrittAv.FirstOrDefault(x => !string.IsNullOrEmpty(x));
                return "Der Punkt gehört zu Windows Defender, und der ist hier nicht der aktive Virenschutz" + (fremd == null ? "" : " (das ist „" + fremd + "“)") + "; einschalten hätte keine Wirkung.";
            }
            if (!d.Echtzeit) return "Der Echtzeitschutz von Windows Defender ist aus; ohne ihn wirkt dieser Punkt nicht. Schalten Sie ihn zuerst in der Windows-Sicherheit ein.";
            return null;
        }

        static Schutzstand Schalter(int? wert, string name)
        {
            if (!wert.HasValue) return Neu(Schutzstand.Unlesbar, "Defender hat für diesen Punkt keinen Wert geliefert (" + name + " fehlt).");
            if (wert.Value == 1) return Neu(Schutzstand.An, "Der Punkt ist an (" + name + " 1).");
            return Neu(Schutzstand.Aus, wert.Value == 2
                ? "Der Punkt schreibt nur mit und blockiert nicht (" + name + " 2)."
                : "Der Punkt ist aus (" + name + " " + wert.Value.ToString(CultureInfo.InvariantCulture) + ").");
        }

        static Schutzstand RegelStand(Schutzwerte w, string[] regeln)
        {
            if (w.Regeln == null) return Neu(Schutzstand.Unlesbar, "Defender zeigt seine Regeln nur mit Administratorrechten; ohne sie gibt es keine Aussage.");
            int an = regeln.Count(r => RegelAn(w.Regeln, r));
            return an == regeln.Length
                ? Neu(Schutzstand.An, "Alle " + regeln.Length + " Regeln sind an.")
                : Neu(Schutzstand.Aus, an + " von " + regeln.Length + " Regeln sind an.");
        }

        /// <summary>Aktion einer Regel aus der Liste „guid=aktion“; null, wenn sie nicht eingerichtet ist.</summary>
        public static int? RegelAktion(IEnumerable<string> liste, string regel)
        {
            if (liste == null) return null;
            foreach (string z in liste)
            {
                int gleich = z == null ? -1 : z.IndexOf('=');
                int aktion;
                if (gleich > 0 && string.Equals(z.Substring(0, gleich), regel, StringComparison.OrdinalIgnoreCase)
                    && int.TryParse(z.Substring(gleich + 1), NumberStyles.Integer, CultureInfo.InvariantCulture, out aktion))
                    return aktion;
            }
            return null;
        }

        /// <summary>1 blockiert, 6 warnt vor dem Ausführen; beides hält auf. 2 schreibt nur mit.</summary>
        static bool RegelAn(IEnumerable<string> liste, string regel)
        {
            int? a = RegelAktion(liste, regel);
            return a == 1 || a == 6;
        }

        static Schutzstand FernzugriffStand(Systembild bild, Schutzwerte w)
        {
            Sicherheit si = bild.Sicherheit;
            // Windows Home hat keinen Remotedesktop-Host, der Sammler misst dort nicht: dann zaehlt nur die Remoteunterstützung.
            bool? rdp = si.RdpAn ?? (bild.Windows.IstHome ? false : (bool?)null);
            if (!rdp.HasValue) return Neu(Schutzstand.Unlesbar, "Ob Remotedesktop an ist, ließ sich nicht lesen; ohne den Wert gibt es keine Aussage.");
            if (rdp.Value && si.RdpHerkunft == "richtlinie")
                return Neu(Schutzstand.Gesperrt, "Remotedesktop ist über eine Richtlinie eingeschaltet; die geht vor, und das Programm ändert keine Richtlinien.");
            bool hilfeAn = !w.Fernhilfe.HasValue || w.Fernhilfe.Value != 0;
            if (!rdp.Value && !hilfeAn) return Neu(Schutzstand.An, "Remotedesktop und Remoteunterstützung sind beide aus.");
            return Neu(Schutzstand.Aus, rdp.Value && hilfeAn ? "Remotedesktop und Remoteunterstützung sind an; beides ist von außen nutzbar, wenn jemand Ihre Anmeldedaten hat."
                : rdp.Value ? "Remotedesktop ist an, die Remoteunterstützung nicht."
                : "Remotedesktop ist aus, die Remoteunterstützung aber noch erlaubt (Windows-Standard).");
        }

        static string Zahl(int? v) { return v.HasValue ? v.Value.ToString(CultureInfo.InvariantCulture) : "nicht gesetzt"; }

        static Schutzstand Neu(string zustand, string satz) { return new Schutzstand { Zustand = zustand, Satz = satz }; }
    }
}
