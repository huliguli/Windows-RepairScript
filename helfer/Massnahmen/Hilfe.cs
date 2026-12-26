using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using WartungsToolbox.Kern;

namespace WartungsToolbox.Helfer
{
    public static partial class MassnahmenM3
    {
        static partial void Hilfe(List<Massnahme> l) { HilfeMassnahmen.Eintragen(l); }
    }

    /// <summary>
    /// Die Neustarts haengender Windows-Teile hinter "Etwas geht nicht" (seit 8.5, Stufe 1) und das
    /// Einschalten der Rettungsumgebung. Gemeinsame Regel: was angehalten wurde, wird auf jedem Weg
    /// wieder gestartet, auch nach einem Fehler oder Abbruch in der Mitte; ein PC ohne Ton, Netz oder
    /// Taskleiste waere schlimmer als der Zustand vorher.
    /// </summary>
    internal static class HilfeMassnahmen
    {
        const string NetzNs = @"root\StandardCimv2";
        const int DienstSek = 20;
        const int AdapterMs = 60 * 1000;
        const int AdapterWartenSek = 30;
        const int ShellWartenSek = 15;

        public static void Eintragen(List<Massnahme> l)
        {
            l.Add(Massnahmenbau.Neu(Kern.Massnahmen.KTon, "Tondienste neu starten", 1, s => null, TonNeustarten));
            l.Add(Massnahmenbau.Neu(Kern.Massnahmen.KAdapter, "Netzwerkanschluss neu starten", 1, AdapterPruefen, AdapterNeustarten));
            l.Add(Massnahmenbau.Neu(Kern.Massnahmen.KShell, "Taskleiste und Startmenü neu starten", 1, s => null, ShellNeustarten));
            l.Add(Massnahmenbau.Neu(Kern.Massnahmen.KRettung, "Rettungsumgebung einschalten", 1, s => null, RettungEinschalten));
        }

        // ------------------------------------------------------------------ Ton

        static void TonNeustarten(PlanSchritt s, Ausfuehrungskontext k)
        {
            const string kennung = Kern.Massnahmen.KTon;
            string[] dienste = Kern.Massnahmen.TonDienste;   // AudioEndpointBuilder zuerst: Audiosrv haengt daran
            foreach (string name in dienste)
            {
                LeistungMassnahmen.DienstStand stand = LeistungMassnahmen.DienstLesen(name);
                if (!stand.Gefunden) { Nachweise.NichtBestanden(k, kennung, "Der Dienst „" + name + "“ ist auf diesem PC nicht vorhanden; nichts geändert."); return; }
                if (string.Equals(stand.Startart, "Disabled", StringComparison.OrdinalIgnoreCase))
                {
                    Nachweise.NichtBestanden(k, kennung, "Der Dienst „" + name + "“ ist abgeschaltet und lässt sich so nicht starten; schalten Sie ihn zuerst wieder ein. Nichts geändert.");
                    return;
                }
            }

            // Alles, was vom Endpunkt-Dienst abhaengt und gerade laeuft (Audiosrv, dazu je nach PC
            // Treiberdienste): Windows haelt einen Dienst nur an, wenn kein abhaengiger mehr laeuft.
            // DependentServices liefert die ganze Kette in umgekehrter Startreihenfolge.
            var laufend = new List<string>();
            using (var basis = new ServiceController(dienste[0]))
                foreach (ServiceController d in basis.DependentServices)
                    using (d)
                        if (d.Status == ServiceControllerStatus.Running) laufend.Add(d.ServiceName);
            k.Schreibe("   Laufende Dienste, die am Ton hängen: " + (laufend.Count == 0 ? "keine" : string.Join(", ", laufend)), "dim");

            if (k.Trocken)
            {
                k.Schreibe("(trocken) Dienste anhalten: " + string.Join(", ", laufend.Concat(new[] { dienste[0] })) + "; danach in umgekehrter Folge starten", "dim");
                Nachweise.Trocken(k, kennung, "Die Tondienste wären neu gestartet worden; nichts geändert.");
                return;
            }

            string fehler = null;
            try
            {
                foreach (string name in laufend.Concat(new[] { dienste[0] }))
                {
                    if (k.IstAbgebrochen) { fehler = "Abgebrochen; die Dienste wurden wieder gestartet."; break; }
                    k.Schreibe("›  Dienst anhalten: " + name, "dim");
                    using (var d = new ServiceController(name))
                    {
                        if (d.Status == ServiceControllerStatus.Stopped) continue;
                        d.Stop();
                        d.WaitForStatus(ServiceControllerStatus.Stopped, TimeSpan.FromSeconds(DienstSek));
                    }
                }
            }
            catch (Exception ex) { fehler = "Ein Dienst ließ sich nicht anhalten: " + Innen(ex); }

            var tot = new List<string>();
            var start = dienste.Concat(Enumerable.Reverse(laufend)).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            foreach (string name in start)
            {
                k.Schreibe("›  Dienst starten: " + name, "dim");
                try
                {
                    using (var d = new ServiceController(name))
                    {
                        if (d.Status == ServiceControllerStatus.Running) continue;
                        if (d.Status != ServiceControllerStatus.StartPending) d.Start();
                        d.WaitForStatus(ServiceControllerStatus.Running, TimeSpan.FromSeconds(DienstSek));
                    }
                }
                catch (Exception ex)
                {
                    k.Schreibe("   " + name + ": " + Innen(ex), "warn");
                    tot.Add(name);
                }
            }
            var fehlt = tot.Where(n => dienste.Contains(n, StringComparer.OrdinalIgnoreCase)).ToList();
            if (fehlt.Count > 0) Nachweise.NichtBestanden(k, kennung, "Der Tondienst „" + string.Join("“ und „", fehlt) + "“ startet nicht" + (fehler == null ? "" : " (" + fehler + ")") + "; ein Neustart des PCs startet ihn erneut.");
            else if (fehler != null) Nachweise.NichtBestanden(k, kennung, fehler);
            else Nachweise.Bestanden(k, kennung, "Die Tondienste wurden neu gestartet" + (tot.Count > 0 ? "; " + tot.Count + " Zusatzdienst startet erst wieder mit Windows (" + string.Join(", ", tot) + ")." : " und laufen."));
        }

