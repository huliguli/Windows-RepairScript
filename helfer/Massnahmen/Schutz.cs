using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32;
using WartungsToolbox.Kern;

namespace WartungsToolbox.Helfer
{
    public static partial class MassnahmenM3
    {
        static partial void Schutz(List<Massnahme> l) { SchutzMassnahmen.Eintragen(l); }

        /// <summary>Rueckweg des Bereichs Schutz (Rueckweg.cs verteilt hierher, wie bei Netz und Sicherheit).</summary>
        public static bool ZurueckSchutzBekannt(string kennung) { return kennung == Kern.Schutz.Kennung; }
        public static string ZurueckSchutzPruefen(Sicherung si) { return SchutzMassnahmen.ZurueckPruefen(si); }
        public static bool ZurueckSchutz(Ausfuehrungskontext k, Sicherung si) { return SchutzMassnahmen.Zurueck(k, si); }
    }

    /// <summary>
    /// schutz.punkt.setzen (seit 8.5): schaltet genau einen Schutzpunkt aus kern/Schutz.cs EIN. Einen
    /// Weg "aus" gibt es hier nicht: wer die Pipe in die Hand bekaeme, koennte den PC darueber nicht
    /// schwaechen. Zurueck geht es allein ueber die Sicherung, die diese Massnahme selbst geschrieben
    /// hat (Herkunft prueft Sicherungsdatei.Lesen), und nur auf die darin gemerkten Werte.
    ///
    /// Vorbedingungen (Defender aktiv, Edition, Richtlinie) und der Nachweis kommen aus derselben
    /// Funktion wie in der Oberflaeche: Kern.Schutz.Stand ueber einem frisch gelesenen Teilbild
    /// (Sicherheitsquelle.NurSchutz). Zwei Deutungen desselben Werts kann es damit nicht geben.
    ///
    /// Regeln der Angriffsflaeche werden ueber MSFT_MpPreference.Add gesetzt, nie ueber Set: Set
    /// ersetzt alle vorhandenen Regeln, auch die, die ein Administrator eingerichtet hat.
    /// </summary>
    internal static class SchutzMassnahmen
    {
        const string DefenderNs = @"root\Microsoft\Windows\Defender";
        const string Klasse = "MSFT_MpPreference";
        const int DefenderMs = 60 * 1000;
        const string Explorer = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer";
        const string TerminalServer = @"SYSTEM\CurrentControlSet\Control\Terminal Server";
        const string Remotehilfe = @"SYSTEM\CurrentControlSet\Control\Remote Assistance";
        const string RegelVorsilbe = "r_";
        /// <summary>Vorwert "war nicht gesetzt": der Rueckweg loescht den Wert bzw. entfernt die Regel.</summary>
        const string NichtGesetzt = "-";
        static readonly string[] RegelAktionen = { "0", "1", "2", "5", "6" };

        const string K = Kern.Schutz.Kennung;

        public static void Eintragen(List<Massnahme> l)
        {
            l.Add(Massnahmenbau.Neu(Kern.Schutz.Kennung, "Schutz verstärken", 2, Pruefen, Setzen));
        }

        static string Pruefen(PlanSchritt s)
        {
            string punkt = s.Wert(Kern.Schutz.Parameter);
            return Kern.Schutz.Finde(punkt) != null ? null
                : "Den Schutzpunkt „" + Massnahmenbau.Kurz(punkt) + "“ gibt es nicht; erlaubt sind " + string.Join(", ", Kern.Schutz.Alle().Select(p => p.Schluessel)) + ".";
        }

        // ------------------------------------------------------------------ Einschalten

