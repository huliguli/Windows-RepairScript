using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;

namespace WartungsToolbox.Kern
{
    /// <summary>Was ein Fehlercode der Windows-Reparatur bedeutet und was als Nächstes hilft.</summary>
    public class Fehlerdeutung
    {
        public string Bedeutung;
        public string Hilft;
        /// <summary>Ein zweiter Versuch wenige Sekunden später hat Aussicht (Zeitüberschreitung, Verbindung abgerissen).</summary>
        public bool Voruebergehend;
    }

    /// <summary>
    /// Deutung der Reparatur von Windows-Dateien (seit 8.5), reine Funktionen: die Codes, mit denen
    /// DISM scheitert, in Sätze übersetzt, und die Namen der Dateien, die SFC nicht reparieren
    /// konnte, aus den [SR]-Zeilen der CBS.log. Ein Code, der hier nicht steht, bleibt ohne Deutung;
    /// geraten wird nicht.
    /// </summary>
    public static class Reparatur
    {
        public const int DateienMax = 20;

        static readonly Dictionary<uint, Fehlerdeutung> _codes = new Dictionary<uint, Fehlerdeutung>
        {
            { 0x800F081F, D("Windows hat keine einwandfreie Vorlage für die beschädigten Teile gefunden.", "Prüfen Sie die Internetverbindung und starten Sie die Reparatur 1-mal erneut; bleibt der Code, hilft nur, Windows über sich selbst zu installieren.") },
            { 0x800F0906, D("Die Ersatzteile ließen sich nicht herunterladen.", "Prüfen Sie die Internetverbindung (auch VPN und Proxy) und starten Sie die Reparatur erneut.", true) },
            { 0x800F0907, D("Eine Richtlinie verbietet Windows, Ersatzteile aus dem Internet zu laden.", "Auf einem Firmen-PC ist das Sache der IT; auf einem privaten PC hat meist ein Tuning-Programm die Richtlinie gesetzt.") },
            { 0x800F0954, D("Windows sucht die Ersatzteile auf einem Update-Server der Firma und bekommt sie dort nicht.", "Das kann nur die IT ändern, die diesen Server (WSUS) betreibt.") },
            { 0x800F0831, D("Einem früheren Update fehlen Teile, auf denen andere aufbauen.", "Setzen Sie Windows-Update zurück und lassen Sie danach alle Updates installieren; hilft das nicht, installieren Sie Windows über sich selbst.") },
            { 0x80073712, D("Der Komponentenspeicher ist so beschädigt, dass Windows ihn nicht mehr lesen kann.", "Hier hilft nur noch, Windows über sich selbst zu installieren; Dateien und Programme bleiben dabei.") },
            { 0x80070422, D("Der Dienst Windows Update ist abgeschaltet, ohne ihn kommen keine Ersatzteile.", "Schalten Sie den Dienst im Bereich Updates wieder ein und starten Sie die Reparatur erneut.") },
            { 0x80070070, D("Auf dem Windows-Laufwerk ist nicht genug Platz für die Reparatur.", "Schaffen Sie mindestens 10 GB Platz und starten Sie die Reparatur erneut.") },
            { 0x80070005, D("Windows hat den Zugriff auf eigene Dateien verweigert.", "Oft hält ein fremder Virenschutz sie fest: wenn Sie einen haben, schalten Sie ihn nur für die Reparatur ab und danach sofort wieder ein.") },
            { 0x80070BC2, D("Windows wartet auf einen Neustart.", "Starten Sie den PC neu und danach die Reparatur erneut.") },
            { 0x80070BC9, D("Windows wartet auf einen Neustart.", "Starten Sie den PC neu und danach die Reparatur erneut.") },
            { 0x80072EE7, D("Der Update-Server von Microsoft wurde nicht gefunden.", "Prüfen Sie die Internetverbindung; geht das Internet sonst, stimmt der Namensserver nicht.") },
            { 0x8024402C, D("Der Update-Server von Microsoft wurde nicht gefunden.", "Prüfen Sie die Internetverbindung; geht das Internet sonst, stimmt der Namensserver oder ein Proxy nicht.") },
            { 0x80072EE2, D("Der Update-Server von Microsoft hat nicht rechtzeitig geantwortet.", "Versuchen Sie es in 1 Stunde noch einmal.", true) },
            { 0x80072EFD, D("Zum Update-Server von Microsoft kam keine Verbindung zustande.", "Prüfen Sie Internet, VPN und Firewall und starten Sie die Reparatur erneut.", true) },
            { 0x80072EFE, D("Die Verbindung zum Update-Server von Microsoft ist abgerissen.", "Starten Sie die Reparatur bei stabiler Verbindung erneut.", true) },
            { 0x80072F8F, D("Die sichere Verbindung zu Microsoft wurde abgelehnt, meist weil die Uhr dieses PCs falsch geht.", "Stellen Sie die Uhrzeit richtig und starten Sie die Reparatur erneut.") },
        };

        static Fehlerdeutung D(string bedeutung, string hilft, bool voruebergehend = false)
        {
            return new Fehlerdeutung { Bedeutung = bedeutung, Hilft = hilft, Voruebergehend = voruebergehend };
        }

        /// <summary>Deutung zu „0x800F081F“ (Groß-/Kleinschreibung zählt nicht) oder null.</summary>
        public static Fehlerdeutung Deuten(string code)
        {
            if (string.IsNullOrEmpty(code)) return null;
            string t = code.Trim();
            if (t.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) t = t.Substring(2);
            uint n;
            return uint.TryParse(t, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out n) ? Deuten(n) : null;
        }

        public static Fehlerdeutung Deuten(uint code)
        {
            Fehlerdeutung d;
            return _codes.TryGetValue(code, out d) ? d : null;
        }

        /// <summary>Alle hinterlegten Codes (für die Probe).</summary>
        public static IEnumerable<uint> Codes() { return _codes.Keys; }

        // CSI schreibt den Namen je nach Windows-Stand in einfachen oder doppelten Anführungszeichen,
        // davor die Länge: member file [l:24{12}]"utc.app.json" bzw. member file [l:12]'settings.dat'.
        static readonly Regex MitgliedRx = new Regex("member file \\[[^\\]]*\\]\\s*['\"]([^'\"]{1,260})['\"]", RegexOptions.CultureInvariant);

        /// <summary>Dateiname aus einer Zeile „Cannot repair member file …“; null, wenn keiner dasteht.</summary>
        public static string Dateiname(string srZeile)
        {
            if (string.IsNullOrEmpty(srZeile)) return null;
            Match m = MitgliedRx.Match(srZeile);
            if (!m.Success) return null;
            string name = m.Groups[1].Value.Trim();
            return name.Length == 0 || name.Any(char.IsControl) ? null : name;
        }
    }
}