        static string Innen(Exception ex) { return (ex.InnerException ?? ex).Message; }

        // ------------------------------------------------------------------ Netzwerkanschluss

        static string AdapterPruefen(PlanSchritt s)
        {
            int idx;
            string roh = s.Wert("adapter");
            if (!Schritte.GanzeZahl(roh, 0, int.MaxValue, out idx))
                return "Der Adapter muss als ganze Zahl ab 0 angegeben sein (InterfaceIndex), nicht „" + Massnahmenbau.Kurz(roh) + "“.";
            Anschluss a = AnschlussLesen(idx);
            if (a == null) return "Anschluss Nr. " + idx + " gibt es nicht.";
            if (!a.Physisch) return "Anschluss Nr. " + idx + " (" + a.Name + ") ist virtuell; neu gestartet werden nur echte Netzwerkanschlüsse.";
            return null;
        }

        sealed class Anschluss
        {
            public string Name;
            public bool Physisch;
            public int? Betrieb;    // InterfaceOperationalStatus: 1 Up
            public int? Zustand;    // State: 2 Enabled, 3 Disabled
        }

        static Anschluss AnschlussLesen(int idx)
        {
            using (ManagementObject mo = Wmi2.Erste(NetzNs, "SELECT * FROM MSFT_NetAdapter WHERE " + Bedingung(idx)))
            {
                if (mo == null) return null;
                return new Anschluss
                {
                    Name = Sammler.Quellen.Wmi.Str(mo, "Name") ?? "Anschluss " + idx,
                    Physisch = Sammler.Quellen.Wmi.Wahr(mo, "ConnectorPresent") ?? false,
                    Betrieb = Sammler.Quellen.Wmi.Ganz(mo, "InterfaceOperationalStatus"),
                    Zustand = Sammler.Quellen.Wmi.Ganz(mo, "State"),
                };
            }
        }

        static string Bedingung(int idx) { return "InterfaceIndex = " + idx.ToString(CultureInfo.InvariantCulture); }