        static void Setzen(PlanSchritt s, Ausfuehrungskontext k)
        {
            Schutzpunkt punkt = Kern.Schutz.Finde(s.Wert(Kern.Schutz.Parameter));
            Systembild bild = Lesen();
            Schutzstand stand = Kern.Schutz.Stand(bild, punkt.Schluessel);
            k.Schreibe("   " + punkt.Titel + ": " + stand.Satz, "dim");
            if (stand.Zustand == Schutzstand.An)
            {
                Nachweise.Bestanden(k, K, "„" + punkt.Titel + "“ war schon an; nichts geändert.");
                return;
            }
            if (stand.Zustand != Schutzstand.Aus)
            {
                Nachweise.NichtBestanden(k, K, stand.Satz + " Nichts geändert.");
                return;
            }
            var parameter = new Dictionary<string, string>(StringComparer.Ordinal) { { Kern.Schutz.Parameter, punkt.Schluessel } };
            if (punkt.Schluessel == Kern.Schutz.Fernzugriff && FernSitzung())
            {
                Nachweise.NichtBestanden(k, K, "Dieses Programm läuft gerade selbst über Fernzugriff; die Sperre würde Sie aussperren. Nichts geändert.");
                return;
            }
            if (punkt.Schluessel == Kern.Schutz.Ausfuehren)
            {
                if (!LeistungMassnahmen.KontoPruefen(k, "HKCU", "Die Sperre gehört zum Benutzerprofil (HKCU).")) return;
                string sid = LeistungMassnahmen.ProfilSidNorm(LeistungMassnahmen.EigeneSid());
                if (sid == null)
                {
                    Nachweise.NichtBestanden(k, K, "Das eigene Konto ließ sich nicht lesen; ohne es gäbe es keine brauchbare Sicherung. Nichts geändert.");
                    return;
                }
                parameter[LeistungMassnahmen.ProfilSchluessel] = sid;
            }

            Dictionary<string, string> vorher = Vorwerte(punkt.Schluessel, bild);
            try { Sicherungsdatei.Schreiben(k, K, parameter, vorher); }
            catch (Exception ex)
            {
                Nachweise.NichtBestanden(k, K, "Keine Sicherung, nichts geändert: " + ex.Message);
                return;
            }
            var ziel = Zielwerte(punkt.Schluessel);
            if (k.Trocken)
            {
                foreach (var z in ziel) k.Schreibe("(trocken) " + Aufruf(punkt.Schluessel, z.Key, z.Value), "dim");
                Nachweise.Trocken(k, K, "„" + punkt.Titel + "“ wäre eingeschaltet worden; es bleibt beim jetzigen Stand.");
                return;
            }
            try { Schreiben(k, punkt.Schluessel, ziel); }
            catch (Exception ex)
            {
                AppLog.Warn("Schutzpunkt " + punkt.Schluessel + ": " + ex.Message);
                Nachweise.NichtBestanden(k, K, "„" + punkt.Titel + "“ ließ sich nicht einschalten: " + ex.Message);
                return;
            }
            // Defender uebernimmt Einstellungen im Hintergrund: bis zu 5 s nachlesen, dann gilt das Gelesene.
            for (int i = 0; i < 6; i++)
            {
                if (i > 0) Thread.Sleep(1000);
                stand = Kern.Schutz.Stand(Lesen(), punkt.Schluessel);
                if (stand.Zustand == Schutzstand.An) break;
            }
            if (stand.Zustand == Schutzstand.An)
                Nachweise.Bestanden(k, K, "„" + punkt.Titel + "“ ist eingeschaltet. " + stand.Satz);
            else
                Nachweise.NichtBestanden(k, K, "„" + punkt.Titel + "“ ist nach dem Schreiben nicht an: " + stand.Satz + " Verwaltet eine Firma oder ein Schutzprogramm diesen PC, gewinnt deren Vorgabe.");
        }

        static Systembild Lesen()
        {
            var bild = new Systembild();
            Sammler.Quellen.Sicherheitsquelle.NurSchutz(bild);
            return bild;
        }

        /// <summary>Was der Punkt schreibt: Name → Wert. Regeln tragen "r_" + GUID ohne Striche, dieselben Namen wie in der Sicherung.</summary>
        static List<KeyValuePair<string, string>> Zielwerte(string punkt)
        {
            var l = new List<KeyValuePair<string, string>>();
            switch (punkt)
            {
                case Kern.Schutz.Pua: l.Add(Paar("PUAProtection", "1")); break;
                case Kern.Schutz.Cloud: l.Add(Paar("MAPSReporting", "2")); break;
                case Kern.Schutz.Netzschutz: l.Add(Paar("EnableNetworkProtection", "1")); break;
                case Kern.Schutz.Ausfuehren: l.Add(Paar("NoRun", "1")); break;
                case Kern.Schutz.Autorun: l.Add(Paar("NoDriveTypeAutoRun", Kern.Schutz.AutorunAlle.ToString(CultureInfo.InvariantCulture))); break;
                case Kern.Schutz.Fernzugriff: l.Add(Paar("fDenyTSConnections", "1")); l.Add(Paar("fAllowToGetHelp", "0")); break;
                default: foreach (string r in Kern.Schutz.Regeln(punkt)) l.Add(Paar(RegelName(r), "1")); break;
            }
            return l;
        }

