using System;
using System.Collections.Generic;
using System.Linq;

namespace WartungsToolbox.Kern.Regeln
{
    /// <summary>
    /// Was nach den Regeln noch ueber einen Befund zu sagen ist, fuer alle Bereiche an einer Stelle:
    ///
    ///  1. Anlauf: in den ersten Schwellen.AnlaufMinuten nach dem Start von Windows melden Geraete
    ///     und Netz Fehler, die von selbst vergehen. Gemessen auf dem Rechner des Betreibers
    ///     (90 Laeufe, 03.11. bis 26.12.2026): eine Grafikkarte mit Code 18 und ein USB-Geraet mit
    ///     Code 43 in Minute 1, im selben Windows-Start spaeter weg. Die Karte bot dabei "Treiber neu
    ///     installieren" an. Solche Befunde sind bis dahin "unknown", ohne Massnahme.
    ///
    ///  2. Abgehakt: ein Befund, den der Nutzer kennt und so lassen will, zaehlt nicht mehr als
    ///     Problem, bis sich sein Stand aendert. Der Stand steckt in der Kennung (Befund.Abhaken),
    ///     genau wie der Problemcode in der Frage eines Geraets. Welche Befunde sich abhaken lassen,
    ///     sagt die Regel, die sie anlegt; ohne Kennung gibt es kein Abhaken (volles Laufwerk,
    ///     Schutz aus, aktiver Schaedling, defekte Festplatte).
    /// </summary>
    public static class Einordnung
    {
        /// <summary>Praefix der Kennungen im Absichtsspeicher; "geraet:" gehoert den Fragen der Hardware-Regel.</summary>
        public const string Praefix = "befund:";

        /// <summary>Befunde, die kurz nach dem Start von Windows von selbst vergehen koennen.</summary>
        static readonly string[] Fluechtig =
        {
            "geraet.problem.", "netz.verbindung.keine", "netz.apipa.", "netz.gateway.fehlt", "netz.sonde.",
        };

        /// <summary>
        /// Kennung zum Abhaken: Schluessel und Stand. stand = das, was sich aendern muss, damit der
        /// Befund wieder erscheint (Zeitpunkt des letzten Ereignisses, Stufe einer Anzahl); null =
        /// der Schluessel allein sagt schon alles (ein bestimmter Ausschluss, ein bestimmtes Konto).
        /// </summary>
        public static string Kennung(string schluessel, string stand = null)
        {
            return Praefix + schluessel + (string.IsNullOrEmpty(stand) ? "" : ":" + stand);
        }

        /// <summary>
        /// Stand fuer eine Anzahl: die naechste Zweierpotenz ab n ("bis64"). 52 Startprogramme
        /// abgehakt heisst Ruhe bis 64; das 65. meldet sich wieder. Eine genaue Zahl fragte nach
        /// jeder Installation neu.
        /// </summary>
        public static string Bis(int n)
        {
            int stufe = 1;
            while (stufe < n && stufe < (1 << 30)) stufe <<= 1;
            return "bis" + stufe.ToString(System.Globalization.CultureInfo.InvariantCulture);
        }

        /// <summary>Vom Nutzer abgehakt; "so gewollt" auf eine Frage (Kennung geraet:...) ist etwas anderes.</summary>
        public static bool IstAbgehakt(Befund b)
        {
            return b != null && b.Zustand == Zustand.Absicht && b.Abhaken != null && b.Abhaken.StartsWith(Praefix, StringComparison.Ordinal);
        }

        /// <summary>true, wenn der Befund kurz nach dem Start von selbst vergehen kann.</summary>
        public static bool IstFluechtig(string schluessel)
        {
            return schluessel != null && Fluechtig.Any(f => schluessel.StartsWith(f, StringComparison.Ordinal));
        }

        public static void Anwenden(Kontext ctx, BereichErgebnis e)
        {
            Anlauf(ctx, e);
            Abgehakt(ctx, e);
        }

        static void Anlauf(Kontext ctx, BereichErgebnis e)
        {
            if (!ctx.ImAnlauf) return;
            var frueh = e.Befunde.Where(b => b.IstProblem && IstFluechtig(b.Schluessel)).ToList();
            if (frueh.Count == 0) return;
            int min = (int)Math.Floor(ctx.MinutenSeitStart.Value);
            string wann = min < 1 ? "weniger als einer Minute" : min == 1 ? "einer Minute" : min + " Minuten";
            foreach (var b in frueh)
            {
                b.Zustand = Zustand.Unknown;
                b.Satz += " Windows ist erst seit " + wann + " an; bewertet wird das ab " + Schwellen.AnlaufMinuten + " Minuten.";
                b.Rat = "Prüfen Sie den PC " + Schwellen.AnlaufMinuten + " Minuten nach dem Start noch einmal; steht der Punkt dann noch da, ist er echt.";
                b.Detail.Add("Kurz nach dem Start melden Geräte und Netzwerk Fehler, die von selbst vergehen; deshalb gibt es bis dahin kein Urteil und keine Maßnahme.");
                b.Massnahmen.Clear();
                b.Abhaken = null;
                e.Fehlend.Add(b.Titel + " (Windows ist erst seit " + wann + " an, bewertet wird ab " + Schwellen.AnlaufMinuten + " Minuten)");
            }
            // Ohne Urteil ueber diese Punkte ist der Bereich nicht "in Ordnung"; warn und bad der
            // anderen Befunde bleiben stehen (BereichErgebnis.Zustand).
            e.DatenVorhanden = false;
        }

        static void Abgehakt(Kontext ctx, BereichErgebnis e)
        {
            foreach (var b in e.Befunde)
            {
                if (!b.IstProblem || b.Abhaken == null || b.Frage != null || !ctx.E.IstAbsicht(b.Abhaken)) continue;
                b.Detail.Add("Von Ihnen abgehakt (Kennung " + b.Abhaken + "), ohne Abhaken wäre der Zustand „" + b.Zustand + "“.");
                b.Zustand = Zustand.Absicht;
                b.Rat = null;
                // Die geplante Wartung und die Karte sehen denselben Befund: was abgehakt ist,
                // bietet nichts mehr an und laeuft auch nicht im Hintergrund.
                b.Massnahmen.Clear();
            }
        }

        /// <summary>
        /// Minuten bis zum Ende des Anlaufs, wenn dort ein Befund ohne Urteil geblieben ist; null =
        /// nichts nachzumessen. Der Host sieht danach einmal von selbst nach.
        /// </summary>
        public static double? NachmessenInMinuten(Systembild s, IEnumerable<BereichErgebnis> ergebnisse)
        {
            if (s == null || ergebnisse == null) return null;
            var ctx = new Kontext(s, new Entscheidungen());
            if (!ctx.ImAnlauf) return null;
            bool offen = ergebnisse.SelectMany(x => x.Befunde).Any(b => b.Zustand == Zustand.Unknown && b.Frage == null && IstFluechtig(b.Schluessel));
            return offen ? Schwellen.AnlaufMinuten - ctx.MinutenSeitStart.Value : (double?)null;
        }
    }
}
