using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace WartungsToolbox.Kern
{
    /// <summary>
    /// Katalogeinträge der Fassung 8.5, dieselben fünf Regeln wie in Massnahmen.Katalog.cs: die
    /// Neustarts hängender Windows-Teile für „Etwas geht nicht“ (Ton, Netzwerkanschluss,
    /// Taskleiste), die Rettungsumgebung und die eine Kennung hinter „Schutz verstärken“.
    /// </summary>
    public static partial class Massnahmen
    {
        public const string KTon = "ton.dienste.neustarten";
        public const string KAdapter = "netz.adapter.neustarten";
        public const string KShell = "shell.neustarten";
        public const string KRettung = "systemschutz.rettung.einschalten";

        /// <summary>Wert des Helfers: Windows hat seine Oberfläche nicht von selbst neu gestartet, der Host soll es im Konto des Nutzers tun.</summary>
        public const string ShellFehlt = "shell.fehlt";

        /// <summary>Die Dienste hinter der Tonausgabe, in Startreihenfolge.</summary>
        public static readonly string[] TonDienste = { "AudioEndpointBuilder", "Audiosrv" };

        static void HilfeTabelle()
        {
            EintragenHelferZuerst(new Massnahme
            {
                Kennung = KTon, Stufe = 1, Bereich = Kern.Bereich.Hardware,
                Titel = "Tondienste neu starten",
                WasPassiert = "Die 2 Dienste, die in Windows für den Ton zuständig sind, werden angehalten und wieder gestartet; das dauert unter 30 Sekunden.",
                WasBleibt = "Lautstärke, gewähltes Ausgabegerät und Treiber werden nicht verändert.",
                Risiko = "Was gerade Ton abspielt oder aufnimmt, verstummt kurz; manche Programme (Browser, Videokonferenz) geben erst wieder Ton, wenn Sie sie neu öffnen.",
                Sicherung = Massnahme.SicherungKeine, Rueckweg = Massnahme.RueckwegVonSelbst, DauerSekunden = 30,
            }, TonLaeuft);

            EintragenHelferZuerst(new Massnahme
            {
                Kennung = KAdapter, Stufe = 1, Bereich = Kern.Bereich.Netz,
                Titel = "Netzwerkanschluss neu starten",
                WasPassiert = "Der Netzwerkanschluss wird 1-mal aus- und wieder eingeschaltet, wie beim Ziehen und Stecken des Kabels; das dauert 5 bis 30 Sekunden.",
                WasBleibt = "Gespeicherte WLANs, Adressen und Namensserver werden nicht verändert.",
                Risiko = "Das Internet ist für bis zu 30 Sekunden weg; laufende Downloads und Videogespräche brechen ab. Läuft dieses Programm über Fernzugriff, lehnt es ab.",
                Sicherung = Massnahme.SicherungKeine, Rueckweg = Massnahme.RueckwegVonSelbst, DauerSekunden = 30,
                Parameter = new[] { "adapter" },
            }, AdapterVerbunden);

            EintragenOhneZustand(new Massnahme
            {
                Kennung = KShell, Stufe = 1, Bereich = Kern.Bereich.Stabilitaet,
                Titel = "Taskleiste und Startmenü neu starten",
                WasPassiert = "Desktop, Taskleiste, Startmenü und Suche werden beendet, Windows startet sie von selbst neu; für 2 bis 10 Sekunden ist die Taskleiste weg.",
                WasBleibt = "Ihre offenen Programme laufen weiter, und an Einstellungen, Symbolen und Dateien ändert sich nichts.",
                Risiko = "Offene Ordnerfenster schließen sich, und wenn der Explorer gerade Dateien kopiert oder verschiebt, bricht das ab: warten Sie dann, bis er fertig ist.",
                Sicherung = Massnahme.SicherungKeine, Rueckweg = Massnahme.RueckwegVonSelbst, DauerSekunden = 15,
            }, p =>
            {
                string satz = Wert(p, HelferSatz);
                return Nachweis.Ja(string.IsNullOrEmpty(satz) ? "Die Oberfläche von Windows wurde neu gestartet; das Systembild führt sie nicht, der Helfer meldete keinen Fehler." : satz);
            });

            EintragenHelferZuerst(new Massnahme
            {
                Kennung = KRettung, Stufe = 1, Bereich = Kern.Bereich.Datentraeger,
                Titel = "Rettungsumgebung einschalten",
                WasPassiert = "Windows schaltet seine Rettungsumgebung wieder ein (reagentc /enable); das dauert unter 30 Sekunden.",
                WasBleibt = "Partitionen, Startreihenfolge und Ihre Dateien werden nicht angefasst.",
                Risiko = "Keines für Ihre Daten: fehlt die Datei der Rettungsumgebung (Winre.wim), kann Windows sie nicht einschalten, und der Nachweis sagt das.",
                Sicherung = Massnahme.SicherungKeine, Rueckweg = Massnahme.RueckwegVonSelbst, DauerSekunden = 20,
            }, RettungAn);

            EintragenHelferZuerst(new Massnahme
            {
                Kennung = Schutz.Kennung, Stufe = 2, Bereich = Kern.Bereich.Sicherheit,
                Titel = "Schutz verstärken",
                WasPassiert = "1 Schutzfunktion, die Windows schon mitbringt, wird eingeschaltet; welche, steht über dieser Vorschau.",
                WasBleibt = "Alle anderen Einstellungen von Windows und Windows Defender bleiben unverändert, und es wird nichts installiert.",
                Risiko = "Was die Funktion blockiert, geht danach nicht mehr; „Rückgängig“ im Verlauf stellt die gemerkten Werte wieder her.",
                Sicherung = Massnahme.SicherungWerte, Rueckweg = Massnahme.RueckwegSicherung, DauerSekunden = 15,
                Parameter = new[] { Schutz.Parameter },
            }, SchutzpunktAn);
        }

        static Nachweis TonLaeuft(Systembild bild, Dictionary<string, string> p)
        {
            var steht = new List<string>();
            foreach (string name in TonDienste)
            {
                Dienst d = bild.Autostart.Dienste.FirstOrDefault(x => string.Equals(x.Name, name, StringComparison.OrdinalIgnoreCase));
                if (d == null || string.IsNullOrEmpty(d.Zustand)) return Nachweis.Unlesbar("Der Dienst „" + name + "“ ist im neuen Systembild nicht zu finden; ohne ihn gibt es keinen Nachweis.");
                if (!string.Equals(d.Zustand, "Running", StringComparison.OrdinalIgnoreCase)) steht.Add("„" + (d.Anzeige ?? d.Name) + "“ (" + d.Zustand + ")");
            }
            if (steht.Count > 0) return Nachweis.Nein("Nach dem Neustart " + (steht.Count == 1 ? "läuft 1 Tondienst nicht: " : "laufen " + steht.Count + " Tondienste nicht: ") + string.Join(", ", steht) + ".");
            return Nachweis.Ja("Beide Tondienste laufen wieder; ob Sie etwas hören, kann das Programm nicht messen.");
        }

        static Nachweis AdapterVerbunden(Systembild bild, Dictionary<string, string> p)
        {
            int index;
            if (!Ganz(p, "adapter", out index)) return Nachweis.Unlesbar("Der Parameter „adapter“ fehlt oder ist keine ganze Zahl; ohne ihn gibt es keinen Nachweis.");
            Adapter a = bild.Netz.Adapter.FirstOrDefault(x => x.Index == index);
            if (a == null) return Nachweis.Unlesbar("Anschluss " + index + " ist im neuen Systembild nicht vorhanden; ohne ihn gibt es keinen Nachweis.");
            string name = AdapterName(a);
            if (a.OpStatus == 1) return Nachweis.Ja(name + " ist neu gestartet und meldet wieder eine Verbindung (Status 1).");
            return Nachweis.Nein(name + " ist wieder eingeschaltet, meldet aber keine Verbindung (Status " + a.OpStatus.ToString(CultureInfo.InvariantCulture) + "); prüfen Sie Kabel oder WLAN.");
        }

        static Nachweis RettungAn(Systembild bild, Dictionary<string, string> p)
        {
            bool? an = bild.Systemschutz.RettungAn;
            if (!an.HasValue) return Nachweis.Unlesbar("Der Zustand der Rettungsumgebung ließ sich im neuen Systembild nicht lesen (ReAgent.xml); kein Nachweis.");
            return an.Value
                ? Nachweis.Ja("Die Rettungsumgebung ist jetzt eingeschaltet (InstallState 1).")
                : Nachweis.Nein("Die Rettungsumgebung ist weiterhin abgeschaltet (InstallState 0).");
        }

        static Nachweis SchutzpunktAn(Systembild bild, Dictionary<string, string> p)
        {
            Schutzpunkt punkt = Schutz.Finde(Wert(p, Schutz.Parameter));
            if (punkt == null) return Nachweis.Unlesbar("Der Parameter „punkt“ fehlt oder nennt keinen Schutzpunkt dieser Fassung; ohne ihn gibt es keinen Nachweis.");
            Schutzstand s = Schutz.Stand(bild, punkt.Schluessel);
            string satz = "„" + punkt.Titel + "“: " + s.Satz;
            if (s.Zustand == Schutzstand.An)
                return Nachweis.Ja(punkt.Neuanmeldung ? satz + " Das wirkt, sobald Sie sich 1-mal ab- und wieder angemeldet haben." : satz);
            if (s.Zustand == Schutzstand.Aus) return Nachweis.Nein(satz);
            return Nachweis.Unlesbar(satz);
        }
    }
}