        static KeyValuePair<string, string> Paar(string name, string wert) { return new KeyValuePair<string, string>(name, wert); }

        static string RegelName(string guid) { return RegelVorsilbe + guid.Replace("-", ""); }

        /// <summary>Die heutigen Werte unter denselben Namen wie Zielwerte; „-“ = nicht gesetzt.</summary>
        static Dictionary<string, string> Vorwerte(string punkt, Systembild bild)
        {
            var d = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var z in Zielwerte(punkt)) d[z.Key] = Ist(punkt, z.Key, bild);
            return d;
        }

        static string Ist(string punkt, string name, Systembild bild)
        {
            Schutzwerte w = bild.Sicherheit.Schutz;
            int? v;
            switch (name)
            {
                case "PUAProtection": v = w.Pua; break;
                case "MAPSReporting": v = w.Cloud; break;
                case "EnableNetworkProtection": v = w.Netzschutz; break;
                case "NoRun": using (RegistryKey key = Hive(name).OpenSubKey(Explorer, false)) v = key == null ? null : Reg.Ganz(key, name); break;
                case "NoDriveTypeAutoRun": using (RegistryKey key = Reg.Hklm(Explorer, false)) v = key == null ? null : Reg.Ganz(key, name); break;
                case "fDenyTSConnections": using (RegistryKey key = Reg.Hklm(TerminalServer, false)) v = key == null ? null : Reg.Ganz(key, name); break;
                case "fAllowToGetHelp": using (RegistryKey key = Reg.Hklm(Remotehilfe, false)) v = key == null ? null : Reg.Ganz(key, name); break;
                default: v = Kern.Schutz.RegelAktion(w.Regeln, Kern.Schutz.Regeln(punkt).First(r => RegelName(r) == name)); break;
            }
            return v.HasValue ? v.Value.ToString(CultureInfo.InvariantCulture) : NichtGesetzt;
        }

        static RegistryKey Hive(string name)
        {
            return RegistryKey.OpenBaseKey(name == "NoRun" ? RegistryHive.CurrentUser : RegistryHive.LocalMachine, RegistryView.Registry64);
        }

        static string RegPfad(string name)
        {
            return name == "fDenyTSConnections" ? TerminalServer : name == "fAllowToGetHelp" ? Remotehilfe : Explorer;
        }

        static bool IstRegel(string name) { return name.StartsWith(RegelVorsilbe, StringComparison.Ordinal); }

        static string Aufruf(string punkt, string name, string wert)
        {
            if (IstRegel(name)) return "WMI " + Klasse + (wert == NichtGesetzt ? ".Remove(" : ".Add(") + name.Substring(RegelVorsilbe.Length) + " = " + wert + ")";
            if (Kern.Schutz.BrauchtDefender(punkt)) return "WMI " + Klasse + ".Set(" + name + " = " + wert + ")";
            return "Registry " + (name == "NoRun" ? "HKCU" : "HKLM") + "\\" + RegPfad(name) + "\\" + name + (wert == NichtGesetzt ? " löschen" : " = " + wert);
        }