        static void AdapterNeustarten(PlanSchritt s, Ausfuehrungskontext k)
        {
            const string kennung = Kern.Massnahmen.KAdapter;
            int idx = int.Parse(s.Wert("adapter").Trim(), CultureInfo.InvariantCulture);
            Anschluss vorher = AnschlussLesen(idx);
            if (vorher == null) { Nachweise.NichtBestanden(k, kennung, "Anschluss Nr. " + idx + " ist nicht mehr da; nichts geändert."); return; }
            if (SchutzMassnahmen.FernSitzung())
            {
                Nachweise.NichtBestanden(k, kennung, "Dieses Programm läuft gerade über Fernzugriff; ohne Netz käme die Verbindung vielleicht nicht zurück. Nichts geändert.");
                return;
            }
            string aufruf = "WMI " + NetzNs + " MSFT_NetAdapter(" + idx + ").Restart()";
            if (k.Trocken)
            {
                k.Schreibe("(trocken) " + aufruf, "dim");
                Nachweise.Trocken(k, kennung, "Der Anschluss „" + vorher.Name + "“ wäre aus- und wieder eingeschaltet worden; nichts geändert.");
                return;
            }
            k.Schreibe("›  " + aufruf, "dim");
            string fehler = null;
            try
            {
                long? rc = Wmi2.Ganz(Wmi2.InstanzMitZeit(AdapterMs, NetzNs, "MSFT_NetAdapter", Bedingung(idx), "Restart"));
                if (rc.HasValue && rc.Value != 0) fehler = "Windows meldete Fehler " + rc.Value + ".";
            }
            catch (Exception ex) { fehler = Innen(ex); }

            // Auf jedem Weg wieder an: haengt der Treiber zwischen Aus und An, bliebe der PC ohne Netz.
            Anschluss jetzt = null;
            bool nachgeholfen = false;
            for (int i = 0; i < AdapterWartenSek; i++)
            {
                try { jetzt = AnschlussLesen(idx); } catch (Exception) { jetzt = null; }
                if (jetzt != null && jetzt.Betrieb == 1) break;
                if (jetzt != null && jetzt.Zustand == 3 && !nachgeholfen && i >= 3)
                {
                    nachgeholfen = true;
                    k.Schreibe("›  WMI " + NetzNs + " MSFT_NetAdapter(" + idx + ").Enable()", "dim");
                    try { Wmi2.InstanzMitZeit(AdapterMs, NetzNs, "MSFT_NetAdapter", Bedingung(idx), "Enable"); }
                    catch (Exception ex) { fehler = (fehler == null ? "" : fehler + " ") + "Einschalten: " + Innen(ex); }
                }
                // War vorher keine Verbindung da, lohnt langes Warten nicht: 8 s reichen, um ein Kabel zu erkennen.
                if (vorher.Betrieb != 1 && i >= 8) break;
                Thread.Sleep(1000);
            }
            if (jetzt == null || jetzt.Zustand == 3)
                Nachweise.NichtBestanden(k, kennung, "Der Anschluss „" + vorher.Name + "“ ist nach dem Neustart nicht wieder an" + (fehler == null ? "" : " (" + fehler + ")") + "; schalten Sie ihn unter „Einstellungen > Netzwerk > Erweiterte Netzwerkeinstellungen“ ein.");
            else if (fehler != null)
                Nachweise.NichtBestanden(k, kennung, "Der Anschluss „" + vorher.Name + "“ ließ sich nicht neu starten: " + fehler + " Er ist weiterhin an.");
            else if (jetzt.Betrieb == 1)
                Nachweise.Bestanden(k, kennung, "Der Anschluss „" + vorher.Name + "“ wurde neu gestartet und ist wieder verbunden.");
            else
                Nachweise.NichtBestanden(k, kennung, "Der Anschluss „" + vorher.Name + "“ wurde neu gestartet, meldet aber keine Verbindung; prüfen Sie Kabel oder WLAN.");
        }

        // ------------------------------------------------------------------ Taskleiste und Startmenue

        static readonly string[] ShellProgramme = { "StartMenuExperienceHost", "SearchHost", "SearchApp", "ShellExperienceHost" };

        [DllImport("user32.dll")]
        static extern IntPtr GetShellWindow();
        [DllImport("user32.dll")]
        static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

        /// <summary>Prozess-Id der laufenden Oberflaeche (Desktop und Taskleiste) dieser Sitzung; 0 ohne eine.</summary>
        static int ShellPid()
        {
            IntPtr w = GetShellWindow();
            uint pid = 0;
            if (w != IntPtr.Zero) GetWindowThreadProcessId(w, out pid);
            return (int)pid;
        }