        /// <summary>Schreibt die Werte eines Punkts, hin wie zurück; „-“ löscht den Wert bzw. entfernt die Regel. Wirft mit einem lesbaren Satz.</summary>
        static void Schreiben(Ausfuehrungskontext k, string punkt, IEnumerable<KeyValuePair<string, string>> werte)
        {
            foreach (var z in werte)
            {
                k.Schreibe("›  " + Aufruf(punkt, z.Key, z.Value), "dim");
                if (IstRegel(z.Key))
                {
                    string guid = Kern.Schutz.Regeln(punkt).First(r => RegelName(r) == z.Key);
                    bool weg = z.Value == NichtGesetzt;
                    var p = new Dictionary<string, object>
                    {
                        { "AttackSurfaceReductionRules_Ids", new[] { guid } },
                        { "AttackSurfaceReductionRules_Actions", new[] { weg ? (byte)1 : byte.Parse(z.Value, CultureInfo.InvariantCulture) } },
                    };
                    Defender(weg ? "Remove" : "Add", p);
                }
                else if (Kern.Schutz.BrauchtDefender(punkt))
                {
                    // Defender kennt kein "nicht gesetzt" fuer diese drei Zahlen; ein fehlender Vorwert
                    // kaeme nie in die Sicherung (Stand waere dann unlesbar), 0 ist die Vorgabe.
                    Defender("Set", new Dictionary<string, object> { { z.Key, z.Value == NichtGesetzt ? (byte)0 : byte.Parse(z.Value, CultureInfo.InvariantCulture) } });
                }
                else
                {
                    using (RegistryKey basis = Hive(z.Key))
                    using (RegistryKey key = basis.CreateSubKey(RegPfad(z.Key), RegistryKeyPermissionCheck.ReadWriteSubTree))
                    {
                        if (key == null) throw new InvalidOperationException("Der Schlüssel " + RegPfad(z.Key) + " ließ sich nicht öffnen.");
                        if (z.Value == NichtGesetzt) key.DeleteValue(z.Key, false);
                        else key.SetValue(z.Key, int.Parse(z.Value, CultureInfo.InvariantCulture), RegistryValueKind.DWord);
                    }
                }
            }
        }

        /// <summary>
        /// MSFT_MpPreference.Set/Add/Remove mit benannten Parametern: die Methoden haben ueber hundert
        /// wahlfreie Eingaben, und jede, die nicht genannt wird, muss leer bleiben (Wmi2 fuellt nach
        /// Position und passt hier nicht).
        /// </summary>
        static void Defender(string methode, Dictionary<string, object> werte)
        {
            long? rc = Zeitgrenze.Mit(() =>
            {
                var scope = new ManagementScope(DefenderNs);
                scope.Connect();
                using (var cls = new ManagementClass(scope, new ManagementPath(Klasse), null))
                using (ManagementBaseObject rein = cls.GetMethodParameters(methode))
                {
                    foreach (var w in werte) rein[w.Key] = w.Value;
                    using (ManagementBaseObject raus = cls.InvokeMethod(methode, rein, null))
                        return Wmi2.Ganz(raus == null ? null : raus["ReturnValue"]);
                }
            }, DefenderMs, "WMI " + Klasse + "." + methode);
            if (rc.HasValue && rc.Value != 0) throw new InvalidOperationException("Windows Defender lehnte die Änderung ab (0x" + rc.Value.ToString("X8", CultureInfo.InvariantCulture) + ").");
        }

        [DllImport("user32.dll")]
        static extern int GetSystemMetrics(int nIndex);
        const int SM_REMOTESESSION = 0x1000;

        /// <summary>true, wenn dieser Prozess in einer Remotedesktop-Sitzung laeuft.</summary>
        internal static bool FernSitzung() { return GetSystemMetrics(SM_REMOTESESSION) != 0; }

        // ------------------------------------------------------------------ Rueckweg

        public static string ZurueckPruefen(Sicherung si)
        {
            if (si == null) return "Die Sicherung ist leer.";
            Schutzpunkt punkt = Kern.Schutz.Finde(si.ParameterWert(Kern.Schutz.Parameter));
            if (punkt == null) return "Die Sicherung nennt keinen Schutzpunkt dieser Fassung (punkt).";
            foreach (var z in Zielwerte(punkt.Schluessel))
            {
                string v = si.Wert(z.Key);
                int n;
                if (v == null) return "Die Sicherung nennt keinen Vorwert für " + z.Key + ".";
                if (v == NichtGesetzt) continue;
                bool gueltig = IstRegel(z.Key) ? RegelAktionen.Contains(v)
                    : Schritte.GanzeZahl(v, 0, z.Key == "NoDriveTypeAutoRun" ? int.MaxValue : 6, out n);
                if (!gueltig) return "Der Vorwert " + z.Key + " der Sicherung ist ungültig („" + Massnahmenbau.Kurz(v) + "“).";
            }
            if (punkt.Schluessel == Kern.Schutz.Ausfuehren && LeistungMassnahmen.ProfilSidNorm(si.ParameterWert(LeistungMassnahmen.ProfilSchluessel)) == null)
                return "Die Sicherung nennt nicht, zu welchem Benutzerprofil sie gehört (" + LeistungMassnahmen.ProfilSchluessel + ").";
            return null;
        }

        public static bool Zurueck(Ausfuehrungskontext k, Sicherung si)
        {
            const string kennung = "rueckweg";
            string grund = ZurueckPruefen(si);
            if (grund != null)
            {
                Nachweise.NichtBestanden(k, kennung, grund + " Nichts zurückgestellt.");
                return false;
            }
            Schutzpunkt punkt = Kern.Schutz.Finde(si.ParameterWert(Kern.Schutz.Parameter));
            if (punkt.Schluessel == Kern.Schutz.Ausfuehren)
            {
                if (!LeistungMassnahmen.KontoPruefen(k, "HKCU", "Die Sperre gehört zum Benutzerprofil (HKCU).")) return false;
                if (!LeistungMassnahmen.ProfilPruefen(k, "HKCU", si.ParameterWert(LeistungMassnahmen.ProfilSchluessel))) return false;
            }
            Systembild bild = Lesen();
            var offen = Offen(punkt.Schluessel, si, bild);
            if (offen.Count == 0)
            {
                LeistungMassnahmen.SchonSo(k, kennung, "„" + punkt.Titel + "“ steht schon wieder so wie vor der Maßnahme; nichts geändert.");
                return true;
            }
            if (k.Trocken)
            {
                foreach (var z in offen) k.Schreibe("(trocken) " + Aufruf(punkt.Schluessel, z.Key, z.Value), "dim");
                Nachweise.Trocken(k, kennung, "„" + punkt.Titel + "“ wäre auf den Stand vor der Maßnahme zurückgestellt worden.");
                return true;
            }
            try { Schreiben(k, punkt.Schluessel, offen); }
            catch (Exception ex)
            {
                Nachweise.NichtBestanden(k, kennung, "„" + punkt.Titel + "“ ließ sich nicht zurückstellen: " + ex.Message);
                return false;
            }
            for (int i = 0; i < 6; i++)
            {
                if (i > 0) Thread.Sleep(1000);
                offen = Offen(punkt.Schluessel, si, Lesen());
                if (offen.Count == 0) break;
            }
            if (offen.Count == 0)
            {
                Nachweise.Bestanden(k, kennung, "„" + punkt.Titel + "“ steht wieder so wie vor der Maßnahme.");
                return true;
            }
            Nachweise.NichtBestanden(k, kennung, "„" + punkt.Titel + "“: " + offen.Count + " Werte stehen noch nicht wieder wie vorher"
                + (Kern.Schutz.BrauchtDefender(punkt.Schluessel) ? "; ist der Manipulationsschutz von Windows an, lässt sich das nur in der Windows-Sicherheit ändern." : "."));
            return false;
        }

        /// <summary>Die Vorwerte, die heute noch nicht wieder gelten.</summary>
        static List<KeyValuePair<string, string>> Offen(string punkt, Sicherung si, Systembild bild)
        {
            var l = new List<KeyValuePair<string, string>>();
            foreach (var z in Zielwerte(punkt))
            {
                string soll = si.Wert(z.Key), ist = Ist(punkt, z.Key, bild);
                if (IstRegel(z.Key))
                {
                    // Nicht eingerichtet, 0 und 5 wirken gleich; ein Remove, das Defender als 0 oder 5 zeigt, gilt als zurueckgestellt.
                    if (ist == soll || (RegelRuht(ist) && RegelRuht(soll))) continue;
                }
                else if (ist == soll) continue;
                l.Add(Paar(z.Key, soll));
            }
            return l;
        }

        static bool RegelRuht(string v) { return v == NichtGesetzt || v == "0" || v == "5"; }
    }
}