        static void ShellNeustarten(PlanSchritt s, Ausfuehrungskontext k)
        {
            const string kennung = Kern.Massnahmen.KShell;
            string windir = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
            int sitzung;
            using (Process ich = Process.GetCurrentProcess()) sitzung = ich.SessionId;

            int alt = ShellPid();
            if (alt != 0)
            {
                string name = null;
                try { using (Process p = Process.GetProcessById(alt)) name = p.ProcessName; } catch (Exception) { alt = 0; }
                if (alt != 0 && !string.Equals(name, "explorer", StringComparison.OrdinalIgnoreCase))
                {
                    Nachweise.NichtBestanden(k, kennung, "Auf diesem PC läuft „" + Massnahmenbau.Kurz(name) + "“ als Oberfläche statt des Windows-Explorers; nichts geändert.");
                    return;
                }
            }

            // Nur die Programme von Windows selbst (Pfad unter dem Windows-Ordner) und nur in dieser Sitzung.
            var weitere = new List<int>();
            foreach (string name in ShellProgramme)
                foreach (Process p in Process.GetProcessesByName(name))
                    using (p)
                        if (p.SessionId == sitzung && Unter(p, windir)) weitere.Add(p.Id);

            if (k.Trocken)
            {
                k.Schreibe("(trocken) explorer.exe der Oberfläche " + (alt == 0 ? "starten" : "(Prozess " + alt + ") beenden, Windows startet sie neu") + "; dazu " + weitere.Count + " Programme für Startmenü und Suche", "dim");
                Nachweise.Trocken(k, kennung, "Die Oberfläche von Windows wäre neu gestartet worden; nichts geändert.");
                return;
            }

            foreach (int id in weitere) Beenden(k, id);
            // Kill beendet den Prozess mit einem Fehlercode; genau daran erkennt Windows (AutoRestartShell),
            // dass die Oberflaeche abgestuerzt ist, und startet sie im Konto des Nutzers neu.
            if (alt != 0) Beenden(k, alt);
            int neu = ShellAbwarten(alt, ShellWartenSek);
            if (neu != 0) Nachweise.Bestanden(k, kennung, "Desktop, Taskleiste und Startmenü wurden neu gestartet (" + (weitere.Count + 1) + " Programme); Ihre offenen Programme laufen weiter.");
            else
            {
                // AutoRestartShell ist abgeschaltet oder es lief gar keine Oberflaeche. Der Helfer startet
                // sie nicht selbst: aus ihm heraus liefe sie mit Administratorrechten, womoeglich im Konto
                // des Administrators. Das uebernimmt der Host im Konto des Nutzers (TaskleisteNachstarten).
                k.Werte[Kern.Massnahmen.ShellFehlt] = "1";
                Nachweise.NichtBestanden(k, kennung, "Windows hat die Taskleiste nach " + ShellWartenSek + " Sekunden nicht von selbst neu gestartet.");
            }
        }

        static int ShellAbwarten(int alt, int sekunden)
        {
            for (int i = 0; i < sekunden * 4; i++)
            {
                int pid = ShellPid();
                if (pid != 0 && pid != alt) return pid;
                Thread.Sleep(250);
            }
            return 0;
        }

        static bool Unter(Process p, string ordner)
        {
            try { return p.MainModule.FileName.StartsWith(ordner.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase); }
            catch (Exception) { return false; }
        }

        static void Beenden(Ausfuehrungskontext k, int pid)
        {
            try
            {
                using (Process p = Process.GetProcessById(pid))
                {
                    k.Schreibe("›  beenden: " + p.ProcessName + " (" + pid + ")", "dim");
                    p.Kill();
                    p.WaitForExit(5000);
                }
            }
            catch (ArgumentException) { }   // schon weg
            catch (Exception ex) { k.Schreibe("   Prozess " + pid + ": " + ex.Message, "warn"); }
        }

        // ------------------------------------------------------------------ Rettungsumgebung

        static void RettungEinschalten(PlanSchritt s, Ausfuehrungskontext k)
        {
            const string kennung = Kern.Massnahmen.KRettung;
            bool? an = RettungLesen();
            if (an == true) { Nachweise.Bestanden(k, kennung, "Die Rettungsumgebung ist schon eingeschaltet; nichts geändert."); return; }
            string exe = Path.Combine(Environment.SystemDirectory, "ReAgentc.exe");
            if (!File.Exists(exe)) { Nachweise.NichtBestanden(k, kennung, "Das Werkzeug ReAgentc.exe fehlt auf diesem PC; nichts geändert."); return; }
            if (k.Trocken)
            {
                k.Schreibe("(trocken) " + exe + " /enable", "dim");
                Nachweise.Trocken(k, kennung, "Die Rettungsumgebung wäre eingeschaltet worden; sie bleibt " + (an == false ? "abgeschaltet" : "ungelesen") + ".");
                return;
            }
            string tail;
            int exit = Werkzeuge.Lauf(k, exe, "/enable", 2 * 60 * 1000, null, false, out tail);
            an = RettungLesen();
            if (exit == 0 && an == true) Nachweise.Bestanden(k, kennung, "Die Rettungsumgebung ist wieder eingeschaltet; Startreparatur und „PC zurücksetzen“ stehen im Notfall bereit.");
            else Nachweise.NichtBestanden(k, kennung, "Windows konnte die Rettungsumgebung nicht einschalten (Exit " + exit + "). Meist fehlt ihre Datei Winre.wim oder der Platz auf der Wiederherstellungspartition; das nächste große Windows-Update legt sie neu an.");
        }

        static bool? RettungLesen()
        {
            var bild = new Systembild();
            Sammler.Quellen.Systemschutzquelle.Rettung(bild);
            return bild.Systemschutz.RettungAn;
        }
    }
}
