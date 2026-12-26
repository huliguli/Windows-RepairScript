"use strict";
/* =====================================================================
   Windows-Wartung - Oberflaeche

   Leitgedanke: EIN Hauptweg. Beim Oeffnen sieht der Nutzer, wie es seinem PC
   geht, und genau eine grosse Schaltflaeche. Die 28 Einzelwerkzeuge bleiben
   vollstaendig erhalten, liegen aber hinter "Alle Werkzeuge".

   Der Aktionskatalog kommt vom Host (C#) und wird NICHT hier gepflegt -
   frueher standen die Texte doppelt und waren auseinandergelaufen.

   Anrede durchgehend "Sie".
   ===================================================================== */

/* ---------- Bruecke zum Host ---------- */
const HOST = (window.chrome && window.chrome.webview) ? window.chrome.webview : null;
function send(msg){ if(HOST) HOST.postMessage(JSON.stringify(msg)); }
if(HOST) HOST.addEventListener('message', e => {
  try{ onHost(JSON.parse(e.data)); }catch(err){ console.error(err); }
});

/* ---------- Kleinkram ---------- */
const $  = s => document.querySelector(s);
const $$ = s => Array.prototype.slice.call(document.querySelectorAll(s));
function esc(s){
  return String(s==null?'':s).replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function el(tag, cls, html){
  const n = document.createElement(tag);
  if(cls) n.className = cls;
  if(html != null) n.innerHTML = html;
  return n;
}

/* ---------- Zustand ---------- */
const S = {
  catalog: null,        // vom Host
  massnahmen: {},       // Maßnahmenkatalog des Kerns je Kennung (aus catalog.massnahmen, v8.2)
  busy: false,          // ein Klick auf „Beheben“/„Rückgängig“ wartet auf die Antwort des Hosts
  shotAusfuehren: false,// Belegaufnahme: im nächsten Vorschau-Dialog „Jetzt ausführen“ klicken
  checks: [],           // Bereichszeilen des letzten Laufs (Startseite)
  befunde: [],          // einzelne Befunde des letzten Laufs (Ergebnis)
  fragen: 0,            // offene Fragen an den Nutzer
  screen: 'start',
  sub: null,            // geoeffnete Nebenansicht
  storage: null,        // letztes Ergebnis "wo steckt der Platz?"
  registry: null,       // letztes Ergebnis der Registrierungs-Pruefung
  cat: null,            // gewaehlte Werkzeug-Kategorie
  mode: null,           // 'check' | 'deep' | 'fix' | 'ergaenzen' | 'action' | 'massnahme' | 'rueckweg'
  steps: [],
  stepIndex: 0,
  stepTotal: 0,
  result: null,
  herkunft: 'tools',    // wohin „Zurück“ nach einem Werkzeug-Lauf führt (Werkzeugkasten oder die Ansicht, aus der der Host den Lauf gestartet hat)
  erhoeht: false,       // die letzte Messung lief mit Rechten (Helfer oder erhöhter Host)
  rueckkehr: null,      // 'hilfe' | 'schutz': die Ansicht, aus der die laufende Maßnahme kam; sie endet dort statt auf dem Ergebnis
  hilfeThemen: [],      // Themen von „Etwas geht nicht“ (vom Host)
  hilfe: null,          // die offene Leiter: { thema, schritte, nr, stand[], ende }
  schutzMeldung: [],    // Nachweiskarten für den Kopf der Ansicht „Schutz verstärken“
  updateVersion: '',    // Fassung aus der letzten update-Nachricht (für die Leiste nach einem abgelehnten Dialog)
  queue: [],            // vorgemerkte Aktionen (Werkzeugkasten)
  queueLaeuft: false,   // die Liste ist gesendet, aber vom Host noch nicht angenommen
  post: 'none',         // was nach dem letzten Lauf passieren soll
  delay: 60,            // Sekunden zum Abbrechen, bevor es passiert
  selfStart: false,     // startet die App mit dem PC?
  selfStartVeraltet: false, // Selbststart-Aufgabe stammt noch aus 8.0 (startet erhoeht)
  /* Rechte seit 8.1 (Modell B): der Host selbst laeuft ohne Administratorrechte.
     admin  = der Host wurde trotzdem erhoeht gestartet (erhoehte Shell, eingebauter Administrator)
     helfer = der erhoehte Helfer ist in dieser Sitzung schon verbunden (UAC-Dialog war schon)
     abnahme = Abnahmeweg der Tests (--pipe): der Helfer laeuft von aussen, kein Dialog
     Keiner der drei Werte sperrt einen Klick: was Rechte braucht, holt sie sich beim Start. */
  admin: false,
  helfer: false,
  abnahme: false,
  adminFehlend: 0,      // Messwerte des letzten Laufs, die erst mit Rechten lesbar sind
  shot: false,          // Belegaufnahme (--shot): Haken fuer Screenshots erlaubt
  glanceFehler: '',     // der Erstbefund ist gescheitert (Text vom Host)
  fremdesKonto: false,  // laeuft unter einem anderen Konto als dem angemeldeten
  laeuftAls: '',
  angemeldet: '',
  version: '',
};

const SET = {
  theme:   localStorage.getItem('theme')   || 'system',   // system | light | dark
  notify:  localStorage.getItem('notify')  !== 'false',
  confirm: localStorage.getItem('confirm') === 'true',
  autoUpdate: localStorage.getItem('autoUpdate') === 'true',
  zoom: 1,
};

/* Adresszusatz nur fuer Belegaufnahmen (--view im Shot-Modus): erzwingt ein
   Farbschema bzw. oeffnet direkt eine Ansicht. Im normalen Betrieb leer. */
let HASH = [];
try { HASH = decodeURIComponent((location.hash || '').slice(1)).split(',').filter(Boolean); }
catch(_){ HASH = (location.hash || '').slice(1).split(',').filter(Boolean); }
if(HASH.indexOf('light') >= 0) SET.theme = 'light';
if(HASH.indexOf('dark')  >= 0) SET.theme = 'dark';

/* ---------- Hell und dunkel ---------- */
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){
  const dark = SET.theme === 'dark' || (SET.theme === 'system' && darkQuery.matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
}
darkQuery.addEventListener('change', () => { if(SET.theme === 'system') applyTheme(); });
applyTheme();

/* ---------- Feste Symbole ---------- */
$('#appmark').innerHTML = svg('wrench');
$('.wc[data-win="min"]').innerHTML = svg('min');
$('.wc[data-win="max"]').innerHTML = svg('max');
$('.wc[data-win="close"]').innerHTML = svg('close');
$('#sb-ico').innerHTML = svg('power');
$('#ub-ico').innerHTML = svg('download');
$$('details.disc > summary > span[aria-hidden]').forEach(s => s.innerHTML = svg('chevron'));

/* =====================================================================
   Bildschirm-Wechsel
   ===================================================================== */
const SCREENS = { start:'#s-start', run:'#s-run', result:'#s-result', tools:'#s-tools', sub:'#s-sub' };
function show(name){
  S.screen = name;
  // Ein fertiger Lauf lässt den Abbrechen-Knopf als „Zurück“ zurück. Wer den
  // Ablauf-Bildschirm über einen anderen Weg verlässt, nimmt diesen Zustand sonst mit
  // in den nächsten Lauf - und drückt dort „Zurück“, wo „Abbrechen“ stehen müsste.
  if(name === 'run'){ $('#btn-cancel').textContent = 'Abbrechen'; $('#btn-cancel').onclick = cancelClick; }
  Object.keys(SCREENS).forEach(k => $(SCREENS[k]).classList.toggle('on', k === name));
  const box = $(SCREENS[name]);
  const h = box.querySelector('h1');
  // Kein Fokus auf die Überschrift, solange ein Dialog offen ist: der Fokus läge sonst
  // hinter dem Overlay, Tab wanderte auf „PC jetzt prüfen“, Enter startete erneut, und
  // die Fokusfalle des Dialogs griff nicht (sie kennt nur Elemente IM Dialog).
  if(h){ h.setAttribute('tabindex','-1'); if(!openDialog) h.focus({preventScroll:true}); }
  // Nach dem Fokuswechsel wieder ganz nach oben. Das Setzen im selben Durchlauf
  // reicht nicht: der Browser rollt danach noch zum fokussierten Knoten.
  box.scrollTop = 0;
  requestAnimationFrame(() => { box.scrollTop = 0; });
}
$$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
function go(where){
  if(where === 'start'){ show('start'); renderStart(); return; }
  if(where === 'tools'){ show('tools'); renderTools(); return; }
  if(where === 'hilfe-weiter'){ hilfeZeigen(); return; }
  openSub(where);
}

/* =====================================================================
   Startbildschirm
   ===================================================================== */
/* „absicht“ ist neu in v8: der Zustand ist so gewollt, der Nutzer hat es bestätigt.
   Er zählt weder als Problem noch als „keine Daten“. */
const STATE_WORD = { ok:'in Ordnung', warn:'beachten', bad:'Problem', unknown:'keine Daten', absicht:'so gewollt', frage:'Ihre Antwort' };
/* v8.4: „abgehakt“ ist im Kern derselbe Zustand absicht, aber ein anderer Satz: der Nutzer
   kennt den Punkt und will ihn nicht mehr gemeldet bekommen; gewollt hat er ihn nicht. */
const ABGEHAKT_WORD = 'abgehakt';

function renderStart(){
  const ico = $('#start-ico');
  const worst = overallOf(S.checks);

  if(!S.checks.length){
    ico.className = 'vico'; ico.innerHTML = svg('shield');
    $('#start-title').textContent = 'Ihr PC wurde noch nicht geprüft';
    $('#start-lead').textContent =
      'Die Prüfung liest aus, was in diesem PC steckt und wie es ihm geht: Festplatten, ' +
      'Geräte, Abstürze, Updates, Netzwerk, Schutz. Sie verändert dabei nichts an Ihren ' +
      'Fotos, Dokumenten oder Programmen.';
  } else {
    const n = S.checks.filter(c => c.state === 'warn' || c.state === 'bad').length;
    ico.className = 'vico ' + worst;
    ico.innerHTML = svg(worst === 'ok' ? 'checkCircle' : 'alert');
    if(worst === 'ok' && !S.fragen){
      $('#start-title').textContent = 'Auf den ersten Blick sieht alles gut aus';
      $('#start-lead').textContent =
        'Wir haben den PC gelesen und nichts Auffälliges gefunden. Die Prüfung zeigt jeden ' +
        'Messwert und bietet danach eine Tiefenprüfung der Windows-Dateien an.';
    } else if(worst === 'ok' && S.fragen){
      $('#start-title').textContent = S.fragen === 1 ? 'Eine Frage an Sie' : S.fragen + ' Fragen an Sie';
      $('#start-lead').textContent =
        'Etwas an diesem PC ist abgeschaltet oder ungewöhnlich eingestellt. Das kann Absicht sein. ' +
        'Starten Sie die Prüfung, dann können Sie es beantworten; geändert wird nichts ohne Sie.';
    } else {
      $('#start-title').textContent = n === 1
        ? 'Eine Sache sollten Sie sich ansehen'
        : n + ' Dinge sollten Sie sich ansehen';
      $('#start-lead').textContent =
        'Das ist der erste Blick. Die Prüfung zeigt zu jedem Punkt den Messwert, woher er kommt ' +
        'und was Sie tun können.';
    }
  }

  const box = $('#start-areas');
  box.innerHTML = '';
  if(!S.checks.length){
    box.appendChild(el('p','hint', S.glanceFehler ? esc(S.glanceFehler) : 'Der erste Blick auf Ihren PC wird geladen …'));
  } else {
    S.checks.forEach(c => box.appendChild(areaRow(c)));
  }

  // Seit 8.1 ist „ohne Administratorrechte“ der Normalfall und kein Mangel: Windows fragt
  // erst beim ersten Eingriff (UAC-Dialog aus dem Helfer-Start), nie beim Prüfen.
  $('#admin-line').innerHTML = svg('shield') + '<span>' + rechteSatz() + '</span>';

  if(S.adminFehlend > 0 && S.checks.length && rechteHinweisNoetig(S.erhoeht)){
    const h = el('p','hint areas-wide', esc(adminFehlendTitel(S.adminFehlend)) +
      '. Die Prüfung bietet am Ende an, sie zu ergänzen.');
    box.appendChild(h);
  }

  kontoHinweis(box);
}

/* Die Startzeile zu den Rechten. Reihenfolge: erhöhter Host schlägt alles (dann läuft der
   Helfer im selben Prozess), danach der schon verbundene Helfer, dann der Abnahmeweg.
   Der Helfer-Satz nennt die Bedingung: der Helfer beendet sich nach 10 Minuten ohne Auftrag,
   und die Oberfläche erfährt das nicht in dem Moment, sondern erst mit der nächsten
   admin-Nachricht des Hosts (die kommt nach jedem Lauf, sobald sich der Stand ändert). */
function rechteSatz(){
  if(S.admin)   return 'Läuft mit Administratorrechten. Vor Änderungen legen wir einen Sicherungspunkt an.';
  if(S.helfer)  return 'Administratorrechte wurden in dieser Sitzung erteilt. Nach 10 Minuten ohne Auftrag fragt Windows erneut.';
  if(S.abnahme) return 'Der Helfer ist über die Abnahme-Pipe verbunden. Windows fragt in dieser Sitzung nicht nach Rechten.';
  return 'Prüfen läuft ohne Administratorrechte. Windows fragt erst, wenn Sie etwas ändern lassen.';
}

/* „N Werte brauchen einmal Administratorrechte“, mit richtiger Einzahl. */
function adminFehlendTitel(n){
  return n === 1 ? 'Ein Wert braucht einmal Administratorrechte'
                 : n + ' Werte brauchen einmal Administratorrechte';
}

/* Ist das Angebot „mit Administratorrechten ergänzen“ überhaupt sinnvoll? Nicht bei
   erhöhtem Host und nicht nach einer Messung, die schon mit Rechten lief: dann holt kein
   Dialog mehr Werte herein, die Fehlerliste trägt die zugriff-Einträge trotzdem (Richtlinie,
   die Ausschlüsse auch vor Administratoren verbirgt), und die Karte führte im Kreis (B20).
   erhoeht = das Feld der Nachricht (flowResult) oder der gemerkte Stand der letzten Messung. */
function rechteHinweisNoetig(erhoeht){
  return !S.admin && erhoeht !== true;
}

/* Läuft das Programm unter einem anderen Konto als der angemeldete Mensch?
   Dann zeigen mehrere Ansichten dessen Profil statt seines eigenen. Das ist nicht
   gefährlich, aber verwirrend, und Verwirrung ist bei dieser Zielgruppe teuer.
   Deshalb steht es da, wo es auffällt, und nicht im Kleingedruckten. */
function kontoHinweis(box){
  if(!S.fremdesKonto || !box) return;
  const k = el('div','catnote');
  k.style.marginTop = '11px';
  // Der Grund unterscheidet sich: Wurde das Programm erhöht gestartet, hat Windows im
  // UAC-Dialog nach einem anderen Konto gefragt. Ohne Erhöhung wurde es unter diesem
  // Konto gestartet (etwa über „Als anderer Benutzer ausführen“).
  const grund = S.admin
    ? 'Weil das Programm mit Administratorrechten gestartet wurde, läuft es unter dem Konto, ' +
      'dessen Kennwort im Dialog eingegeben wurde. '
    : 'Das Programm wurde unter diesem Konto gestartet. ';
  k.innerHTML = svg('alert') +
    '<div><b>Sie arbeiten gerade unter dem Konto „' + esc(S.laeuftAls) + '“.</b><br>' +
    'Angemeldet ist aber „' + esc(S.angemeldet) + '“. ' + grund + 'Alles, was zu ' +
    '„Ihren“ Dateien und Programmen gehört, zeigen wir deshalb für „' + esc(S.laeuftAls) + '“: ' +
    'Startprogramme, Verlauf, der belegte Speicherplatz und die Einträge der Registrierung.<br>' +
    'Am PC selbst wird trotzdem alles richtig repariert.</div>';
  box.appendChild(k);
}

/* Das Wort auf der Plakette. Ein Bereich ohne Daten, weil eine Quelle erst mit Rechten
   lesbar ist, heißt „nicht prüfbar“ und nicht „keine Daten“: das ist kein Fehler des PCs,
   sondern eine Grenze dieser Sitzung, die sich mit einem Klick aufheben lässt. */
function stateWord(c){
  if(c.state === 'unknown' && Array.isArray(c.fehlend) && c.fehlend.length) return 'nicht prüfbar';
  return STATE_WORD[c.state];
}

function areaRow(c){
  const b = el('button','area');
  b.type = 'button';
  b.innerHTML =
    '<span class="dot ' + c.state + '" aria-hidden="true"></span>' +
    '<span class="area-b"><span class="area-t">' + esc(c.title) + '</span>' +
    '<span class="area-s">' + esc(c.summary) + '</span></span>' +
    '<span class="pill ' + c.state + '">' + stateWord(c) + '</span>';
  b.setAttribute('aria-label', c.title + ': ' + stateWord(c) + '. ' + c.summary);
  b.onclick = () => detailModal(c);
  return b;
}

function overallOf(list){
  let bad = false, warn = false, any = false;
  list.forEach(c => {
    if(c.state === 'unknown') return;
    any = true;
    if(c.state === 'bad') bad = true; else if(c.state === 'warn') warn = true;
  });
  if(!any) return 'unknown';
  return bad ? 'bad' : (warn ? 'warn' : 'ok');
}

/* Kein Rechte-Riegel mehr vor dem Knopf: Prüfen läuft ohne Rechte, und alles, was Rechte
   braucht, holt sie sich beim Start (der Host meldet „Windows fragt gleich …“ als flowDetail). */
$('#btn-check').onclick = () => startFlow('check');

/* =====================================================================
   Ablauf
   ===================================================================== */
/* Was der Ablauf-Bildschirm je Lauf sagt. Vier Läufe: 'check' liest den PC in Sekunden
   (Sammler + Regeln), 'deep' lässt DISM und SFC lesend über die Windows-Dateien laufen
   (Minuten), 'fix' repariert nur, was die Tiefenprüfung gefunden hat, 'ergaenzen' holt die
   Messwerte nach, die erst mit Administratorrechten lesbar sind (ein UAC-Dialog, dann
   etwa 10 Sekunden). 'deep' und 'fix' laufen seit 8.1 ebenfalls über den erhöhten Helfer;
   der Dialog kommt nur, wenn er in dieser Sitzung noch nicht verbunden ist. */
/* Ein Satz für alle Wege, die den Helfer brauchen. Bedingt formuliert, weil die Oberfläche
   nicht sicher weiß, ob der Helfer noch lebt (er beendet sich nach 10 Minuten Leerlauf). */
const UAC_SATZ = 'Windows fragt vorher nach Administratorrechten, falls sie in dieser Sitzung noch nicht erteilt wurden.';

const FLOW_TEXT = {
  check: {
    icon:'shield', befehl:'startCheck',
    title:'Ihr PC wird gelesen',
    lead:'Das dauert wenige Sekunden. Es wird nur gelesen, nichts verändert.',
    foot:'Sie können jederzeit abbrechen. Die Prüfung verändert nichts an Ihrem PC.' },
  deep: {
    icon:'shield', befehl:'startDeepCheck',
    title:'Die Windows-Dateien werden tief geprüft',
    lead:'Das dauert 5 bis 10 Minuten. Sie können das Fenster zur Seite legen und weiterarbeiten. ' +
         'Es wird nur gelesen, nichts verändert. ' + UAC_SATZ,
    foot:'Sie können jederzeit abbrechen. Die Prüfung verändert nichts an Ihrem PC.' },
  fix: {
    icon:'wrench', befehl:'startFix',
    title:'Ihr PC wird repariert',
    lead:'Wir beheben jetzt, was die Tiefenprüfung gefunden hat. ' + UAC_SATZ + ' Als Erstes legen wir ' +
         'einen Sicherungspunkt an. Bitte lassen Sie den PC dabei eingeschaltet.',
    foot:'Sie können abbrechen. Was bereits repariert wurde, bleibt erhalten.' },
  ergaenzen: {
    icon:'shield', befehl:'ergaenzen',
    title:'Die Messwerte werden ergänzt',
    lead:UAC_SATZ + ' Danach werden die fehlenden Werte gelesen; das dauert etwa 10 Sekunden.',
    foot:'Es wird nur gelesen, nichts verändert. Lehnen Sie den Dialog ab, bleibt das bisherige Ergebnis stehen.' },
  /* v8.2: eine Maßnahme aus einer Befundkarte und ihr Rückweg. Beide startet nie ein Klick hier
     direkt, sondern erst der Host mit flowStart (Vertrag M3 §9.1); die Überschrift kommt aus
     dessen titel. Kein befehl, weil startFlow diese Wege nicht kennt. */
  massnahme: {
    icon:'wrench', befehl:null,
    title:'Die Maßnahme wird ausgeführt',
    lead:'Drei Schritte: die Maßnahme über den Helfer, eine Nachmessung, das Ergebnis mit Nachweis. ' + UAC_SATZ,
    foot:'Sie können abbrechen. Was bis dahin geändert wurde, bleibt so; eine angelegte Sicherung bleibt liegen.' },
  rueckweg: {
    icon:'rotate', befehl:null,
    title:'Wird rückgängig gemacht',
    lead:'Die gemerkten Werte aus der Sicherung werden zurückgeschrieben, danach misst das Programm nach. ' + UAC_SATZ,
    foot:'Sie können abbrechen. Die Sicherungsdatei bleibt in jedem Fall liegen.' },
  // v8.5: mehrere Maßnahmen nacheinander, auch sie startet erst der Host mit flowStart.
  buendel: {
    icon:'wrench', befehl:null,
    title:'Die Maßnahmen werden ausgeführt',
    lead:'Eine nach der anderen, danach misst das Programm nach. Scheitert eine, laufen die übrigen trotzdem. ' + UAC_SATZ,
    foot:'Sie können abbrechen. Was bis dahin geändert wurde, bleibt so; angelegte Sicherungen bleiben liegen.' },
};

/* Ablauf-Bildschirm für einen Lauf herrichten, ohne ihn zu starten. Getrennt von
   startFlow, damit auch ein Lauf, den der Host von sich aus meldet (flowStart ohne
   vorherigen Klick), einen passenden Bildschirm bekommt statt des zuletzt gezeigten. */
function zeigeAblauf(mode){
  const t = FLOW_TEXT[mode] || FLOW_TEXT.check;
  S.mode = mode;
  S.steps = [];
  S.stepIndex = 0;
  $('#console-body').innerHTML = '';
  $('#run-steps').innerHTML = '';
  $('#run-pct').textContent = '';
  $('#run-status').textContent = 'Wird vorbereitet …';
  setBar(-1);

  $('#run-ico').className = 'vico';
  $('#run-ico').innerHTML = svg(t.icon);
  $('#run-title').textContent = t.title;
  $('#run-lead').textContent = t.lead;
  $('#run-foot').innerHTML = svg('info') + '<span>' + t.foot + '</span>';

  renderPostChoice();
  show('run');
}

function startFlow(mode){
  // Maßnahme und Rückweg haben keinen Startbefehl hier (siehe FLOW_TEXT): ein Aufruf wäre ein
  // Programmfehler, und ein Wartebildschirm ohne Befehl dahinter wäre die Sackgasse aus B29.
  if(!(FLOW_TEXT[mode] || FLOW_TEXT.check).befehl) return;
  S.rueckkehr = null;
  zeigeAblauf(mode);
  send({ type: (FLOW_TEXT[mode] || FLOW_TEXT.check).befehl });
  // Der Hauptweg schickt seine Wahl getrennt: startCheck/startFix tragen sie nicht mit,
  // und der Nutzer darf sie waehrend des Laufs noch aendern.
  send({ type:'setPost', post:S.post, delay:S.delay });
}

function setBar(pct){
  const bar = $('#run-bar'), fill = bar.querySelector('i');
  if(pct == null || pct < 0){
    bar.classList.add('indeterminate');
    bar.removeAttribute('aria-valuenow');
    fill.style.width = '35%';
    $('#run-pct').textContent = '';
  } else {
    bar.classList.remove('indeterminate');
    bar.setAttribute('aria-valuenow', pct);
    fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
    $('#run-pct').textContent = pct + ' %';
  }
}

function renderSteps(){
  const box = $('#run-steps');
  box.innerHTML = '';
  S.steps.forEach((s, i) => {
    const n = i + 1;
    const cls = n < S.stepIndex ? 'done' : (n === S.stepIndex ? 'now' : 'todo');
    const row = el('div','step ' + cls);
    row.innerHTML =
      '<span class="snum">' + (cls === 'done' ? svg('check') : n) + '</span>' +
      '<span class="step-t">' + esc(s) + '</span>' +
      '<span class="step-m">' + (cls === 'done' ? 'erledigt' : (cls === 'now' ? 'läuft …' : 'wartet')) + '</span>';
    box.appendChild(row);
  });
}

/* Nach einem fertigen Lauf wird derselbe Knopf vorübergehend zu „Zurück“. Vorher wurde
   dabei nur die Beschriftung zurückgesetzt, nicht der Klick-Griff: Ab dem ersten fertigen
   Werkzeug führte „Abbrechen“ danach lautlos in den Werkzeugkasten, OHNE etwas
   abzubrechen - der Lauf lief unsichtbar weiter. Deshalb hat der Griff jetzt einen Namen,
   auf den zurückgeschaltet werden kann. */
function cancelClick(){
  confirmModal('Vorgang abbrechen?',
    S.mode === 'fix'
      ? 'Was bereits repariert wurde, bleibt erhalten. Den Rest können Sie später erneut starten.'
      : (S.mode === 'massnahme' || S.mode === 'rueckweg' || S.mode === 'buendel')
      ? 'Der Helfer hält an der nächsten sicheren Stelle an. Was bis dahin geändert wurde, bleibt so; ' +
        'eine angelegte Sicherung bleibt liegen.'
      : 'Die Prüfung wird beendet. Ihrem PC passiert dabei nichts.',
    'Abbrechen', () => { send({type:'cancel'}); });
}
$('#btn-cancel').onclick = cancelClick;

/* =====================================================================
   Ergebnis
   ===================================================================== */
function renderResult(r){
  // Eine Antwort oder ein Haken an einer Karte weiter unten: der Nutzer bleibt, wo er war.
  const bleibt = r.mode === 'answer' && S.screen === 'result' ? $('#s-result').scrollTop : null;
  S.result = r;
  // Ein neues Ergebnis ist die Antwort auf alles, was vorher wartete („Beheben“, „Rückgängig“);
  // die Karten werden gleich frisch gezeichnet, mit freien Knöpfen.
  S.busy = false;
  const ico = $('#res-ico');
  ico.className = 'vico ' + r.overall;
  ico.innerHTML = svg(r.overall === 'ok' ? 'checkCircle' : 'alert');

  // v8.2: nach einer Maßnahme oder ihrem Rückweg trägt die Kopfzeile den Nachweis, nicht das
  // Gesamturteil; das steht darunter in den Karten wie nach jeder Prüfung (Vertrag M3 §9.4).
  const nachweis = (r.mode === 'massnahme' || r.mode === 'rueckweg') && r.nachweis ? r.nachweis : null;
  const fixedNow = r.mode === 'fix';
  const buendel = r.mode === 'buendel' && r.buendel ? r.buendel.posten || [] : null;
  if(buendel){
    const gut = buendel.filter(p => p.bestanden).length;
    ico.className = 'vico ' + (gut === buendel.length ? 'ok' : 'warn');
    ico.innerHTML = svg(gut === buendel.length ? 'checkCircle' : 'alert');
    $('#res-title').textContent = gut === buendel.length
      ? (gut === 1 ? 'Erledigt und nachgemessen' : 'Alle ' + gut + ' Maßnahmen sind erledigt')
      : gut + ' von ' + buendel.length + ' Maßnahmen sind belegt';
    $('#res-lead').textContent = (gut === buendel.length
      ? 'Die Nachmessung bestätigt jede Änderung. ' : 'Bei den übrigen steht der Grund auf der Karte. ') +
      'Darunter steht das Ergebnis der Prüfung, wie es jetzt aussieht.';
  } else if(nachweis){
    ico.className = 'vico ' + nachweisStufe(nachweis);
    ico.innerHTML = svg(nachweis.bestanden ? 'checkCircle' : (nachweis.unbestimmt ? 'info' : 'alert'));
    $('#res-title').textContent = nachweisTitel(nachweis, r.mode);
    $('#res-lead').textContent = nachweisLead(nachweis, r.mode);
  } else if(r.overall === 'ok'){
    $('#res-title').textContent = fixedNow ? 'Fertig, Ihr PC ist in Ordnung' : 'Alles in Ordnung';
    $('#res-lead').textContent = fixedNow
      ? 'Wir haben behoben, was zu beheben war. Es ist nichts weiter zu tun.'
      : 'Wir haben nachgesehen und nichts gefunden, das Sie stören müsste.';
  } else if(r.problems === 1){
    $('#res-title').textContent = 'Ein Punkt braucht Ihre Aufmerksamkeit';
    $('#res-lead').textContent = fixedNow
      ? 'Was wir selbst beheben konnten, haben wir behoben. Für einen Punkt brauchen wir kurz Ihre Hilfe.'
      : 'Die Prüfung ist fertig. Ein Punkt ist aufgefallen.';
  } else {
    $('#res-title').textContent = r.problems + ' Punkte brauchen Ihre Aufmerksamkeit';
    $('#res-lead').textContent = fixedNow
      ? 'Was wir selbst beheben konnten, haben wir behoben. Um den Rest kümmern Sie sich am besten selbst.'
      : 'Die Prüfung ist fertig. Diese Punkte sind aufgefallen.';
  }

  // Seit v8 kommen die Befunde einzeln (r.befunde), jeder mit Messwert, Quelle und Rat.
  // Die Bereichszeilen (r.checks) bleiben für die Startseite und die Gruppen.
  // Reihenfolge: Fragen zuerst (sie brauchen den Nutzer), dann bad vor warn.
  const rank = { bad:0, warn:1 };
  const befunde = r.befunde || [];
  const fragen = befunde.filter(b => b.frage);
  const issues = befunde.filter(b => !b.frage && (b.state === 'bad' || b.state === 'warn'))
                        .sort((a,b) => rank[a.state] - rank[b.state]);
  // Beantwortete Fragen bleiben als eigene Karte sichtbar („so gewollt“): Wer gerade
  // geantwortet hat, soll sehen, dass die Antwort angekommen ist und was sie bewirkt.
  const absicht = befunde.filter(b => !b.frage && b.state === 'absicht' && !b.abgehakt);
  const abgehakt = befunde.filter(b => b.abgehakt);
  const fileIssue = r.checks.find(c => c.key === 'files' && (c.state === 'bad' || c.state === 'warn'));
  const good    = r.checks.filter(c => c.state === 'ok' || c.state === 'absicht');
  const unknown = r.checks.filter(c => c.state === 'unknown' && c.key !== 'files');

  const box = $('#res-list');
  box.innerHTML = '';
  // Die Nachweiskarte steht über allem: sie ist die Antwort auf den Klick, und die
  // Befundkarte, an der die Maßnahme hing, ist nach einem Erfolg verschwunden.
  if(nachweis) box.appendChild(nachweisCard(nachweis, r.mode));
  if(buendel) buendelKarten(r.buendel).forEach(k => box.appendChild(k));
  // Ganz oben, wenn Messwerte fehlen, weil eine Quelle erst mit Administratorrechten
  // lesbar ist. Das ist der einzige Ort, an dem der UAC-Dialog angeboten wird, bevor
  // etwas verändert wird: einmal klicken, einmal bestätigen, etwa 10 Sekunden.
  const fehlend = Number(r.adminFehlend) || 0;
  S.adminFehlend = fehlend;
  S.erhoeht = r.erhoeht === true;
  // Nicht bei erhöhtem Host und nicht nach einer erhöhten Messung: dort brächte der Klick
  // nichts als dieselbe Karte erneut (B20); der Host zählt dann ohnehin 0.
  if(fehlend > 0 && rechteHinweisNoetig(r.erhoeht)) box.appendChild(rechteCard(fehlend, r.checks || []));
  fragen.forEach(b => box.appendChild(frageCard(b)));
  // Ab zwei Punkten mit eigener, umkehrbarer Maßnahme lohnt der gemeinsame Weg; welche es
  // genau sind, sucht der Host erst auf den Klick heraus.
  const buendelbar = issues.filter(b => massnahmenKnoepfe(b).some(k => k.art === 'ausfuehren' && k.stufe < STUFE_UNUMKEHRBAR)).length;
  if(buendelbar >= 2) box.appendChild(buendelCard(buendelbar));
  if(fileIssue) box.appendChild(resultCard(fileIssue));
  issues.forEach(b => box.appendChild(resultCard(b)));
  absicht.forEach(b => box.appendChild(resultCard(b)));
  if(abgehakt.length) box.appendChild(abgehaktCard(abgehakt));
  // Unauffällige Befunde mit eigener Maßnahme (ein Startprogramm, eine Aufgabe, ein Dienst je
  // Karte, wenn die Sammelkarte „beachten“ sagt): ohne diese Gruppe gäbe es die Knöpfe nie,
  // weil ok-Befunde sonst nur in der Bereichsgruppe stehen. Zugeklappt, weil es viele sind.
  // Die Einzelbefunde der Leistungsregel gehören auch ohne Knopf dazu (Dienst einer Schutz-
  // software, ein Name, den der Helfer nicht annimmt): sie tragen dann nur den Rat, und die
  // Sammelkarte zählt sie mit („N von M, davon K mit dem Schalter und J nur mit Rat“).
  const einzeln = befunde.filter(b => !b.frage && b.state === 'ok' &&
    (massnahmenKnoepfe(b).length || (b.key || '').indexOf('leistung.autostart.eintrag.') === 0));
  if(einzeln.length) box.appendChild(einzelCard(einzeln));

  // Nicht Prüfbares wird getrennt ausgewiesen. Es unter "unauffällig" zu verbuchen
  // wäre eine Behauptung, die wir nicht belegen können.
  if(good.length)    box.appendChild(groupCard('ok', good,
    good.length === 1 ? 'Ein weiterer Bereich ist unauffällig'
                      : good.length + ' weitere Bereiche sind unauffällig'));
  if(unknown.length) box.appendChild(groupCard('unknown', unknown,
    unknown.length === 1 ? 'Ein Bereich ließ sich nicht prüfen'
                         : unknown.length + ' Bereiche ließen sich nicht prüfen'));

  // "Was Sie jetzt tun sollten" - genau EINE Empfehlung, mit hoechstens einer Hauptaktion.
  const next = $('#res-next');
  next.hidden = false;
  next.innerHTML = '';
  if(fragen.length){
    next.appendChild(el('span','next-b',
      '<div class="next-t">Was Sie jetzt tun sollten</div>' +
      '<div class="next-s">' + (fragen.length === 1 ? 'Eine Frage oben braucht Ihre Antwort. '
                                                    : fragen.length + ' Fragen oben brauchen Ihre Antwort. ') +
      'Das Programm ändert nichts, was Sie selbst so eingerichtet haben könnten.</div>'));
  } else if(r.fixable && r.mode !== 'fix'){
    next.appendChild(el('span','next-b',
      '<div class="next-t">Was Sie jetzt tun sollten</div>' +
      '<div class="next-s">Beschädigte Windows-Dateien lassen sich reparieren. Vorher legen wir einen ' +
      'Sicherungspunkt an. Die Reparatur dauert 10 bis 20 Minuten.</div>'));
    const b = el('button','btn btn-primary btn-md','Windows-Dateien reparieren');
    b.onclick = () => startFlow('fix');
    next.appendChild(b);
  } else if(!r.filesGeprueft && !(nachweis && nachweis.neustart === true) &&
            (r.mode === 'check' || r.mode === 'answer' || r.mode === 'ergaenzt' || r.mode === 'massnahme' || r.mode === 'rueckweg' || (r.mode === 'buendel' && !r.restart))){
    // Die Tiefenprüfung ist ein eigener, bewusster Schritt: sie dauert Minuten. Sie hängt
    // seit 8.1 nicht mehr an den Rechten des Hosts: der Helfer holt sie sich beim Start.
    // Auch nach einer Maßnahme oder ihrem Rückweg (v8.2): das Ergebnis darunter ist dasselbe
    // wie eine Minute vorher, und der Weg zur Tiefenprüfung darf nicht mit ihr verschwinden.
    // Verlangt der Nachweis einen Neustart, ist der die eine Empfehlung (Zweig darunter).
    next.appendChild(el('span','next-b',
      '<div class="next-t">' + (r.problems ? 'Was Sie jetzt tun sollten' : 'Wenn Sie es genau wissen wollen') + '</div>' +
      '<div class="next-s">' + (r.problems ? 'Die Hinweise oben sagen bei jedem Punkt, was zu tun ist. '
                                           : 'Nichts Auffälliges gefunden. ') +
      'Die Windows-Dateien selbst wurden noch nicht durchgesehen; das dauert 5 bis 10 Minuten und ' +
      'verändert nichts.</div>'));
    const b = el('button', r.problems ? 'btn btn-ghost' : 'btn btn-primary btn-md', 'Windows-Dateien tief prüfen');
    b.onclick = () => startFlow('deep');
    next.appendChild(b);
  } else if(r.restart || (nachweis && nachweis.neustart === true)){
    // Auch der Nachweis einer Maßnahme kann den Neustart verlangen (UAC, Gerät): dann ist er
    // die eine Empfehlung, nicht die Tiefenprüfung.
    next.appendChild(el('span','next-b',
      '<div class="next-t">Was Sie jetzt tun sollten</div>' +
      '<div class="next-s">Starten Sie den PC einmal neu. Erst dann sind die Änderungen ' +
      'vollständig abgeschlossen.</div>'));
    const b = el('button','btn btn-primary btn-md','Jetzt neu starten');
    b.onclick = () => confirmModal('PC neu starten?',
      'Bitte speichern Sie vorher Ihre Arbeit. Der Neustart beginnt in 60 Sekunden, ' +
      'Sie können ihn im Banner unten noch abbrechen.',
      'Neu starten', () => send({type:'restartNow'}));
    next.appendChild(b);
    const l = el('button','btn btn-ghost','Später');
    l.onclick = () => { next.hidden = true; };
    next.appendChild(l);
  } else if(r.overall === 'ok'){
    next.appendChild(el('span','next-b',
      '<div class="next-t">Sie müssen nichts weiter tun</div>' +
      '<div class="next-s">Eine Prüfung alle paar Monate genügt. Unter „Automatische Wartung“ ' +
      'können Sie das auch von allein laufen lassen.</div>'));
  } else {
    next.appendChild(el('span','next-b',
      '<div class="next-t">Was Sie jetzt tun sollten</div>' +
      '<div class="next-s">Die Hinweise oben sagen bei jedem Punkt, was zu tun ist. ' +
      'Das meiste davon eilt nicht.</div>'));
  }

  $('#res-foot').innerHTML = svg('clock') +
    '<span>Geprüft am ' + esc(r.when || '') + '</span>';
  $('#console-body-2').innerHTML = $('#console-body').innerHTML;

  show('result');
  // Nach dem Sprung nach oben, den show() für den nächsten Bildaufbau vormerkt.
  if(bleibt != null) requestAnimationFrame(() => { $('#s-result').scrollTop = bleibt; });
}

/* v8.4: was der Nutzer abgehakt hat, zugeklappt in einer Karte. Es zählt nicht mehr als
   Auffälligkeit, verschwindet aber nicht: sonst wüsste in drei Monaten niemand mehr, dass
   hier etwas stand, und es gäbe keinen Weg zurück. */
function abgehaktCard(list){
  const n = list.length;
  const card = el('div','rcard ok abgehakt');
  card.innerHTML =
    '<span class="rico">' + svg('check') + '</span>' +
    '<span class="rbody"><span class="rt">' + (n === 1 ? 'Einen Punkt haben Sie abgehakt' : n + ' Punkte haben Sie abgehakt') + '</span>' +
    '<div class="rs">' + esc(list.map(b => b.title).join(' · ')) + '</div>' +
    '<div class="rs">Kommt ein neuer Vorfall dazu oder wird es mehr, meldet das Programm sich wieder.</div></span>';
  const d = el('details','disc');
  d.style.marginTop = '10px';
  d.innerHTML = '<summary>' + svg('chevron') + ' <b>Im Einzelnen ansehen</b></summary>';
  const platz = el('div','rlist');
  list.forEach(b => platz.appendChild(resultCard(b)));
  d.appendChild(platz);
  card.querySelector('.rbody').appendChild(d);
  return card;
}

/* „Nicht mehr melden“ an einem Problem, „Wieder melden“ an einem abgehakten Punkt, „Noch
   einmal fragen“ an einer beantworteten Frage. Welche Punkte sich abhaken lassen, sagt der
   Kern (b.abhaken); ohne Kennung gibt es keinen Knopf (volles Laufwerk, Schutz aus). */
function abhakenKnopf(c){
  if(!c.abhaken || c.frage) return null;
  const zurueck = c.state === 'absicht';
  if(!zurueck && c.state !== 'warn' && c.state !== 'bad') return null;
  const text = !zurueck ? 'Nicht mehr melden' : (c.abgehakt ? 'Wieder melden' : 'Noch einmal fragen');
  const b = el('button','btn btn-ghost abhaken-btn', text);
  b.type = 'button';
  b.setAttribute('aria-label', text + ' (' + c.title + ')');
  b.disabled = S.busy;
  b.onclick = () => {
    $$('#res-list .abhaken-btn').forEach(k => { k.disabled = true; });
    send({type:'antwort', id:c.abhaken, wert: zurueck ? 'melden' : 'absicht'});
  };
  return b;
}

function groupCard(state, list, title){
  const card = el('div','rcard ' + state);
  card.innerHTML =
    '<span class="rico">' + svg(state === 'ok' ? 'check' : 'info') + '</span>' +
    '<span class="rbody"><span class="rt">' + esc(title) + '</span>' +
    '<div class="rs">' + esc(list.map(c => c.title).join(' · ')) + '</div></span>';
  const d = el('details','disc');
  d.style.marginTop = '0';
  d.innerHTML = '<summary>' + svg('chevron') + ' <b>Im Einzelnen ansehen</b></summary>' +
    '<div class="disc-body">' + list.map(c =>
      '<p><b>' + esc(c.title) + ':</b> ' + esc(c.summary) +
      (c.detail ? '<br><span style="color:var(--text-3);white-space:pre-line">' + esc(c.detail) + '</span>' : '') +
      '</p>').join('') + '</div>';
  card.querySelector('.rbody').appendChild(d);
  return card;
}

/* „N Werte brauchen einmal Administratorrechte“: die Karte über dem Ergebnis, wenn der
   Sammler ohne Rechte lief und Quellen nicht lesen konnte. Kein Alarm, keine Farbe: es ist
   ein Angebot. Die Schaltfläche startet den Helfer (UAC-Dialog), der dann vollständig
   erhöht misst; das Ergebnis kommt als flowResult mit mode 'ergaenzt'.

   Der Text verspricht keine Markierung mehr: „nicht prüfbar“ steht nur auf der Plakette
   eines Bereichs, der GAR keine Daten hat. Fehlt nur eine von mehreren Quellen (der
   Verschleißzähler eines Datenträgers, der Größe und Belegung liefert), heißt der Bereich
   weiter „in Ordnung“. Welche Quelle fehlt, steht deshalb hier in der Karte selbst, je
   Bereich unter „Fachlich“ (B31). */
function rechteCard(n, checks){
  const card = el('div','rcard rechte');
  card.innerHTML =
    '<span class="rico">' + svg('shield') + '</span>' +
    '<span class="rbody">' +
      '<span class="rt">' + esc(adminFehlendTitel(n)) + '</span>' +
      '<div class="rs">Ohne sie ' + (n === 1
        ? 'bleibt dieser Wert ungeprüft; welche Quelle fehlt, steht beim betroffenen Bereich unter „Fachlich“. '
        : 'bleiben diese Werte ungeprüft; welche Quelle fehlt, steht bei jedem Bereich unter „Fachlich“. ') +
      UAC_SATZ + ' Das Ergänzen dauert danach etwa 10 Sekunden.</div>' +
    '</span>';
  const row = el('div','rbtns');
  const b = el('button','btn btn-primary btn-md','Mit Administratorrechten ergänzen');
  b.onclick = () => startFlow('ergaenzen');
  row.appendChild(b);
  card.querySelector('.rbody').appendChild(row);
  // Je Bereich die Quellen, die ohne Rechte nichts geliefert haben (Feld fehlend der
  // Bereichszeile). Steht nichts drin, entfällt das Aufklappbare, der Satz oben bleibt.
  const fach = (checks || [])
    .filter(c => Array.isArray(c.fehlend) && c.fehlend.length)
    .map(c => c.title + ': ' + c.fehlend.join(', '));
  if(fach.length){
    const d = el('details','disc');
    d.style.marginTop = '0';
    d.innerHTML = '<summary>' + svg('chevron') + ' <b>Fachlich</b></summary>' +
                  '<div class="disc-body"><p class="fach" style="white-space:pre-line">' + esc(fach.join('\n')) + '</p></div>';
    card.querySelector('.rbody').appendChild(d);
  }
  return card;
}

/* =====================================================================
   Maßnahmen (v8.2, Vertrag M3 §9)

   Der Kern hängt an Befunde Kennungen (c.massnahmen); was sie bedeuten, sagt der
   Katalog aus der catalog-Nachricht (S.massnahmen: Titel, Art, Stufe, Marken). Die
   Oberfläche kennt keine Kennung selbst: eine Kennung ohne Katalogeintrag bekommt
   keinen Knopf, statt einen Plan zu versprechen, den der Host ablehnt.
   ===================================================================== */

/* Stufe 3 des Kerns (Massnahme.StufeUnumkehrbar): nicht umkehrbar. Die Vorschau zeigt dann,
   was verloren geht, und „Jetzt ausführen“ bleibt gesperrt, bis das Kontrollkästchen gesetzt
   ist; der Host lehnt Stufe 3 ohne bestaetigt = true ab (Vertrag M4 §4, §7). */
const STUFE_UNUMKEHRBAR = 3;

/* Die Knöpfe, die ein Befund bekommt: „Beheben: <Titel>“ je ausführbarer Maßnahme (in der
   Reihenfolge des Befunds; eine Karte kann mehrere tragen, etwa Winsock und IP-Stack oder bis zu
   drei bei einem Update-Fehlschlag), „Ansehen“ je Ansicht, nichts bei Rat und nichts, wenn der
   Nutzer den Zustand als gewollt bestätigt hat. Stufe-3-Knöpfe tragen das Symbol alert vor dem
   Titel (Vertrag M4 §10.4). Der Speicherplatz behält seine bewährte Beschriftung, weil derselbe
   Weg auf der Startseite so heißt. */
function massnahmenKnoepfe(c){
  const out = [];
  if(!Array.isArray(c.massnahmen) || c.state === 'absicht') return out;
  c.massnahmen.forEach(k => {
    const m = S.massnahmen[k];
    if(!m) return;
    if(m.art === 'ausfuehren') out.push({ kennung:k, art:'ausfuehren', stufe:Number(m.stufe) || 0, label:'Beheben: ' + (m.titel || k) });
    else if(m.art === 'ansicht') out.push({ kennung:k, art:'ansicht', stufe:Number(m.stufe) || 0, label: k === 'speicher.aufraeumen' ? 'Wo steckt der Platz?' : 'Ansehen' });
  });
  return out;
}

/* Klick auf „Beheben“: der Knopf wartet, bis der Host die Vorschau (massnahmeVorschau)
   oder eine Ablehnung (flowError, flowBusy) schickt; ein zweiter Klick wäre eine zweite
   Anfrage. Die anderen Knöpfe des Ergebnisses sind derweil gesperrt, damit nicht zwei
   Vorschauen übereinander liegen. */
function massnahmeVorschauAnfragen(btn, kennung, schluessel){
  S.busy = true;
  knopfWartet(btn, 'Wird vorbereitet …');
  massnahmeKnoepfeSperren();
  send({type:'massnahmeVorschau', kennung:kennung, schluessel:schluessel});
}

/* „Jetzt ausführen“ im Vorschau-Dialog. Umgeschaltet wird erst mit flowStart vom Host;
   bis dahin steht der Knopf der Karte auf „Wird gestartet …“ (Grundsatz: die Oberfläche
   schaltet auf die Antwort um, nicht auf den Klick). bestaetigt = true reist nur bei Stufe 3
   mit, und nur, weil das Kontrollkästchen der Vorschau gesetzt war (vorschauModal prüft es
   vor dem Aufruf); bei Stufe 1 und 2 bleibt das Feld weg (Vertrag M4 §7). */
function massnahmeStarten(kennung, schluessel, bestaetigt){
  S.busy = true;
  S.rueckkehr = rueckkehrZu(schluessel);
  knopfWartet(massnahmeKnopf(kennung, schluessel), 'Wird gestartet …');
  massnahmeKnoepfeSperren();
  if(bestaetigt === true) send({type:'massnahmeAusfuehren', kennung:kennung, schluessel:schluessel, bestaetigt: true});
  else send({type:'massnahmeAusfuehren', kennung:kennung, schluessel:schluessel});
}

/* Eine Maßnahme aus der Hilfe oder aus „Schutz verstärken“ endet dort, wo sie begann; der
   Schlüssel verrät es („hilfe:3“, „schutz:pua“, siehe host/HilfeFlow.cs). */
function rueckkehrZu(schluessel){
  const s = String(schluessel || '');
  return s.indexOf('hilfe:') === 0 ? 'hilfe' : s.indexOf('schutz:') === 0 ? 'schutz' : null;
}
/* Bringt dorthin zurück; false, wenn der Lauf nicht aus einer dieser Ansichten kam. */
function rueckkehren(){
  if(S.rueckkehr === 'hilfe' && S.hilfe){ hilfeZeigen(); return true; }
  if(S.rueckkehr === 'schutz'){ openSub('schutz'); return true; }
  return false;
}

/* Der Knopf einer Kennung an einer Karte. Über die Datenfelder verglichen statt über einen
   Selektor: ein Befundschlüssel darf Backslash und Kaufmanns-Und tragen (Geräte-Instanz). */
const MASSNAHME_KNOEPFE = '#res-list button[data-massnahme], #sub-body button[data-massnahme]';
function massnahmeKnopf(kennung, schluessel){
  return $$(MASSNAHME_KNOEPFE).find(b =>
    b.dataset.massnahme === kennung && (schluessel == null || b.dataset.schluessel === schluessel)) || null;
}

/* Alle Maßnahmen- und Rückgängig-Knöpfe des Ergebnisses sperren (ohne Zwischentext); frei
   werden sie mit der Antwort des Hosts (resKnoepfeFrei) oder mit dem nächsten Ergebnis. */
function massnahmeKnoepfeSperren(){
  $$(MASSNAHME_KNOEPFE + ', #res-list button[data-rueckweg], #res-list .abhaken-btn').forEach(b => { b.disabled = true; });
}

/* Gegenstück zu subKnoepfeFrei für den Ergebnis-Bildschirm: wartende Knöpfe bekommen ihren
   Text zurück, gesperrte werden frei. Gerufen bei jeder Antwort, die keinen Lauf beginnt. */
function resKnoepfeFrei(){
  S.busy = false;
  $$('#res-list [data-wartet-inhalt]').forEach(knopfFrei);
  $$('#sub-body button[data-massnahme][data-wartet-inhalt]').forEach(knopfFrei);
  $$(MASSNAHME_KNOEPFE + ', #res-list button[data-rueckweg], #res-list .abhaken-btn').forEach(b => { b.disabled = false; });
}

/* „Rückgängig“ von der Nachweiskarte oder aus dem Verlauf: eine Nachfrage, dann der Plan
   rueckweg mit dem Dateinamen der Sicherung. Der Knopf wartet bis flowStart, flowError
   oder flowBusy; der Verlauf gibt seine Knöpfe über subKnoepfeFrei frei. */
function rueckwegFragen(btn, sicherung, titel){
  confirmModal('Rückgängig machen?',
    'Die gemerkten Werte von „' + (titel || 'dieser Maßnahme') + '“ werden aus der Sicherung ' +
    'zurückgeschrieben; danach misst das Programm nach. Was Sie seitdem an derselben Stelle ' +
    'selbst geändert haben, geht dabei verloren.\n\n' + UAC_SATZ,
    'Rückgängig machen', () => {
      S.busy = true;
      S.rueckkehr = S.screen === 'sub' && (S.sub === 'hilfe' || S.sub === 'schutz') ? S.sub : null;
      knopfWartet(btn, 'Wird zurückgenommen …');
      massnahmeKnoepfeSperren();
      send({type:'massnahmeRueckweg', sicherung:sicherung});
    });
}

/* Kopfzeile des Ergebnisses nach einer Maßnahme. Der Titel sagt, was geschehen ist, die
   Zeile darunter, was die Nachmessung dazu sagt; ein „Rückgängig gemacht“ über einem
   nicht bestandenen Nachweis wäre eine Behauptung ohne Beleg. Ein Nein heißt nur „nicht
   bestätigt“: nach einem Helferfehler (Exit 1) hat der Kern gar nicht gemessen, und ein
   Nein des Kerns kann ein neuer, aber nicht guter Zustand sein („hat eine Adresse, aber
   weiterhin keinen Router“). Deshalb behauptet der Satz nichts über „alt“ oder „neu“.
   Schickt der Host das Feld fehler (Helfer mit Exit 1), sagt der Titel das; ohne das Feld
   bleibt der Vertragstitel (M3 §9.4), der Satz ist in beiden Fällen ehrlich. */
function nachweisFehler(n){ return !!n && n.fehler === true; }
function nachweisTitel(n, mode){
  if(nachweisFehler(n)) return mode === 'rueckweg' ? 'Rückgängig mit Fehler beendet' : 'Maßnahme mit Fehler beendet';
  if(mode === 'rueckweg'){
    return n.bestanden ? 'Rückgängig gemacht'
         : (n.unbestimmt ? 'Rückgängig gemacht, Wirkung nicht messbar' : 'Rückgängig nicht gelungen');
  }
  return n.bestanden ? 'Maßnahme ausgeführt'
       : (n.unbestimmt ? 'Maßnahme ausgeführt, Wirkung nicht messbar' : 'Maßnahme ausgeführt, Wirkung nicht belegt');
}
function nachweisLead(n, mode){
  if(n.bestanden){
    return (mode === 'rueckweg'
      ? 'Die Nachmessung bestätigt den früheren Zustand. '
      : 'Die Nachmessung bestätigt die Änderung. ') +
      'Darunter steht das Ergebnis der Prüfung, wie es jetzt aussieht.';
  }
  if(n.unbestimmt) return 'Die Nachmessung konnte die Wirkung nicht ablesen; was sie gelesen hat, steht in der Karte oben.';
  if(nachweisFehler(n)) return 'Der Helfer meldete ein Problem, deshalb gab es keine Nachmessung; was er gemeldet hat, steht in der Karte oben.';
  return (mode === 'rueckweg'
    ? 'Die Nachmessung bestätigt die Rücknahme nicht; '
    : 'Die Nachmessung bestätigt die Änderung nicht; ') + 'der Grund steht in der Karte oben.';
}
/* Farbe und Symbol des Nachweises, für Kopfzeile und Nachweiskarte gleich: bestanden ok,
   nicht messbar unknown, nicht bestanden warn, Helferfehler bad. */
function nachweisStufe(n){
  return n.bestanden ? 'ok' : (n.unbestimmt ? 'unknown' : (nachweisFehler(n) ? 'bad' : 'warn'));
}

/* Die Nachweiskarte: Symbol nach Ausgang, der Satz des Kerns, der Neustart-Hinweis und, wenn
   der Helfer eine Sicherung geschrieben hat und den Rückweg nicht ausschließt, „Rückgängig“.
   Sie hängt an keiner Befundkarte: die Karte, an der die Maßnahme hing, ist nach einem
   Erfolg weg. Bestanden bleibt flächig neutral wie „in Ordnung“. */
function nachweisCard(n, mode){
  const st = nachweisStufe(n);
  const card = el('div','rcard nachweis ' + st);
  const praefix = n.bestanden ? 'Nachweis: ' : (n.unbestimmt ? 'Nachweis nicht messbar: ' : 'Nachweis nicht bestanden: ');
  const rueckwegMoeglich = !!n.sicherung && n.rueckwegMoeglich !== false;
  card.innerHTML =
    '<span class="rico">' + svg(n.bestanden ? 'check' : (n.unbestimmt ? 'info' : 'alert')) + '</span>' +
    '<span class="rbody">' +
      '<span class="rt">' + esc(n.titel || (mode === 'rueckweg' ? 'Rückgängig' : 'Maßnahme')) + '</span>' +
      '<div class="rs">' + esc(praefix + (n.satz || '')) + '</div>' +
      (n.neustart === true ? '<div class="radv">Wirkt vollständig erst nach einem Neustart.</div>' : '') +
      (n.sicherung && !rueckwegMoeglich
        ? '<div class="rs">Ein Rückweg ist für diese Maßnahme nicht vorgesehen; die Sicherung bleibt als Beleg liegen.</div>'
        : '') +
    '</span>';
  if(rueckwegMoeglich){
    const row = el('div','rbtns');
    const zurueck = el('button','btn btn-ghost','Rückgängig');
    zurueck.type = 'button';
    zurueck.dataset.rueckweg = n.sicherung;
    // Der Name für Vorlesehilfen nennt die Maßnahme, wie bei jedem wiederholten Knopf.
    if(n.titel) zurueck.setAttribute('aria-label', 'Rückgängig: ' + n.titel);
    zurueck.disabled = S.busy;
    zurueck.onclick = () => rueckwegFragen(zurueck, n.sicherung, n.titel);
    row.appendChild(zurueck);
    card.querySelector('.rbody').appendChild(row);
  }
  const fach = [];
  if(n.kennung) fach.push('Kennung: ' + n.kennung);
  if(n.hinKennung) fach.push('Hin-Maßnahme: ' + n.hinKennung);
  if(n.sicherung) fach.push('Sicherung: sicherungen\\massnahmen\\' + n.sicherung);
  if(fach.length){
    const d = el('details','disc');
    d.style.marginTop = '0';
    d.innerHTML = '<summary>' + svg('chevron') + ' <b>Fachlich</b></summary>' +
                  '<div class="disc-body"><p class="fach" style="white-space:pre-line">' + esc(fach.join('\n')) + '</p></div>';
    card.querySelector('.rbody').appendChild(d);
  }
  return card;
}

/* Unauffällige Befunde mit eigener Maßnahme, zugeklappt in einer Karte. Der Titel nennt zwei
   Zahlen, sobald nicht jeder Eintrag einen Knopf hat: die Sammelkarte der Leistungsregel
   verspricht „K mit dem Schalter und J nur mit Rat“, und das Sichtbare muss dazu passen. */
function einzelCard(list){
  const mit = list.filter(b => massnahmenKnoepfe(b).length).length;
  const n = list.length;
  let titel, satz;
  if(mit === n){
    titel = n === 1 ? 'Ein weiterer Eintrag lässt sich einzeln beheben'
                    : n + ' weitere Einträge lassen sich einzeln beheben';
    satz = 'Für sich genommen unauffällig; jeder Eintrag trägt seinen eigenen Knopf. ';
  } else {
    titel = n === 1 ? 'Ein weiterer Eintrag im Einzelnen, nur mit Rat'
                    : n + ' weitere Einträge im Einzelnen, davon ' + (mit === 0 ? 'keiner' : mit === 1 ? 'einer' : mit) + ' mit Schalter';
    satz = 'Für sich genommen unauffällig; ' + (mit === 0 ? 'kein Eintrag' : mit === 1 ? 'ein Eintrag' : mit + ' Einträge') +
           ' mit Knopf, ' + (n - mit === 1 ? 'einer' : (n - mit)) + ' nur mit Rat. ';
  }
  const card = el('div','rcard ok');
  card.innerHTML =
    '<span class="rico">' + svg('check') + '</span>' +
    '<span class="rbody"><span class="rt">' + titel + '</span>' +
    '<div class="rs">' + satz + (mit === 0 ? 'Das Programm ändert an diesen Einträgen nichts.' : 'Ohne Klick bleibt alles, wie es ist.') + '</div></span>';
  const d = el('details','disc');
  d.style.marginTop = '10px';
  d.innerHTML = '<summary>' + svg('chevron') + ' <b>Im Einzelnen ansehen</b></summary>';
  const platz = el('div','rlist');
  list.forEach(b => platz.appendChild(resultCard(b)));
  d.appendChild(platz);
  card.querySelector('.rbody').appendChild(d);
  return card;
}

/* Eine Karte je Befund (oder je Bereichszeile für die Windows-Dateien). Der Laie liest
   Titel, Satz und Rat; der Fachmann klappt „Fachlich“ auf: Messwert, Schwelle, Quelle
   und die Einzelzeilen. */
function resultCard(c){
  const card = el('div','rcard ' + c.state);
  card.innerHTML =
    '<span class="rico">' + svg((c.state === 'ok' || c.state === 'absicht') ? 'check' : (c.state === 'unknown' ? 'info' : 'alert')) + '</span>' +
    '<span class="rbody">' +
      '<span class="rt">' + esc(c.title) + (c.bereichTitel ? ' <span class="rarea">' + esc(c.bereichTitel) + '</span>' : '') +
        (c.state === 'absicht' ? ' <span class="pill absicht">' + (c.abgehakt ? ABGEHAKT_WORD : STATE_WORD.absicht) + '</span>' : '') + '</span>' +
      '<div class="rs">' + esc(c.summary) + '</div>' +
      (c.advice ? '<div class="radv">' + esc(c.advice) + '</div>' : '') +
    '</span>';
  // v8.2: die Knöpfe der Maßnahmen, die der Kern an diesen Befund gehängt hat. Gesperrt,
  // solange ein anderer Klick auf den Host wartet (S.busy).
  const knoepfe = massnahmenKnoepfe(c);
  if(knoepfe.length){
    const row = el('div','rbtns');
    knoepfe.forEach(k => {
      // Stufe 3 (nicht umkehrbar) trägt das Symbol alert vor dem Titel: der Knopf sagt
      // schon vor dem Klick, dass die Vorschau ein Kontrollkästchen verlangt.
      const stufe3 = k.art === 'ausfuehren' && k.stufe === STUFE_UNUMKEHRBAR;
      const b = el('button', k.art === 'ausfuehren' ? 'btn btn-primary btn-md' + (stufe3 ? ' btn-stufe3' : '') : 'btn btn-ghost',
                   (stufe3 ? svg('alert') : '') + esc(k.label));
      b.type = 'button';
      b.dataset.massnahme = k.kennung;
      b.dataset.schluessel = c.key || '';
      // Ein Dutzend Karten „Startprogramm „…““ tragen denselben Knopftext; der Name für
      // Vorlesehilfen hängt den Befund an, damit die Knopfliste unterscheidbar bleibt.
      if(c.title) b.setAttribute('aria-label', k.label + ' (' + c.title + ')');
      b.disabled = S.busy;
      if(k.art === 'ausfuehren') b.onclick = () => massnahmeVorschauAnfragen(b, k.kennung, c.key || '');
      else if(k.kennung === 'speicher.aufraeumen') b.onclick = () => go('storage');
      else b.onclick = () => send({type:'massnahmeAnsicht', kennung:k.kennung});
      row.appendChild(b);
    });
    card.querySelector('.rbody').appendChild(row);
  }
  // Beim Speicherplatz bleibt der Rat sonst abstrakt. Von hier aus geht es dorthin,
  // wo steht, WAS den Platz belegt. Trägt der Befund die Ansicht schon als Maßnahme,
  // steht der Knopf oben und nicht ein zweites Mal.
  const speicher = c.key === 'speicherplatz' || (c.key || '').indexOf('speicher.') === 0 || c.bereich === 'speicherplatz';
  if(speicher && (c.state === 'warn' || c.state === 'bad') && !knoepfe.some(k => k.kennung === 'speicher.aufraeumen')){
    const wo = el('button','btn btn-ghost','Wo steckt der Platz?');
    wo.style.marginTop = '10px';
    wo.onclick = () => go('storage');
    card.querySelector('.rbody').appendChild(wo);
  }
  // v8.5: die ausgereizte Reparatur der Windows-Dateien führt zur Wiederherstellungsseite.
  if(c.ansicht){
    const row = el('div','rbtns');
    const w = el('button','btn btn-ghost','Wiederherstellung öffnen');
    w.type = 'button';
    w.onclick = () => send({type:'ansichtOeffnen', ziel:c.ansicht});
    row.appendChild(w);
    card.querySelector('.rbody').appendChild(row);
  }
  // Der Haken steht hinter den Maßnahmen: erst beheben, dann wegklicken.
  const haken = abhakenKnopf(c);
  if(haken){
    let row = card.querySelector('.rbtns');
    if(!row){ row = el('div','rbtns'); card.querySelector('.rbody').appendChild(row); }
    row.appendChild(haken);
  }
  const fach = fachText(c);
  if(fach){
    const d = el('details','disc');
    d.style.marginTop = '10px';
    d.innerHTML = '<summary>' + svg('chevron') + ' <b>Fachlich</b></summary>' +
                  '<div class="disc-body"><p class="fach" style="white-space:pre-line">' + esc(fach) + '</p></div>';
    card.querySelector('.rbody').appendChild(d);
  }
  return card;
}

/* Messwert, Schwelle, Quelle und Einzelzeilen als Text. Für Bereichszeilen (nur detail)
   und für Befunde (messwert/quelle/detail-Liste) gleichermaßen. */
function fachText(c){
  const t = [];
  if(c.messwert && (c.messwert.wert != null)){
    t.push('Messwert: ' + c.messwert.wert + (c.messwert.einheit ? ' ' + c.messwert.einheit : '') +
           (c.messwert.schwelle ? '  (Schwelle ' + c.messwert.schwelle + ')' : ''));
  }
  if(c.quelle) t.push('Quelle: ' + c.quelle);
  if(Array.isArray(c.detail)) c.detail.forEach(z => t.push(z));
  else if(c.detail) t.push(c.detail);
  if(c.key && c.key.indexOf('.') > 0) t.push('Kennung: ' + c.key);
  return t.join('\n');
}

/* Eine Frage des Systems (Grundsatz 1: Absicht ist kein Fehler). Zwei Antworten, beide
   werden gemerkt; die Regeln laufen danach erneut, ohne neu zu messen. */
function frageCard(b){
  const card = el('div','rcard unknown frage');
  card.innerHTML =
    '<span class="rico">' + svg('help') + '</span>' +
    '<span class="rbody">' +
      '<span class="rt">' + esc(b.title) + (b.bereichTitel ? ' <span class="rarea">' + esc(b.bereichTitel) + '</span>' : '') + '</span>' +
      '<div class="rs">' + esc(b.frage.text) + '</div>' +
    '</span>';
  const row = el('div','frage-btns');
  const ja = el('button','btn btn-ghost btn-md', esc(b.frage.ja || 'Ja, so lassen'));
  ja.onclick = () => { ja.disabled = true; nein.disabled = true; send({type:'antwort', id:b.frage.id, wert:'absicht'}); };
  const nein = el('button','btn btn-primary btn-md', esc(b.frage.nein || 'Nein, beheben'));
  nein.onclick = () => { ja.disabled = true; nein.disabled = true; send({type:'antwort', id:b.frage.id, wert:'reparieren'}); };
  row.appendChild(ja); row.appendChild(nein);
  card.querySelector('.rbody').appendChild(row);
  const fach = fachText(b);
  if(fach){
    const d = el('details','disc');
    d.style.marginTop = '10px';
    d.innerHTML = '<summary>' + svg('chevron') + ' <b>Fachlich</b></summary>' +
                  '<div class="disc-body"><p class="fach" style="white-space:pre-line">' + esc(fach) + '</p></div>';
    card.querySelector('.rbody').appendChild(d);
  }
  return card;
}

/* Die Antwort-Knöpfe wieder freigeben. Sie sperren sich beim Klick und verlassen sich auf
   ein flowResult; lehnt der Host die Antwort ab (flowBusy, weil gerade die geplante Wartung
   läuft) oder scheitert das Speichern (flowError), kommt keins. Ohne diese Freigabe blieben
   beide Knöpfe tot, bis der Nutzer eine ganze neue Prüfung startet (B21). */
function frageKnoepfeFrei(){
  $$('#res-list .frage-btns button, #res-list .abhaken-btn').forEach(b => { b.disabled = false; });
}

/* Wohin nach einem Lauf, der ohne Ergebnis endete (Fehler, Abbruch)? Wurde er vom Ergebnis
   aus gestartet (Ergänzen, Tiefenprüfung, Reparatur), bleibt dieses Ergebnis gültig: dort
   stehen die Schaltflächen für den nächsten Versuch, und „erneut versuchen“ heißt dann ein
   Klick statt einer ganzen neuen Prüfung (B24). Ohne solches Ergebnis geht es zum Anfang. */
function zumErgebnisOderStart(){
  if((S.mode === 'massnahme' || S.mode === 'rueckweg' || S.mode === 'buendel') && rueckkehren()) return;
  if(S.result && (S.mode === 'ergaenzen' || S.mode === 'deep' || S.mode === 'fix' ||
                  S.mode === 'massnahme' || S.mode === 'rueckweg' || S.mode === 'buendel')) show('result');
  else go('start');
}

$('#btn-save').onclick = () => send({type:'save'});

/* =====================================================================
   Werkzeugkasten
   ===================================================================== */
function renderTools(){
  if(!S.catalog) return;
  const tabs = $('#tool-tabs');
  tabs.innerHTML = '';
  const catIcons = { 'Reparieren':'wrench', 'Netzwerk':'globe', 'Aufräumen':'trash', 'Diagnose':'search' };
  if(!S.cat) S.cat = S.catalog.categories[0];

  S.catalog.categories.forEach(c => {
    const b = el('button','tab', svg(catIcons[c] || 'list') + esc(c));
    b.type = 'button';
    b.setAttribute('role','tab');
    b.setAttribute('aria-selected', String(c === S.cat));
    b.onclick = () => { S.cat = c; renderTools(); };
    tabs.appendChild(b);
  });

  const note = S.catalog.notes && S.catalog.notes[S.cat];
  $('#tool-note').innerHTML = note
    ? '<div class="catnote">' + svg('info') + '<div>' + esc(note) + '</div></div>' : '';

  const cards = $('#tool-cards');
  cards.innerHTML = '';
  S.catalog.actions.filter(a => a.cat === S.cat).forEach(a => cards.appendChild(toolCard(a)));

  renderQueueBar();
  renderPostChoice();
  $('#tools-foot').innerHTML = svg('info') + '<span>Weitere Bereiche:</span>';
}

function toolCard(a){
  const wrap = el('div','');
  wrap.style.position = 'relative';

  const b = el('button','card' + (a.danger ? ' danger' : ''));
  b.type = 'button';
  b.innerHTML =
    '<span class="card-ico">' + svg(a.icon || 'wrench') + '</span>' +
    '<span class="card-b">' +
      '<span class="card-t">' + esc(a.title) +
        (a.danger ? '<span class="tag warn">Nachfrage</span>' : '') +
        (a.special ? '<span class="tag rec">Eingabe</span>' : '') + '</span>' +
      '<span class="card-d">' + esc(a.desc) + '</span>' +
      (a.tech ? '<span class="card-tech">' + esc(a.tech) + '</span>' : '') +
    '</span>';
  b.onclick = () => runAction(a);
  wrap.appendChild(b);

  const h = el('button','card-help', svg('help'));
  h.type = 'button';
  h.setAttribute('aria-label','Was macht „' + a.title + '“?');
  h.onclick = (e) => { e.stopPropagation(); infoModal(a.title, a.info || a.desc, 'info', a.tech); };
  wrap.appendChild(h);

  // Sonderaktionen brauchen eine Eingabe und lassen sich deshalb nicht sammeln.
  if(!a.special){
    const p = el('button','card-add', svg('plus'));
    p.type = 'button';
    p.setAttribute('aria-label','„' + a.title + '“ vormerken');
    p.onclick = (e) => { e.stopPropagation(); addToQueue(a.id); };
    wrap.appendChild(p);
  }
  return wrap;
}

/* ---------- Vormerken (Warteschlange) ---------- */
function addToQueue(id){
  if(S.queue.indexOf(id) >= 0){ toast('Schon vorgemerkt','Diese Aktion steht bereits auf der Liste.','warn'); return; }
  S.queue.push(id);
  renderQueueBar();
}
function removeFromQueue(i){ S.queue.splice(i,1); renderQueueBar(); }

/* Der Host hat die gesendete Liste angenommen (erster Schritt, Laufzustand oder Ende):
   jetzt ist sie abgearbeitet oder unterwegs und verschwindet aus der Leiste. */
function queueLoslassen(){
  if(!S.queueLaeuft) return;
  S.queueLaeuft = false;
  S.queue = [];
  renderQueueBar();
}

function renderQueueBar(){
  const bar = $('#queue-bar');
  if(!S.queue.length){ bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  bar.innerHTML = '';

  const b = el('span','next-b');
  b.innerHTML = '<span class="next-t">' +
    (S.queue.length === 1 ? 'Eine Aktion vorgemerkt' : S.queue.length + ' Aktionen vorgemerkt') +
    '</span><span class="next-s">Sie laufen nacheinander in dieser Reihenfolge.</span>';
  const chips = el('div','chips');
  S.queue.forEach((id,i) => {
    const a = S.catalog.actions.find(x => x.id === id);
    if(!a) return;
    const c = el('span','chip', '<span>' + (i+1) + '. ' + esc(a.title) + '</span>');
    const x = el('button','chip-x', svg('close'));
    x.type = 'button';
    x.setAttribute('aria-label','„' + a.title + '“ von der Liste nehmen');
    x.onclick = () => removeFromQueue(i);
    c.appendChild(x);
    chips.appendChild(c);
  });
  b.appendChild(chips);
  bar.appendChild(b);

  const clear = el('button','btn btn-ghost','Liste leeren');
  clear.onclick = () => { S.queue = []; renderQueueBar(); };
  bar.appendChild(clear);

  const go = el('button','btn btn-primary btn-md','Der Reihe nach ausführen');
  go.onclick = () => startQueue();
  bar.appendChild(go);
}

/* „Wenn alles fertig ist“: gilt für den Hauptweg, für Einzelaktionen und für die Liste.

   Sie steht bewusst AUCH auf dem Ablauf-Bildschirm. Dort trifft man die Entscheidung
   nämlich wirklich: Der Lauf hat begonnen, dauert eine Viertelstunde, und jetzt will man
   weggehen. Vorher, auf dem Startbildschirm, hätte sie nur die eine große Schaltfläche
   zugestellt.

   Die Wartezeit ist keine Schikane: Sie ist das Zeitfenster, in dem sich das Herunterfahren
   über das Banner noch abbrechen lässt. Deshalb heißt sie auch so.

   Die vier Vorgaben sind nur Abkürzungen für das Übliche. Daneben steht ein freies Feld:
   Wer 45 Minuten braucht, weil der Kaffee so lange dauert, soll 45 eintragen dürfen und
   nicht auf 30 oder 60 gedrängt werden. Grenzen sind 1 Minute bis 24 Stunden, das ist der
   Bereich, den Windows selbst annimmt. */
const POST_ZEITEN = [[60,'1 Minute'],[300,'5 Minuten'],[900,'15 Minuten'],[1800,'30 Minuten']];
const POST_MIN_MINUTEN = 1;
const POST_MAX_MINUTEN = 1440;

function renderPostChoice(){
  ['#post-choice','#run-post'].forEach(sel => zeichnePostWahl($(sel)));
}

function zeichnePostWahl(box){
  if(!box) return;
  const wahl = [['none','Nichts weiter','check'],['shutdown','PC herunterfahren','power'],
                ['restart','PC neu starten','refresh']];
  box.innerHTML = '<span class="post-label">Wenn alles fertig ist:</span>';
  const seg = el('div','tabs');
  seg.style.margin = '0';
  wahl.forEach(w => {
    const b = el('button','tab', svg(w[2]) + w[1]);
    b.type = 'button';
    b.setAttribute('aria-selected', String(S.post === w[0]));
    b.onclick = () => { S.post = w[0]; postGeaendert(); };
    seg.appendChild(b);
  });
  box.appendChild(seg);

  if(S.post === 'none') return;

  const zeile = el('span','post-label');
  zeile.textContent = 'Vorher noch Zeit zum Abbrechen:';
  box.appendChild(zeile);

  const seg2 = el('div','tabs');
  seg2.style.margin = '0';
  POST_ZEITEN.forEach(z => {
    const b = el('button','tab', z[1]);
    b.type = 'button';
    b.dataset.sek = String(z[0]);
    b.setAttribute('aria-selected', String(S.delay === z[0]));
    b.onclick = () => { S.delay = z[0]; postGeaendert(); };
    seg2.appendChild(b);
  });
  box.appendChild(seg2);

  // Freie Eingabe daneben. Sie wird beim Tippen NICHT neu aufgebaut, sonst verliert das
  // Feld nach jedem Zeichen den Fokus; aktualisiert werden nur die Vorgabe-Schaltflächen.
  const frei = el('span','post-frei');
  frei.appendChild(el('span','post-label','oder'));

  const feld = el('input','post-min');
  feld.type = 'number';
  feld.min = String(POST_MIN_MINUTEN);
  feld.max = String(POST_MAX_MINUTEN);
  feld.step = '1';
  feld.value = String(Math.round(S.delay / 60));
  feld.setAttribute('aria-label', 'Wartezeit in Minuten, ' + POST_MIN_MINUTEN + ' bis ' + POST_MAX_MINUTEN);

  const uebernimm = (minuten) => {
    S.delay = minuten * 60;
    markiereZeiten();
    if(S.screen === 'run') send({type:'setPost', post:S.post, delay:S.delay});
  };

  // Beim Tippen zählt nur, was schon gültig ist. Zwischenstände wie die leere Eingabe
  // werden übergangen, damit nichts flackert.
  feld.oninput = () => {
    const m = parseInt(feld.value, 10);
    if(m >= POST_MIN_MINUTEN && m <= POST_MAX_MINUTEN) uebernimm(m);
  };

  // Beim Verlassen wird der GETIPPTE Wert in die Grenzen gezogen, nicht der letzte
  // zufällig gültige Zwischenstand genommen. Wer 9999 tippt, hätte sonst 999 bekommen,
  // weil beim Tippen kurz "999" dastand. Über dem Maximum gibt es das Maximum.
  feld.onchange = () => {
    let m = parseInt(feld.value, 10);
    if(!isFinite(m)) m = Math.round(S.delay / 60);
    m = Math.min(POST_MAX_MINUTEN, Math.max(POST_MIN_MINUTEN, m));
    feld.value = String(m);
    uebernimm(m);
  };

  frei.appendChild(feld);
  frei.appendChild(el('span','post-label','Minuten'));
  box.appendChild(frei);
}

/* Nur die Auswahl-Markierung der Vorgaben auffrischen, ohne das Eingabefeld anzufassen. */
function markiereZeiten(){
  $$('[data-sek]').forEach(b => b.setAttribute('aria-selected', String(S.delay === Number(b.dataset.sek))));
}

/* Läuft gerade etwas, muss der Host die neue Wahl sofort erfahren: Bei einem Lauf, der
   schon gestartet ist, kommt sie sonst nirgends mehr an. */
function postGeaendert(){
  renderPostChoice();
  if(S.screen === 'run') send({type:'setPost', post:S.post, delay:S.delay});
}

function startQueue(){
  const ids = S.queue.slice();
  const gefaehrlich = ids.filter(id => (S.catalog.actions.find(a => a.id === id) || {}).danger).length;
  const namen = ids.map(id => (S.catalog.actions.find(a => a.id === id) || {}).title).join('\n');
  const los = () => {
    $('#console-body').innerHTML = '';
    S.mode = 'action';
    S.herkunft = 'tools';
    S.steps = ids.map(id => (S.catalog.actions.find(a => a.id === id) || {}).title);
    S.stepIndex = 1;
    S.stepTotal = ids.length;
    $('#run-ico').className = 'vico';
    $('#run-ico').innerHTML = svg('list');
    $('#run-title').textContent = 'Ihre Liste wird abgearbeitet';
    $('#run-lead').textContent = 'Die vorgemerkten Aktionen laufen jetzt nacheinander. ' +
      'Vor der ersten Reparatur legen wir einen Sicherungspunkt an. ' + UAC_SATZ;
    $('#run-foot').innerHTML = svg('info') + '<span>Sie können jederzeit abbrechen.</span>';
    renderSteps();
    setBar(-1);
    show('run');
    send({ type:'runQueue', ids:ids, restore:true, post:S.post, delay:S.delay });
    // Die Liste fällt erst, wenn der Host den Lauf wirklich begonnen hat (queueLoslassen
    // bei flowStep/state/done). Lehnt er ab (flowBusy), kehrt der Nutzer mit der Liste
    // in den Werkzeugkasten zurück statt vor eine leere Leiste.
    S.queueLaeuft = true;
  };
  confirmModal('Liste starten?',
    namen + (S.post !== 'none'
      ? '\n\nDanach wird der PC ' + (S.post === 'restart' ? 'neu gestartet' : 'heruntergefahren') + '.'
      : '') + '\n\n' + UAC_SATZ,
    'Los geht es', los, gefaehrlich > 0);
}

/* Seit 8.1 gibt es hier keinen Riegel „Administratorrechte fehlen“ mehr: der Host startet
   für jedes Werkzeug den erhöhten Helfer und meldet vorher als Protokollzeile, dass Windows
   gleich fragt. Lehnt der Nutzer den Dialog ab, kommt 'done' mit kind 'bad' und dem Satz
   „Ohne Administratorrechte kann dieser Schritt nicht laufen …“; die Liste bleibt liegen. */
function runAction(a, herkunft){
  // Sonderaktionen: erst die Eingabe, dann ein eigener Befehl.
  if(a.special === 'netdiag'){
    promptModal(a.title,
      'Welche Adresse sollen wir testen? Zum Beispiel google.com oder die Adresse einer Seite, ' +
      'die bei Ihnen nicht lädt.', 'google.com', wert => {
        const ziel = (wert || '').trim();
        if(!ziel) return;
        if(!/^[a-zA-Z0-9][a-zA-Z0-9.\-:]*$/.test(ziel)){
          toast('Das geht so nicht', 'Bitte nur Buchstaben, Zahlen, Punkt und Bindestrich eingeben.', 'warn');
          return;
        }
        prepareSingleRun(a, herkunft);
        send({ type:'netDiag', target:ziel });
      });
    return;
  }
  if(a.special === 'driverbackup'){
    confirmModal(a.title,
      a.info + '\n\nIm nächsten Schritt öffnet sich ein Fenster, in dem Sie den Zielordner aussuchen. ' +
      'Danach fragt Windows nach Administratorrechten, falls sie in dieser Sitzung noch nicht erteilt wurden.',
      'Ordner aussuchen', () => { prepareSingleRun(a, herkunft); send({ type:'driverBackup' }); });
    return;
  }

  const start = () => {
    prepareSingleRun(a, herkunft);
    send({ type:'run', id:a.id, restore:true, post:S.post, delay:S.delay });
  };

  if(a.danger || SET.confirm){
    confirmModal(a.title,
      (a.info || a.desc) +
      (a.restore ? '\n\nVorher legen wir einen Sicherungspunkt an, damit sich das rückgängig machen lässt.' : '') +
      (S.post !== 'none' ? '\n\nDanach wird der PC ' +
        (S.post === 'restart' ? 'neu gestartet' : 'heruntergefahren') + '.' : '') +
      '\n\n' + UAC_SATZ,
      'Jetzt ausführen', start, a.danger);
  } else start();
}

/* Bereitet den Ablauf-Bildschirm für eine einzelne Aktion vor. */
function prepareSingleRun(a, herkunft){
  S.herkunft = herkunft || 'tools';
  zeigeAktion(a.title, a.desc, a.icon || 'wrench', 1);
}

/* Ablauf-Bildschirm für einen Lauf, den der Host von sich aus startet (flowStart mit mode
   'action' und titel: die geplante Wartung, die auf das Ende der laufenden Aktion gewartet
   hat). Vorher lief so ein Lauf auf dem Bildschirm des eben fertigen Werkzeugs weiter: alter
   Titel, Balken springt von 100 zurück, „Zurück“ statt „Abbrechen“, Fußzeile mit dem alten
   Erfolg (B29). Aufgebaut wie ein Werkzeug, damit 'done' ihn genauso beendet. Gemerkt wird,
   wo der Nutzer gerade stand: dorthin führt „Zurück“ danach. */
function zeigeHostAktion(titel, lead, total){
  S.herkunft = S.screen === 'run' ? (S.mode === 'action' ? (S.herkunft || 'tools') : 'start')
             : S.screen === 'sub' ? (S.sub || 'tools')
             : S.screen;
  zeigeAktion(titel, lead ||
    'Dieser Lauf wurde nicht von Ihnen, sondern vom Zeitplan gestartet; er läuft jetzt in diesem Fenster. ' +
    'Sie können es zur Seite legen und weiterarbeiten. Bitte lassen Sie den PC dabei eingeschaltet.',
    'calendar', total);
}

/* Gemeinsamer Unterbau: ein Schritt (oder total Schritte) unter einem Titel, Balken ohne
   Prozent, „Abbrechen“ als Knopf (show('run') setzt ihn zurück). */
function zeigeAktion(titel, lead, icon, total){
  renderPostChoice();
  $('#console-body').innerHTML = '';
  S.mode = 'action';
  S.steps = [titel];
  S.stepIndex = 1;
  S.stepTotal = total || 1;
  $('#run-ico').className = 'vico';
  $('#run-ico').innerHTML = svg(icon);
  $('#run-title').textContent = titel;
  $('#run-lead').textContent = lead || '';
  $('#run-foot').innerHTML = svg('info') + '<span>Sie können jederzeit abbrechen.</span>';
  renderSteps();
  setBar(-1);
  $('#run-status').textContent = 'Läuft …';
  show('run');
}

/* „Zurück“ nach einem fertigen Lauf: Werkzeugkasten, Start, das Ergebnis (falls noch da)
   oder die Nebenansicht, aus der der Host den Lauf gestartet hat (die lädt dabei neu). */
function zurueckNach(ziel){
  if(ziel === 'result'){ if(S.result){ show('result'); return; } ziel = 'start'; }
  if(ziel === 'run' || !ziel) ziel = 'start';
  go(ziel);
}

/* ---------- Eingabe-Dialog ---------- */
function promptModal(title, body, vorgabe, onOk){
  const m = buildModal({ title:title, body:body, icon:'globe' });
  const inp = el('input','modal-input');
  inp.type = 'text';
  inp.spellcheck = false;
  inp.value = vorgabe || '';
  inp.setAttribute('aria-label', title);
  m.box.insertBefore(inp, m.btns);
  const cancel = el('button','btn btn-ghost','Abbrechen');
  cancel.onclick = m.close;
  const ok = el('button','btn btn-primary btn-md','Starten');
  ok.onclick = () => { const v = inp.value; m.close(); onOk(v); };
  m.btns.appendChild(cancel);
  m.btns.appendChild(ok);
  inp.addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); ok.click(); } });
  setTimeout(() => { try{ inp.focus(); inp.select(); }catch(_){} }, 50);
}

/* =====================================================================
   Nebenansichten
   ===================================================================== */
const SUBS = {
  hilfe:     { title:'Etwas geht nicht?',    zurueck:'start', lead:'Wählen Sie, was klemmt. Sie bekommen die Schritte, die dabei am ehesten helfen, einen nach dem anderen.' },
  schutz:    { title:'Schutz verstärken',    zurueck:'start', lead:'Windows bringt Schutzfunktionen mit, die oft ausgeschaltet sind. Hier sehen Sie, welche auf diesem PC noch fehlen und was sie im Alltag kosten. Es wird nichts installiert.' },
  storage:   { title:'Wo steckt der Platz?', lead:'Wir sehen nach, was Ihren Speicher belegt: was sich gefahrlos wegräumen lässt und was Ihnen selbst gehört. Zuerst wird nur geschaut. Gelöscht wird nichts, was Sie nicht ausdrücklich auswählen.' },
  registry:  { title:'Einträge, die ins Leere zeigen', lead:'Windows führt eine Liste, in der Programme hinterlegen, wo ihre Dateien liegen. Wird ein Programm entfernt, bleibt der Eintrag manchmal stehen und zeigt auf nichts mehr. Hier sehen Sie diese Einträge.' },
  history:   { title:'Verlauf',              lead:'Was in der Vergangenheit ausgeführt wurde.' },
  restore:   { title:'Sicherungspunkte',     lead:'Ein Sicherungspunkt merkt sich den Zustand von Windows, Programmen und Einstellungen. Damit lässt sich der PC auf einen früheren Stand zurücksetzen. Ihre persönlichen Dateien bleiben dabei unberührt.' },
  schedule:  { title:'Automatische Wartung', lead:'Der PC kann sich regelmäßig selbst warten, ganz von allein im Hintergrund.' },
  autostart: { title:'Startprogramme',       lead:'Diese Programme starten automatisch mit, wenn Sie den PC einschalten. Je weniger es sind, desto schneller ist Ihr PC startklar. Ausschalten ist jederzeit umkehrbar.' },
  apps:      { title:'Vorinstallierte Apps', lead:'Apps, die ab Werk auf dem PC waren und die viele nie benutzen. Aus Sicherheit bieten wir nur Apps an, deren Entfernen bekanntermaßen unbedenklich ist.' },
  power:     { title:'Energie',              lead:'Der Energieplan steuert das Verhältnis von Leistung und Stromverbrauch. Mehr Leistung heißt mehr Strom und bei Laptops weniger Akkulaufzeit.' },
  settings:  { title:'Einstellungen',        lead:'Aussehen und Verhalten des Programms.' },
  // v8.3 (Vertrag M4 §7): alle Befunde der letzten Prüfung als Tabellen, auch „in Ordnung“.
  techniker: { title:'Für den Techniker',    lead:'Alle Messwerte, Quellen und Schwellen dieser Prüfung; nichts wird geändert.' },
};
function openSub(key){
  const s = SUBS[key];
  if(!s) return;
  S.sub = key;
  $('#sub-zurueck').dataset.go = s.zurueck || 'tools';
  $('#sub-title').textContent = s.title;
  $('#sub-lead').textContent = s.lead;
  $('#sub-body').innerHTML = '<div class="empty">Wird geladen …</div>';
  $('#sub-foot').innerHTML = '';
  show('sub');

  if(key === 'storage'){  S.storage = null;  scanLaeuft('Wird durchgesehen'); send({type:'storageScan'}); }
  if(key === 'registry'){ S.registry = null; scanLaeuft('Wird durchgesehen'); send({type:'registryScan'}); }
  if(key === 'history')  send({type:'historyList'});
  if(key === 'restore')  send({type:'restoreList'});
  if(key === 'power')    send({type:'powerList'});
  if(key === 'apps')     send({type:'bloatList'});
  if(key === 'schedule') send({type:'scheduleStatus'});
  if(key === 'autostart'){ send({type:'autostartList'}); send({type:'selfStartGet'}); }
  if(key === 'settings') renderSettings();
  if(key === 'hilfe'){ S.hilfe = null; renderHilfeThemen(); }
  if(key === 'schutz') send({type:'schutzZeigen'});
  if(key === 'techniker') send({type:'technikerAnsicht'});
}

/* =====================================================================
   Etwas geht nicht (v8.5)

   Der Nutzer kommt mit einer Beschwerde, nicht mit einem Befund. Der Host liefert zu jedem
   Thema eine Leiter aus dem Kern (kern/Hilfe.cs), geordnet nach Aufwand; was der PC schon
   verraten hat, steht vorn oder fällt weg. Hier wird immer genau ein Schritt gezeigt, danach
   die Frage „Geht es wieder?“. Eine Maßnahme der Leiter läuft über dieselbe Vorschau und
   denselben Lauf wie jede andere; die Oberfläche nennt nur den Schlüssel „hilfe:<Nr>“.
   S.hilfe = { thema, schritte, nr, stand[] }, stand je Schritt: null oder { getan, nachweis }.
   ===================================================================== */
function renderHilfeThemen(){
  const b = $('#sub-body');
  b.innerHTML = '';
  if(!S.hilfeThemen.length){ b.innerHTML = '<div class="empty">Wird geladen …</div>'; return; }
  const box = el('div','cards');
  S.hilfeThemen.forEach(t => {
    const k = el('button','card','<span class="card-ico">' + svg(t.symbol) + '</span>' +
      '<span class="card-b"><span class="card-t">' + esc(t.titel) + '</span>' +
      '<span class="card-d">' + esc(t.satz) + '</span></span>');
    k.type = 'button';
    k.dataset.thema = t.schluessel;
    k.onclick = () => hilfeThemaOeffnen(t.schluessel);
    box.appendChild(k);
  });
  b.appendChild(box);
  $('#sub-foot').innerHTML = svg('info') + '<span>Ist nichts Passendes dabei, prüfen Sie zuerst den ganzen PC: das dauert wenige Sekunden.</span>';
}

function hilfeThemaOeffnen(thema){
  $('#sub-body').innerHTML = '<div class="empty">Der PC wird dafür kurz gelesen …</div>';
  $('#sub-foot').innerHTML = '';
  send({type:'hilfeThema', thema:thema});
}

/* Zurück in die laufende Leiter, ohne sie neu zu holen: nach einer Maßnahme, einem Werkzeug
   oder einer Ansicht dieses Programms. */
function hilfeZeigen(){
  const h = S.hilfe;
  if(!h){ openSub('hilfe'); return; }
  S.sub = 'hilfe';
  $('#sub-zurueck').dataset.go = 'hilfe';
  $('#sub-title').textContent = h.thema.titel;
  $('#sub-lead').textContent = 'Probieren Sie nach jedem Schritt, ob es wieder geht, und hören Sie dann auf. ' +
    'Das Einfache und Harmlose kommt zuerst.';
  renderHilfe();
  show('sub');
}

function renderHilfe(){
  const h = S.hilfe, b = $('#sub-body');
  b.innerHTML = '';
  $('#sub-foot').innerHTML = '';
  if(h.ende){ b.appendChild(hilfeEndeCard()); return; }

  const liste = el('div','steps');
  h.schritte.forEach((s, i) => {
    if(i === h.nr){ liste.appendChild(hilfeSchrittCard(s, i)); return; }
    const fertig = i < h.nr;
    const stand = h.stand[i];
    const row = el('div','step ' + (fertig ? 'done' : 'todo'));
    row.innerHTML = '<span class="snum">' + (fertig && stand ? svg('check') : (i + 1)) + '</span>' +
      '<span class="step-t">' + esc(s.titel) + '</span>' +
      (fertig ? '<span class="step-m">' + (stand ? 'hat nicht geholfen' : 'übersprungen') + '</span>' : '');
    liste.appendChild(row);
  });
  b.appendChild(liste);
  $('#sub-foot').innerHTML = svg('info') + '<span>Schritt ' + (h.nr + 1) + ' von ' + h.schritte.length + '</span>';
}

function hilfeSchrittCard(s, i){
  const h = S.hilfe, stand = h.stand[i];
  const card = el('div','rcard hilfe-jetzt');
  card.innerHTML = '<span class="snum">' + (i + 1) + '</span><span class="rbody">' +
    '<span class="rt">' + esc(s.titel) + '</span><div class="rs">' + esc(s.warum) + '</div></span>';
  const body = card.querySelector('.rbody');

  const tat = el('div','rbtns');
  const a = s.art === 'werkzeug' && S.catalog ? (S.catalog.actions || []).find(x => x.id === s.werkzeug) : null;
  let label = null, tun = null;
  if(s.art === 'massnahme'){
    label = stand ? 'Noch einmal ausführen' : 'Jetzt ausführen';
    tun = btn => massnahmeVorschauAnfragen(btn, s.kennung, s.schluessel);
  } else if(a){
    label = stand ? 'Noch einmal ausführen' : 'Jetzt ausführen';
    tun = () => runAction(a, 'hilfe-weiter');
  } else if(s.art === 'ansicht'){
    label = s.knopf || 'Öffnen';
    tun = () => { send({type:'ansichtOeffnen', ziel:s.ziel}); hilfeGetan(i, null); renderHilfe(); };
  } else if(s.art === 'innen'){
    label = s.knopf || 'Öffnen';
    tun = () => { hilfeGetan(i, null); go(s.ziel); $('#sub-zurueck').dataset.go = 'hilfe-weiter'; };
  }
  if(tun){
    const k = el('button', stand ? 'btn btn-ghost' : 'btn btn-primary btn-md',
                 (Number(s.stufe) === STUFE_UNUMKEHRBAR ? svg('alert') : '') + esc(label));
    k.type = 'button';
    if(s.art === 'massnahme'){ k.dataset.massnahme = s.kennung; k.dataset.schluessel = s.schluessel; }
    k.disabled = S.busy;
    k.onclick = () => tun(k);
    tat.appendChild(k);
    if(!stand){
      const weiter = el('button','btn btn-ghost','Überspringen');
      weiter.type = 'button';
      weiter.onclick = () => hilfeWeiter();
      tat.appendChild(weiter);
    }
    body.appendChild(tat);
  }
  if(stand && stand.nachweis){
    const n = nachweisCard(stand.nachweis, 'massnahme');
    n.style.marginTop = '14px';
    body.appendChild(n);
  }
  // Die Frage erst, wenn es etwas zu beurteilen gibt: ein Rat gilt mit dem Lesen als Schritt.
  if(stand || !tun){
    const frage = el('div','hilfe-frage','<span class="hilfe-frage-t">Geht es jetzt wieder?</span>');
    const ja = el('button','btn btn-primary btn-md','Ja, es geht wieder');
    ja.type = 'button';
    ja.onclick = () => { send({type:'hilfeErgebnis', schritt:i, geholfen:true}); h.ende = 'gut'; renderHilfe(); };
    const nein = el('button','btn btn-ghost', i + 1 < h.schritte.length ? 'Nein, nächster Schritt' : 'Nein, immer noch nicht');
    nein.type = 'button';
    nein.onclick = () => { if(!stand) hilfeGetan(i, null); hilfeWeiter(); };
    frage.appendChild(ja);
    frage.appendChild(nein);
    body.appendChild(frage);
  }
  return card;
}

function hilfeGetan(i, nachweis){ if(S.hilfe) S.hilfe.stand[i] = { nachweis: nachweis }; }

function hilfeWeiter(){
  const h = S.hilfe;
  h.nr++;
  if(h.nr >= h.schritte.length){
    h.ende = 'offen';
    send({type:'hilfeErgebnis', schritt:h.schritte.length - 1, geholfen:false});
  }
  renderHilfe();
  $('#s-sub').scrollTop = 0;
  // Der neue Schritt steht an anderer Stelle: ohne Fokus darauf begänne die Tastatur wieder oben.
  const k = $('#sub-body .hilfe-jetzt button') || $('#sub-title');
  k.focus({preventScroll:true});
  const karte = $('#sub-body .hilfe-jetzt');
  if(karte) karte.scrollIntoView({block:'nearest'});
}

function hilfeEndeCard(){
  const gut = S.hilfe.ende === 'gut';
  const neustart = S.hilfe.stand.some(x => x && x.nachweis && x.nachweis.neustart === true);
  const card = el('div','next');
  card.appendChild(el('span','next-b',
    '<div class="next-t">' + (gut ? 'Schön, dass es wieder geht' : 'Mehr kann dieses Programm hier nicht ausprobieren') + '</div>' +
    '<div class="next-s">' + (gut
      ? 'Welcher Schritt geholfen hat, steht jetzt im Verlauf. Kommt der Fehler wieder, fangen Sie dort an.'
      : 'Prüfen Sie als Nächstes den ganzen PC: dort steht zu jedem Messwert, ob er auffällig ist. ' +
        'Holen Sie jemanden dazu, nehmen Sie die Tabelle „Für den Techniker“ mit, sie erspart das Rätseln.') +
      (neustart ? ' Mindestens eine Änderung wirkt erst nach einem Neustart.' : '') + '</div>'));
  if(!gut){
    const p = el('button','btn btn-primary btn-md','PC jetzt prüfen');
    p.onclick = () => startFlow('check');
    card.appendChild(p);
  }
  const zurueck = el('button','btn btn-ghost', gut ? 'Zum Anfang' : 'Anderes Problem wählen');
  zurueck.onclick = () => go(gut ? 'start' : 'hilfe');
  card.appendChild(zurueck);
  return card;
}

/* =====================================================================
   Schutz verstärken (v8.5)

   Schalter, die Windows mitbringt, aber nicht einschaltet. Jeder Punkt nennt Nutzen UND
   Nachteil; gesperrt heißt, dass Einschalten hier nichts bewirken würde, und der Satz des
   Kerns sagt warum. Ausschalten kann das Programm nur über „Rückgängig“ (eigene Sicherung).
   ===================================================================== */
const SCHUTZ_WORT = { an:'an', aus:'aus', gesperrt:'hier nicht möglich', unlesbar:'nicht lesbar' };
const SCHUTZ_PILLE = { an:'ok', aus:'warn', gesperrt:'unknown', unlesbar:'unknown' };
function renderSchutz(m){
  const b = $('#sub-body');
  b.innerHTML = '';
  // Die Antwort auf den letzten Klick steht über der Liste, einmal.
  if(S.schutzMeldung.length){
    const box = el('div','res');
    S.schutzMeldung.forEach(k => box.appendChild(k));
    S.schutzMeldung = [];
    b.appendChild(box);
  }
  const punkte = m.punkte || [];
  const offen = punkte.filter(p => p.empfohlen && p.schaltbar);
  const kopf = el('div','next schutz-kopf');
  kopf.appendChild(el('span','next-b', offen.length
    ? '<div class="next-t">' + (offen.length === 1 ? 'Ein empfohlener Punkt ist noch offen' : offen.length + ' empfohlene Punkte sind noch offen') + '</div>' +
      '<div class="next-s">Sie stören im Alltag kaum und halten die häufigsten Wege auf, über die Schadprogramme auf einen PC kommen. ' +
      'Jeder Punkt merkt sich seinen alten Wert und lässt sich über „Rückgängig“ zurücknehmen.</div>'
    : '<div class="next-t">Alle empfohlenen Punkte, die hier möglich sind, sind an</div>' +
      '<div class="next-s">Die übrigen haben einen spürbaren Nachteil. Schalten Sie sie nur ein, wenn er Sie nicht stört.</div>'));
  if(offen.length){
    const k = el('button','btn btn-primary btn-md','Empfohlene einschalten');
    k.type = 'button';
    k.onclick = () => buendelModal('Empfohlenen Schutz einschalten', offen.map(p => ({
      kennung:m.kennung, schluessel:p.schluessel, titel:p.titel, risiko:p.nachteil, stufe:2, dauer:15, vorgewaehlt:true })), 'schutz');
    kopf.appendChild(k);
  }
  b.appendChild(kopf);

  const box = el('div','res');
  punkte.forEach(p => {
    const card = el('div','rcard schutz');
    card.innerHTML = '<span class="rico">' + svg(p.zustand === 'an' ? 'shieldCheck' : 'shield') + '</span>' +
      '<span class="rbody"><span class="rt">' + esc(p.titel) +
      ' <span class="pill ' + (SCHUTZ_PILLE[p.zustand] || 'unknown') + '">' + esc(SCHUTZ_WORT[p.zustand] || p.zustand) + '</span></span>' +
      '<div class="rs">' + esc(p.nutzen) + '</div>' +
      '<div class="radv"><b>Der Haken daran:</b> ' + esc(p.nachteil) + '</div>' +
      '<div class="rs schutz-stand">' + esc(p.satz) + '</div></span>';
    if(p.schaltbar){
      const row = el('div','rbtns');
      const k = el('button','btn btn-ghost','Einschalten');
      k.type = 'button';
      k.setAttribute('aria-label','Einschalten: ' + p.titel);
      k.dataset.massnahme = m.kennung;
      k.dataset.schluessel = p.schluessel;
      k.disabled = S.busy;
      k.onclick = () => massnahmeVorschauAnfragen(k, m.kennung, p.schluessel);
      row.appendChild(k);
      card.querySelector('.rbody').appendChild(row);
    }
    box.appendChild(card);
  });
  b.appendChild(box);
  $('#sub-foot').innerHTML = svg('info') + '<span>Rückgängig machen geht jederzeit im Verlauf.</span>';
}

/* =====================================================================
   Mehreres auf einmal beheben (v8.5)

   Der Host sucht je Problem die mildeste Maßnahme heraus; hier wählt der Nutzer aus. Vorgewählt
   ist nur, was gefahrlos ist. Was sich nicht umkehren lässt, kommt gar nicht in die Liste.
   ===================================================================== */
function buendelCard(anzahl){
  const card = el('div','rcard rechte');
  card.innerHTML = '<span class="rico">' + svg('wrench') + '</span><span class="rbody">' +
    '<span class="rt">' + anzahl + ' Punkte lassen sich auf einmal beheben</span>' +
    '<div class="rs">Sie wählen aus, was laufen soll; Windows fragt dafür nur einmal nach Administratorrechten. ' +
    'Was sich nicht rückgängig machen lässt, ist nicht dabei.</div></span>';
  const row = el('div','rbtns');
  const k = el('button','btn btn-primary btn-md','Auswählen und beheben');
  k.type = 'button';
  k.id = 'btn-buendel';
  k.onclick = () => send({type:'buendelVorschau'});
  row.appendChild(k);
  card.querySelector('.rbody').appendChild(row);
  return card;
}

function buendelModal(titel, posten, rueckkehr){
  const m = buildModal({ title:titel, body:'Entfernen Sie den Haken bei allem, was so bleiben soll, wie es ist.', icon:'wrench' });
  const boxen = [];
  const gruppe = (ueberschrift, liste) => {
    if(!liste.length) return;
    if(ueberschrift) m.box.insertBefore(el('div','lead modal-abs', esc(ueberschrift)), m.btns);
    liste.forEach(p => {
      const zeile = el('label','wahl');
      zeile.innerHTML = '<input type="checkbox"' + (p.vorgewaehlt ? ' checked' : '') + ' /><span>' +
        '<span class="wahl-t">' + esc(p.titel) + '</span>' +
        (p.befund ? '<span class="wahl-s">Wegen: ' + esc(p.befund) + '</span>' : '') +
        '<span class="wahl-s">' + esc(p.risiko) + '</span></span>';
      const box = zeile.querySelector('input');
      box.onchange = stand;
      boxen.push({ box:box, p:p });
      m.box.insertBefore(zeile, m.btns);
    });
  };
  const mild = posten.filter(p => Number(p.stufe) <= 1);
  gruppe(mild.length && mild.length < posten.length ? 'Gefahrlos' : '', mild);
  gruppe(mild.length ? 'Ändert eine Einstellung, der alte Wert wird gemerkt' : '', posten.filter(p => Number(p.stufe) > 1));
  const meta = el('p','modal-meta');
  meta.setAttribute('aria-live','polite');
  m.box.insertBefore(meta, m.btns);
  const cancel = el('button','btn btn-ghost','Abbrechen');
  cancel.onclick = m.close;
  const ok = el('button','btn btn-primary btn-md','');
  function stand(){
    const an = boxen.filter(x => x.box.checked).map(x => x.p);
    ok.disabled = an.length === 0;
    ok.textContent = an.length === 1 ? 'Eine Maßnahme ausführen' : an.length + ' Maßnahmen ausführen';
    meta.textContent = (an.length ? 'Dauer: höchstens etwa ' + dauerText(an.reduce((s, p) => s + (Number(p.dauer) || 0), 0)) + '. ' : '') +
      (an.some(p => p.neustart) ? 'Danach ist ein Neustart nötig; das Programm startet ihn nicht selbst. ' : '') + UAC_SATZ;
  }
  ok.onclick = () => {
    const an = boxen.filter(x => x.box.checked).map(x => ({ kennung:x.p.kennung, schluessel:x.p.schluessel }));
    if(!an.length) return;
    m.close();
    S.busy = true;
    S.rueckkehr = rueckkehr || null;
    massnahmeKnoepfeSperren();
    send({type:'buendelAusfuehren', posten:an});
  };
  m.btns.appendChild(cancel);
  m.btns.appendChild(ok);
  stand();
  ok.focus({preventScroll:true});
  m.box.scrollTop = 0;
}

/* Die Karten nach einem Bündel: je Posten der Nachweis wie nach einer einzelnen Maßnahme. */
function buendelKarten(bu){
  return (bu.posten || []).map(p => {
    if(!p.ausgelassen) return nachweisCard(p, 'massnahme');
    const card = el('div','rcard unknown');
    card.innerHTML = '<span class="rico">' + svg('info') + '</span><span class="rbody"><span class="rt">' + esc(p.titel) +
      '</span><div class="rs">' + esc(p.satz) + '</div></span>';
    return card;
  });
}

function renderSettings(){
  const body = $('#sub-body');
  body.innerHTML = '';

  const themes = [['system','Wie Windows','monitor'],['light','Hell','sun'],['dark','Dunkel','moon']];
  const p1 = el('div','panel');
  p1.innerHTML = '<div class="panel-h"><div class="panel-t">Aussehen</div>' +
    '<div class="panel-d">Hell oder dunkel. „Wie Windows“ übernimmt Ihre Windows-Einstellung.</div></div>';
  const row = el('div','row');
  const seg = el('div','tabs');
  seg.style.margin = '0';
  themes.forEach(t => {
    const b = el('button','tab', svg(t[2]) + t[1]);
    b.type = 'button';
    b.setAttribute('aria-selected', String(SET.theme === t[0]));
    b.onclick = () => { SET.theme = t[0]; localStorage.setItem('theme', t[0]); applyTheme(); renderSettings(); };
    seg.appendChild(b);
  });
  row.appendChild(seg);
  p1.appendChild(row);
  body.appendChild(p1);

  const zooms = [[0.9,'90 %'],[1,'100 %'],[1.15,'115 %'],[1.3,'130 %'],[1.5,'150 %'],[1.75,'175 %']];
  const p2 = el('div','panel');
  p2.innerHTML = '<div class="panel-h"><div class="panel-t">Schriftgröße</div>' +
    '<div class="panel-d">Alles größer anzeigen. Angenehm, wenn die Schrift sonst zu klein ist.</div></div>';
  const row2 = el('div','row');
  const seg2 = el('div','tabs');
  seg2.style.margin = '0';
  zooms.forEach(z => {
    const b = el('button','tab', z[1]);
    b.type = 'button';
    b.setAttribute('aria-selected', String(Math.abs(z[0] - SET.zoom) < 0.001));
    b.onclick = () => { SET.zoom = z[0]; send({type:'setZoom', factor:z[0]}); renderSettings(); };
    seg2.appendChild(b);
  });
  row2.appendChild(seg2);
  p2.appendChild(row2);
  body.appendChild(p2);

  const p3 = el('div','panel');
  p3.innerHTML = '<div class="panel-h"><div class="panel-t">Verhalten</div></div>';
  p3.appendChild(switchRow('Mitteilung, wenn etwas fertig ist',
    'Windows zeigt eine kurze Meldung, wenn das Fenster gerade im Hintergrund ist.',
    SET.notify, v => { SET.notify = v; localStorage.setItem('notify', v); send({type:'setNotify', on:v}); }));
  p3.appendChild(switchRow('Immer vor dem Ausführen fragen',
    'Auch bei harmlosen Aktionen erst eine Sicherheitsfrage stellen.',
    SET.confirm, v => { SET.confirm = v; localStorage.setItem('confirm', v); }));
  p3.appendChild(switchRow('Neue Fassungen selbst installieren',
    'Findet das Programm beim Start eine neue Fassung, installiert es sie ohne Nachfrage und startet neu. Die Echtheit wird weiterhin geprüft.',
    SET.autoUpdate, v => { SET.autoUpdate = v; localStorage.setItem('autoUpdate', v); }));
  body.appendChild(p3);

  const p4 = el('div','panel');
  p4.innerHTML = '<div class="panel-h"><div class="panel-t">Über dieses Programm</div>' +
    '<div class="panel-d">Fassung ' + esc(S.version || 'unbekannt') + '</div></div>';
  const r4 = el('div','row');
  r4.innerHTML = '<span class="row-b"><span class="row-t">Fehlerprotokoll</span>' +
    '<span class="row-s">Falls einmal etwas nicht klappt, steht hier, was passiert ist.</span></span>';
  const ob = el('button','btn btn-ghost','Protokoll öffnen');
  ob.onclick = () => send({type:'openLog'});
  r4.appendChild(ob);
  p4.appendChild(r4);
  // v8.3: der zweite Einstieg in die Techniker-Ansicht (der erste steht im Fuß des
  // Ergebnisses); ohne Prüfung zeigt sie den leeren Stand mit „Jetzt prüfen“.
  const r5 = el('div','row');
  r5.innerHTML = '<span class="row-b"><span class="row-t">Messwerte der letzten Prüfung</span>' +
    '<span class="row-s">Jeder Befund mit Messwert, Schwelle, Quelle und Kennung als Tabelle, dazu die Fehlerliste ' +
    'und die letzten 10 Protokolle; nichts wird geändert.</span></span>';
  const tk = el('button','btn btn-ghost','Für den Techniker');
  tk.onclick = () => go('techniker');
  r5.appendChild(tk);
  p4.appendChild(r5);
  body.appendChild(p4);
}

function switchRow(title, desc, on, onChange){
  const id = 'sw-' + Math.random().toString(36).slice(2,9);
  const row = el('label','row');
  row.setAttribute('for', id);
  row.innerHTML =
    '<span class="row-b"><span class="row-t">' + esc(title) + '</span>' +
    '<span class="row-s">' + esc(desc) + '</span></span>' +
    '<span class="switch"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + ' /><i></i></span>';
  row.querySelector('input').onchange = e => onChange(e.target.checked);
  return row;
}

/* =====================================================================
   Dialoge - mit Escape, Fokusfalle und Rollen
   Frueher fehlte all das ausgerechnet bei der Systemwiederherstellung.
   ===================================================================== */
let openDialog = null;

function buildModal(opts){
  const prev = document.activeElement;
  const ov = el('div','modal-ov');
  const box = el('div','modal');
  box.setAttribute('role','dialog');
  box.setAttribute('aria-modal','true');
  box.setAttribute('aria-labelledby','dlg-t');

  box.innerHTML =
    (opts.icon ? '<div class="modal-ico ' + (opts.tone || '') + '">' + svg(opts.icon) + '</div>' : '') +
    '<h2 id="dlg-t">' + esc(opts.title) + '</h2>' +
    (opts.lead ? '<div class="lead">' + esc(opts.lead) + '</div>' : '') +
    '<p>' + esc(opts.body) + '</p>' +
    (opts.tech ? '<p class="card-tech" style="margin-top:12px">Fachlich: ' + esc(opts.tech) + '</p>' : '');

  const btns = el('div','modal-btns');
  box.appendChild(btns);
  ov.appendChild(box);
  document.body.appendChild(ov);

  // Der Dialog öffnet oben, mit Überschrift und erstem Absatz im Bild. Die Aufrufer hängen
  // erst nach der Rückkehr Absätze und Knöpfe an und setzen den Fokus (mit preventScroll);
  // bei kleinem Fenster oder großer Schrift rollte der Fokus den Knopf sonst ins Bild und
  // die Überschrift hinaus (Vorschau bei 760×560 oder 115 % Schrift). Der Knopf bleibt
  // erreichbar, weil die Knopfzeile am unteren Rand klebt (.modal-btns); sobald der Inhalt
  // höher als der Dialog ist, trennt eine Haarlinie sie vom rollenden Text (.scrollt).
  function ueberlauf(){
    box.classList.toggle('scrollt', box.scrollHeight > box.clientHeight + 1);
  }
  requestAnimationFrame(() => { box.scrollTop = 0; ueberlauf(); });
  window.addEventListener('resize', ueberlauf);

  function close(){
    ov.remove();
    openDialog = null;
    document.removeEventListener('keydown', keys, true);
    window.removeEventListener('resize', ueberlauf);
    // Zurück zum Element von vorher, sofern es noch im Dokument steht und bedienbar ist.
    // Wurde der Bildschirm inzwischen gewechselt oder die Karte neu gezeichnet, bekommt
    // die Überschrift des sichtbaren Bildschirms den Fokus (wie bei show()).
    try{
      if(prev && prev !== document.body && document.contains(prev) && !prev.disabled) prev.focus();
      else {
        const h = $(SCREENS[S.screen] + ' h1');
        if(h){ h.setAttribute('tabindex','-1'); h.focus({preventScroll:true}); }
      }
    }catch(_){}
  }
  function keys(e){
    if(e.key === 'Escape'){ e.preventDefault(); close(); return; }
    if(e.key !== 'Tab') return;
    // Fokusfalle: der Tabulator darf den Dialog nicht verlassen.
    const f = box.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if(!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  }
  ov.onclick = e => { if(e.target === ov) close(); };
  document.addEventListener('keydown', keys, true);
  openDialog = { close: close };
  return { ov: ov, box: box, btns: btns, close: close };
}

function infoModal(title, body, tone, tech){
  const m = buildModal({ title:title, body:body, icon: tone === 'warn' ? 'alert' : 'help',
                         tone: tone === 'warn' ? 'warn' : '', lead:'In einfachen Worten', tech:tech });
  const ok = el('button','btn btn-primary btn-md','Verstanden');
  ok.onclick = m.close;
  m.btns.appendChild(ok);
  ok.focus({preventScroll:true});
}

/* Bereichszeile auf der Startseite angeklickt: alle Befunde dieses Bereichs, jeder mit
   Satz und Rat; das Fachliche darunter. Fragen und Reparaturen gibt es nur auf dem
   Ergebnis-Bildschirm, damit hier kein zweiter Weg entsteht. */
function detailModal(c){
  const eigene = (S.befunde || []).filter(b => b.bereich === c.key && (b.state !== 'ok' || b.frage));
  let body = c.summary;
  if(eigene.length){
    body = eigene.map(b => b.title + ': ' + (b.frage ? b.frage.text : b.summary) +
                           (b.advice ? '\nWas Sie tun können: ' + b.advice : '')).join('\n\n');
    const fach = eigene.map(b => fachText(b)).filter(Boolean).join('\n');
    if(fach) body += '\n\nFachlich:\n' + fach;
  } else {
    if(c.advice) body += '\n\nWas Sie tun können:\n' + c.advice;
    const fach = fachText(c);
    if(fach) body += '\n\nEinzelheiten:\n' + fach;
  }
  const m = buildModal({
    title: c.title,
    body: body,
    icon: c.state === 'ok' ? 'checkCircle' : (c.state === 'unknown' ? 'info' : (c.state === 'absicht' ? 'check' : (c.state === 'frage' ? 'help' : 'alert'))),
    tone: c.state === 'bad' ? 'bad' : (c.state === 'warn' ? 'warn' : ''),
  });
  const ok = el('button','btn btn-primary btn-md','Schließen');
  ok.onclick = m.close;
  // „Machen Sie Platz frei“ war bisher ein Rat ohne Weg. Von hier aus geht es
  // direkt dorthin, wo steht, WO der Platz steckt.
  if(c.key === 'speicherplatz'){
    const wo = el('button','btn btn-ghost','Wo steckt der Platz?');
    wo.onclick = () => { m.close(); go('storage'); };
    m.btns.appendChild(wo);
  }
  m.btns.appendChild(ok);
  ok.focus({preventScroll:true});
}

function confirmModal(title, body, okLabel, onOk, dangerous){
  const m = buildModal({ title:title, body:body, icon: dangerous ? 'alert' : 'help',
                         tone: dangerous ? 'warn' : '' });
  const cancel = el('button','btn btn-ghost','Abbrechen');
  cancel.onclick = m.close;
  const ok = el('button', dangerous ? 'btn btn-danger' : 'btn btn-primary btn-md', okLabel || 'Fortfahren');
  ok.onclick = () => { m.close(); onOk(); };
  m.btns.appendChild(cancel);
  m.btns.appendChild(ok);
  // Bei riskanten Aktionen liegt der Fokus auf dem sicheren Weg.
  (dangerous ? cancel : ok).focus({preventScroll:true});
}

/* Die Marken des Kerns in Alltagssprache (Vertrag M3 §9.4). Eine unbekannte Marke wird
   wörtlich gezeigt statt verschwiegen: dann stimmt der Katalog nicht mit dieser Fassung. */
const MARKE_SICHERUNG = {
  'keine':'keine nötig',
  'werte-merken':'die bisherigen Werte werden gemerkt',
  'wiederherstellungspunkt':'Wiederherstellungspunkt',
  'reg-export':'Export der Registrierung',
  // v8.3: Firewall-Export und Treiber-Export liegen als Datei bzw. Ordner unter
  // sicherungen\massnahmen\export (Vertrag M4 §1, §7).
  'export':'eine Kopie als Datei unter den Sicherungen',
};
const MARKE_RUECKWEG = { 'von selbst':'nicht nötig', 'sicherung':'über die angelegte Sicherung', 'keiner':'keiner' };
function marke(tabelle, wert){ return tabelle[wert] || (wert ? String(wert) : 'unbekannt'); }

/* Dauer im Nominativ („etwa eine Minute“); dauer() liefert den Dativ für „in einer Minute“. */
function dauerText(sekunden){
  const s = Number(sekunden) || 0;
  if(s <= 0) return 'wenige Sekunden';
  if(s === 1) return 'eine Sekunde';
  if(s < 90) return s + ' Sekunden';
  const m = Math.round(s / 60);
  return m === 1 ? 'eine Minute' : m + ' Minuten';
}

/* Die Vorschau einer Maßnahme (Antwort massnahmeVorschau): Titel, drei Absätze, die Zeile
   mit Sicherung, Rückweg und Dauer, Hinweise, dann „Jetzt ausführen“. Ist die Maßnahme
   gerade nicht ausführbar, steht der Grund des Hosts da und nur „Schließen“: ein Knopf, der
   auf eine Ablehnung zuläuft, wäre ein Versprechen. Liefert den Start-Knopf (null, wenn es
   keinen gibt), damit die Belegaufnahme ihn drücken kann.

   v8.3, Stufe 3 (Vertrag M4 §7): unter dem Risiko steht der Kasten „Was verloren geht“ mit
   dem Satz des Kerns (v.verlust, darf „?“ enthalten, wenn die Regel eine Zahl nicht liefert)
   und dem Kontrollkästchen „Ich habe verstanden, was verloren geht“. „Jetzt ausführen“ ist
   gesperrt, bis es gesetzt ist, und schickt dann bestaetigt = true; der Host lehnt Stufe 3
   ohne dieses Feld ab. Das Kästchen trägt data-verlust, damit die Belegaufnahme es findet. */
function vorschauModal(v){
  const m = buildModal({ title: v.titel || 'Maßnahme', lead:'Was passiert', body: v.wasPassiert || '', icon:'wrench' });
  const teil = (label, text) => {
    m.box.insertBefore(el('div','lead modal-abs', esc(label)), m.btns);
    m.box.insertBefore(el('p','', esc(text || '')), m.btns);
  };
  teil('Was bleibt', v.wasBleibt);
  teil('Risiko', v.risiko);
  const stufe3 = Number(v.stufe) === STUFE_UNUMKEHRBAR;
  let kasten = null;
  if(stufe3){
    const box = el('div','modal-verlust');
    box.setAttribute('role','group');
    box.setAttribute('aria-label','Was verloren geht');
    box.innerHTML =
      '<span class="mv-ico" aria-hidden="true">' + svg('alert') + '</span>' +
      '<div class="mv-b"><div class="lead">Was verloren geht</div>' +
      '<p>' + esc(v.verlust || 'Diese Maßnahme lässt sich nicht rückgängig machen; der Kern nennt keinen Satz dazu.') + '</p>' +
      '<label class="mv-check"><input type="checkbox" data-verlust="1" /> ' +
      '<span>Ich habe verstanden, was verloren geht</span></label></div>';
    kasten = box.querySelector('input');
    m.box.insertBefore(box, m.btns);
  }
  m.box.insertBefore(el('p','modal-meta',
    'Sicherung: ' + esc(marke(MARKE_SICHERUNG, v.sicherung)) +
    ' · Rückweg: ' + esc(marke(MARKE_RUECKWEG, v.rueckweg)) +
    ' · Dauer: etwa ' + esc(dauerText(v.dauer))), m.btns);
  const hinweise = [];
  if(v.neustart === true) hinweise.push('Danach ist ein Neustart nötig; das Programm startet ihn nicht selbst.');
  hinweise.push(UAC_SATZ);
  if(v.rueckweg === 'sicherung') hinweise.push('Rückgängig geht über die angelegte Sicherung.');
  m.box.insertBefore(el('p','modal-meta', esc(hinweise.join(' '))), m.btns);
  // Die Fachzeile wie bei den Werkzeugkarten: Kennung, Stufe, Parameter des Plans.
  m.box.insertBefore(el('p','card-tech modal-abs', 'Fachlich: ' + esc((v.kennung || '') +
    (v.stufe != null ? ' · Stufe ' + v.stufe : '') + parameterText(v.parameter))), m.btns);

  if(v.ausfuehrbar === false){
    m.box.insertBefore(el('p','modal-grund', esc(v.grund || 'Diese Maßnahme lässt sich gerade nicht ausführen.')), m.btns);
    // Ohne Weg zum Ausführen ist auch das Kästchen ohne Sinn; es bleibt sichtbar (der Satz
    // dazu gilt weiter), aber gesperrt.
    if(kasten) kasten.disabled = true;
    const zu = el('button','btn btn-primary btn-md','Schließen');
    zu.onclick = m.close;
    m.btns.appendChild(zu);
    zu.focus({preventScroll:true});
    m.box.scrollTop = 0;
    return null;
  }
  const cancel = el('button','btn btn-ghost','Abbrechen');
  cancel.onclick = m.close;
  const ok = el('button','btn btn-primary btn-md','Jetzt ausführen');
  if(stufe3){
    ok.disabled = true;
    kasten.onchange = () => { ok.disabled = !kasten.checked; };
    // Auch ein Klick, der die Sperre umgeht (etwa über die Belegaufnahme ohne Häkchen),
    // startet nichts: das Feld bestaetigt gibt es nur mit gesetztem Kästchen.
    ok.onclick = () => { if(!kasten.checked){ ok.disabled = true; return; } m.close(); massnahmeStarten(v.kennung, v.schluessel, true); };
  } else {
    ok.onclick = () => { m.close(); massnahmeStarten(v.kennung, v.schluessel, false); };
  }
  m.btns.appendChild(cancel);
  m.btns.appendChild(ok);
  // Die einzige Einwilligung vor einem Eingriff: Titel und „Was passiert“ stehen beim Öffnen
  // im Bild, der Fokus liegt trotzdem auf „Jetzt ausführen“ (die Knopfzeile klebt unten).
  // Bei Stufe 3 liegt er auf dem Kontrollkästchen: der gesperrte Knopf nimmt keinen Fokus,
  // und die Einwilligung ist hier das Häkchen, nicht der Knopf.
  if(stufe3) kasten.focus({preventScroll:true});
  else ok.focus({preventScroll:true});
  m.box.scrollTop = 0;
  return ok;
}

/* Parameter des Plans als Fachzeile („adapter=8“); leer, wenn es keine gibt. */
function parameterText(p){
  if(!p || typeof p !== 'object') return '';
  const teile = Object.keys(p).map(k => k + '=' + p[k]);
  return teile.length ? ' · ' + teile.join(' ') : '';
}

/* =====================================================================
   Meldungen
   ===================================================================== */
function toast(title, msg, kind){
  const t = el('div','toast ' + (kind || 'good'));
  t.innerHTML =
    '<span class="toast-ico">' + svg(kind === 'bad' ? 'xcirc' : (kind === 'warn' ? 'alert' : 'check')) + '</span>' +
    '<span><span class="toast-t">' + esc(title) + '</span>' +
    '<span class="toast-m">' + esc(msg) + '</span></span>';
  t.onclick = () => t.remove();
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), 6000);
}

/* Zwischenstand als Zeile „… läuft …“: die Auslassungspunkte kommen nur an einen Text ohne
   Schlusszeichen. Der Host schickt beides: „Ereignisse werden gelesen“ (ohne) und
   „Windows fragt gleich nach Administratorrechten.“ (mit Punkt); aus dem zweiten wurde
   sonst „…rechten. …“. */
function laufText(text){
  const t = String(text == null ? '' : text).trim();
  return /[.!?…]$/.test(t) ? t : t + ' …';
}

function appendLine(text, kind){
  const box = $('#console-body');
  const ln = el('div','ln ' + (kind || 'norm'));
  ln.textContent = text;
  box.appendChild(ln);
  box.scrollTop = box.scrollHeight;
  while(box.childNodes.length > 2000) box.removeChild(box.firstChild);
}

/* =====================================================================
   Nachrichten vom Host
   ===================================================================== */
function onHost(m){
  switch(m.type){
    case 'catalog':
      S.catalog = m;
      S.version = m.version || '';
      // v8.2: der Maßnahmenkatalog des Kerns, je Kennung Titel, Art und Marken. Er beschriftet
      // die Knöpfe der Befundkarten; ohne ihn gibt es keine Knöpfe (siehe massnahmenKnoepfe).
      S.massnahmen = {};
      (Array.isArray(m.massnahmen) ? m.massnahmen : []).forEach(x => { if(x && x.kennung) S.massnahmen[x.kennung] = x; });
      // Belegaufnahme: gewuenschte Ansicht direkt oeffnen
      ['tools','history','restore','schedule','autostart','apps','power','settings','storage','registry']
        .forEach(k => { if(HASH.indexOf(k) >= 0) go(k); });
      // „techniker“ allein zeigt den leeren Stand („Erst prüfen …“); mit „check“ öffnet der
      // flowResult-Zweig die Ansicht erst nach der Prüfung (--view check,techniker).
      if(HASH.indexOf('techniker') >= 0 && HASH.indexOf('check') < 0) go('techniker');
      // Belegaufnahmen von 8.5: hilfe, hilfe:<thema>, schutz.
      if(HASH.indexOf('schutz') >= 0) go('schutz');
      if(HASH.some(h => h.indexOf('hilfe') === 0)) go('hilfe');
      HASH.filter(h => h.indexOf('hilfe:') === 0).slice(0, 1).forEach(h => hilfeThemaOeffnen(h.slice(6)));
      // Nur fuer Belegaufnahmen (der Host meldet shot = true nur im --shot-Modus): die
      // Pruefung von selbst starten. Der Adresszusatz kommt ausschliesslich ueber --view.
      S.shot = !!m.shot;
      if(S.shot){
        if(HASH.indexOf('check') >= 0) startFlow('check');
        else if(HASH.indexOf('deep') >= 0) startFlow('deep');   // Tiefenprüfung, nur lesend
        else if(HASH.indexOf('fix') >= 0) startFlow('fix');     // ohne Dateibefund lehnt der Host ab
      }
      break;

    case 'admin':
      // on = Host erhöht gestartet; helfer = erhöhter Helfer schon verbunden; abnahme =
      // Abnahmeweg (--pipe). Der Host darf die Nachricht mehrfach schicken, etwa nach
      // dem ersten UAC-Dialog: die Startzeile wird dann an Ort und Stelle erneuert.
      S.admin = !!m.on;
      S.helfer = !!m.helfer;
      S.abnahme = !!m.abnahme;
      S.fremdesKonto = !!m.fremdesKonto;
      S.laeuftAls = m.laeuftAls || '';
      S.angemeldet = m.angemeldet || '';
      renderStart();
      break;

    case 'zoom':
      SET.zoom = m.factor || 1;
      break;

    case 'lastChecks':
      S.checks = m.checks || [];
      S.fragen = m.fragen || 0;
      S.glanceFehler = m.fehler || '';
      // adminFehlend ist hier freiwillig: fehlt das Feld, bleibt der letzte Stand stehen.
      if(m.adminFehlend != null) S.adminFehlend = Number(m.adminFehlend) || 0;
      if(S.screen === 'start') renderStart();
      break;

    case 'flowStart':
      // Ein Lauf, den der Host selbst anstößt (mode 'action' mit titel: die geplante
      // Wartung nach dem Ende der laufenden Aktion), bekommt einen frischen Ablauf-
      // Bildschirm wie ein Werkzeug; 'done' beendet ihn genauso (B29).
      if(m.mode === 'action'){
        zeigeHostAktion(m.titel || m.title || 'Geplante Wartung', m.lead, m.total);
        break;
      }
      // v8.2: Maßnahme oder Rückweg. Kein Klick hier hat den Bildschirm vorbereitet (der
      // Vorschau-Dialog schließt nur und wartet); erst diese Nachricht schaltet um, mit der
      // Überschrift des Hosts („Rückgängig: <Titel>“) und dem Balken von vorn.
      if(m.mode === 'massnahme' || m.mode === 'rueckweg' || m.mode === 'buendel'){
        zeigeAblauf(m.mode);
        if(m.titel) $('#run-title').textContent = m.titel;
        S.stepTotal = m.total || 3;
        S.steps = [];
        S.stepIndex = 0;
        renderSteps();
        // Der Host setzt seine Wahl nach jedem Lauf auf „nichts“ zurück; der Bildschirm
        // zeigt aber die gemerkte Wahl (S.post) als gewählt. Ohne diese Zeile stünde
        // „PC herunterfahren“ markiert, und nach der Maßnahme geschähe nichts (wie in
        // startFlow für den Hauptweg; hier der eine Ort für Maßnahme und Rückweg).
        send({type:'setPost', post:S.post, delay:S.delay});
        break;
      }
      // Meldet der Host einen Lauf, den kein Klick hier vorbereitet hat (der Ablauf-
      // Bildschirm ist nicht zu sehen, oder er zeigt noch das Ende des vorigen Laufs mit
      // „Zurück“), bekommt er den Bildschirm zu seinem Modus: sonst stünde die Überschrift
      // des vorigen Laufs über dem neuen Balken.
      if(m.mode && FLOW_TEXT[m.mode]){
        if(S.screen !== 'run' || $('#btn-cancel').textContent !== 'Abbrechen') zeigeAblauf(m.mode);
        else S.mode = m.mode;
      }
      S.stepTotal = m.total || 0;
      S.steps = [];
      S.stepIndex = 0;
      renderSteps();
      break;

    case 'flowStep':
      queueLoslassen();
      S.stepIndex = m.index;
      if(S.steps.length < m.index) S.steps.push(m.label);
      else S.steps[m.index - 1] = m.label;
      renderSteps();
      setBar(-1);
      $('#run-status').textContent = 'Schritt ' + m.index + ' von ' + S.stepTotal + ' · ' + m.label;
      break;

    case 'flowDetail':
      if(S.screen === 'run') $('#run-status').textContent = laufText(m.text);
      break;

    case 'flowPercent':
      setBar(m.percent);
      break;

    case 'flowResult':
      S.befunde = m.befunde || [];
      S.checks = (m.checks || []).filter(c => c.key !== 'files');
      S.fragen = m.fragen || 0;
      // Ein erhöhtes Bild bei nicht erhöhtem Host kann nur vom Helfer stammen: dann war
      // der UAC-Dialog schon, und die Startzeile darf das sagen (mode 'ergaenzt', oder
      // ein Lauf, bei dem der Helfer ohnehin verbunden war). Maßgeblich bleibt die
      // admin-Nachricht des Hosts (auch nach jedem Lauf, sobald sich der Stand ändert);
      // dies hier ist nur der frühere Zeitpunkt für denselben Satz.
      if(m.erhoeht === true && !S.admin) S.helfer = true;
      // Eine Antwort auf eine Frage liefert ein neues Ergebnis, ohne dass ein Lauf lief.
      // Der Ergebnis-Bildschirm wird dann an Ort und Stelle erneuert. 'ergaenzt' (die
      // nachgeholte erhöhte Messung) sieht aus wie 'check': dieselben Karten, dieselbe
      // Empfehlung, nur ohne die Rechte-Karte, weil adminFehlend dann 0 ist.
      renderResult(m);
      // v8.5: kam die Maßnahme aus der Hilfe oder aus „Schutz verstärken“, geht es dort weiter;
      // das frische Ergebnis liegt trotzdem bereit (S.result).
      if(m.mode === 'massnahme' || m.mode === 'rueckweg' || m.mode === 'buendel'){
        const n = m.nachweis;
        if(S.rueckkehr === 'hilfe' && S.hilfe && n){
          if(m.mode === 'massnahme') hilfeGetan(S.hilfe.nr, n);
          else { S.hilfe.stand[S.hilfe.nr] = null; toast(nachweisTitel(n, m.mode), n.satz || '', n.bestanden ? 'good' : 'warn'); }
        }
        if(S.rueckkehr === 'schutz') S.schutzMeldung = m.buendel ? buendelKarten(m.buendel) : n ? [nachweisCard(n, m.mode)] : [];
        rueckkehren();
      }
      // Nur fuer Belegaufnahmen (--view check,antwort-ja): die erste Frage mit „Ja, so
      // lassen“ beantworten, damit der Zustand „so gewollt“ ohne Klick belegt werden kann.
      if(S.shot && m.mode === 'check' && HASH.indexOf('antwort-ja') >= 0){
        const ja = $('#res-list .frage .frage-btns .btn-ghost');
        if(ja) ja.click();
      }
      // Belegaufnahme des Abhakens (--view check,abhaken): den ersten Punkt abhaken.
      if(S.shot && m.mode === 'check' && HASH.indexOf('abhaken') >= 0){
        const haken = $('#res-list .abhaken-btn');
        if(haken) haken.click();
      }
      // Belegaufnahme des Ergänzens (--view check,ergaenzen): die Rechte-Karte anklicken,
      // sobald sie da ist; über --pipe kommt dann kein Dialog, sonst der UAC-Dialog.
      if(S.shot && m.mode === 'check' && HASH.indexOf('ergaenzen') >= 0 && (m.adminFehlend|0) > 0){
        setTimeout(() => startFlow('ergaenzen'), 800);
      }
      // Belegaufnahme einer Maßnahme (--view check,massnahme:<kennung>): den ersten Knopf
      // „Beheben“ dieser Kennung drücken; im Vorschau-Dialog drückt der massnahmeVorschau-
      // Zweig dann „Jetzt ausführen“. Ohne solchen Knopf bleibt das Ergebnis stehen.
      // Mit „ergaenzen“ im Adresszusatz erst nach der erhöhten Messung (mode ergaenzt): der
      // Befund, an dem die Maßnahme hängt, braucht oft erst die Werte mit Administratorrechten.
      const ergaenzenErst = HASH.indexOf('ergaenzen') >= 0 && (m.adminFehlend|0) > 0;
      if(S.shot && ((m.mode === 'check' && !ergaenzenErst) || m.mode === 'ergaenzt')){
        const wunsch = HASH.find(h => h.indexOf('massnahme:') === 0);
        const knopf = wunsch ? massnahmeKnopf(wunsch.slice('massnahme:'.length), null) : null;
        if(knopf){ S.shotAusfuehren = true; setTimeout(() => knopf.click(), 800); }
      }
      // Belegaufnahme des Rückwegs (…,rueckweg): „Rückgängig“ auf der Nachweiskarte und die
      // Nachfrage bestätigen; ohne Sicherung gibt es den Knopf nicht, dann bleibt es beim Ergebnis.
      if(S.shot && m.mode === 'massnahme' && HASH.indexOf('rueckweg') >= 0){
        const zurueck = $('#res-list .nachweis button[data-rueckweg]');
        if(zurueck) setTimeout(() => {
          zurueck.click();
          setTimeout(() => { const ok = $('.modal .modal-btns .btn-primary'); if(ok) ok.click(); }, 800);
        }, 800);
      }
      // Belegaufnahme der Auswahl „Mehreres auf einmal beheben“ (--view check,buendel).
      if(S.shot && HASH.indexOf('buendel') >= 0 && $('#btn-buendel')) setTimeout(() => $('#btn-buendel').click(), 800);
      // Belegaufnahme der Techniker-Ansicht (--view check,techniker): nach der Prüfung die
      // Ansicht öffnen; der Host antwortet mit techniker {…} zu genau diesem Ergebnis.
      if(S.shot && m.mode === 'check' && HASH.indexOf('techniker') >= 0){
        setTimeout(() => go('techniker'), 800);
      }
      // Belegaufnahme des unteren Teils (Karte „so gewollt“, Gruppen, Empfehlung).
      if(S.shot && HASH.indexOf('unten') >= 0) requestAnimationFrame(() => { $('#s-result').scrollTop = 1e6; });
      break;

    /* Reihenfolge in den vier Zweigen darunter: ERST der Bildschirm, DANN der Dialog.
       Andersherum setzte show() den Fokus auf die Überschrift des neuen Bildschirms, also
       hinter das Overlay: Tab wanderte auf „PC jetzt prüfen“, Enter startete erneut, der
       Dialog blieb stehen und ließ sich nur noch mit Escape schließen (B22). */
    case 'flowCancelled':
      // Vom Ergebnis aus gestartet (Ergänzen, Tiefenprüfung, Reparatur, Maßnahme)? Dann
      // zurück dorthin, das Ergebnis samt seiner Schaltflächen bleibt gültig (B24).
      zumErgebnisOderStart();
      resKnoepfeFrei();
      subKnoepfeFrei();
      // Eine Maßnahme oder ein Rückweg kann schon geschrieben haben, bevor der Abbruch
      // ankam (der Helfer bringt den laufenden Schritt zu Ende); „nichts passiert“ wäre
      // dann eine Behauptung ohne Beleg. Der Host sagt in Konsole und Verlauf, was blieb.
      toast('Abgebrochen', (S.mode === 'massnahme' || S.mode === 'rueckweg' || S.mode === 'buendel')
        ? 'Der Vorgang wurde angehalten. Was bis dahin geändert wurde, bleibt so; der Verlauf zeigt, ob eine Sicherung angelegt wurde.'
        : 'Der Vorgang wurde beendet. Ihrem PC ist nichts passiert.', 'warn');
      break;

    case 'flowError':
      // Eine abgelehnte Antwort auf eine Frage („ließ sich nicht speichern“, oder der Host
      // war beschäftigt) kommt auf dem Ergebnis-Bildschirm an: dort bleiben, und die
      // Knöpfe der Frage wieder freigeben, sonst wären sie bis zur nächsten Prüfung tot (B21).
      // Dasselbe für „Beheben“ und „Rückgängig“ (v8.2): der Host lehnt eine Maßnahme mit
      // flowError ab, ohne dass ein Lauf begann; der wartende Knopf bekommt seinen Text zurück.
      if(S.screen === 'result') frageKnoepfeFrei();
      resKnoepfeFrei();
      // „Rückgängig“ aus dem Verlauf wartet in der Nebenansicht; dort bleibt der Nutzer,
      // die Liste ist noch gültig.
      if(S.screen === 'sub') subKnoepfeFrei();
      // Abgelehnter UAC-Dialog: kein Fehler des PCs und kein Dialog obendrauf (Entwurf
      // Abschnitt 9: „ohne Modal“). Eine Meldung am Rand, und zurück zum Ergebnis, falls
      // eines da ist: dort steht die Schaltfläche für den nächsten Versuch. Das Feld
      // abgelehnt ist der Vertrag (Abschnitt 13); der Satzanfang bleibt als Rückfall für
      // einen Host, der das Feld noch nicht schickt.
      if(m.abgelehnt === true || /^Ohne Administratorrechte/.test(m.message || '')){
        if(S.screen !== 'sub' && !rueckkehren()){ if(S.result) show('result'); else go('start'); }
        toast('Nicht gestartet', m.message, 'warn');
        break;
      }
      // Sonst: das Ergebnis behalten, von dem aus der Lauf gestartet wurde (Helfer meldet
      // sich nicht binnen 60 s, „bleibt gültig, jederzeit erneut versuchen“, B24); ohne
      // solches Ergebnis zum Anfang. Auf dem Ergebnis-Bildschirm und in einer Nebenansicht
      // wird nicht gewechselt.
      if(S.screen !== 'result' && S.screen !== 'sub') zumErgebnisOderStart();
      infoModal('Das hat nicht geklappt', m.message, 'warn');
      break;

    case 'flowBusy':
      // Der Host hat den Start abgelehnt, weil schon etwas anderes läuft. Ohne diese
      // Antwort blieb die Oberfläche auf dem Ablauf-Bildschirm hängen, den startFlow()
      // bereits angezeigt hatte - mit einem Balken, der nie wieder etwas tat.
      // Zurück dorthin, wo der Klick herkam. Vorher ging es immer zum Start: ein Werkzeug
      // aus dem Werkzeugkasten landete auf der Startseite, und ein Sicherungspunkt aus der
      // Nebenansicht riss den Nutzer aus der Liste, in der er gerade stand.
      S.queueLaeuft = false;   // eine abgelehnte Liste bleibt vorgemerkt
      if(S.screen === 'run'){
        if(S.mode === 'action') go(S.herkunft === 'hilfe-weiter' ? S.herkunft : 'tools');
        else if(S.result && S.mode !== 'check') show('result');
        else go('start');
      }
      // Ergebnis-Bildschirm: die Antwort auf eine Frage wurde abgewiesen (geplante Wartung
      // läuft gerade). Die Knöpfe kommen frei, das Ergebnis bleibt stehen (B21); ebenso
      // „Beheben“ und „Rückgängig“ (v8.2).
      if(S.screen === 'result') frageKnoepfeFrei();
      resKnoepfeFrei();
      // Nebenansichten (Sicherungspunkt, Apps, Zeitplan) haben keinen Ablauf-Bildschirm
      // gezeigt: dort bleibt alles stehen; nur die wartenden Knöpfe kommen frei, denn ein
      // 'done' kommt für einen abgelehnten Start nicht (B26).
      subKnoepfeFrei();
      umstellenFrei();
      // Der Satz nennt, was läuft (aus m.message), mehr nicht: die „Technischen Details“
      // gibt es nur auf dem Ablauf-Bildschirm, und den hat die Oberfläche eben verlassen.
      infoModal('Das geht gerade noch nicht',
        m.message + '\n\nBitte warten Sie, bis das fertig ist, und starten Sie es dann erneut.', 'warn');
      break;

    case 'flowNichts':
      // Grundsatz 4: keine Reparatur ohne Befund. Der Host hat „Beheben“ abgelehnt, weil
      // die Tiefenprüfung nichts gefunden hat (oder noch nicht lief). Zurück dorthin,
      // wo der Nutzer herkam.
      if(S.result) show('result'); else go('start');
      resKnoepfeFrei();
      infoModal('Es gibt nichts zu beheben', m.message, '');
      break;

    case 'flowIdle':
      // „Abbrechen“ auf einem Bildschirm, hinter dem gar nichts mehr lief: dieselbe Regel
      // wie beim Abbruch, das Ergebnis bleibt, falls der Lauf von dort kam.
      zumErgebnisOderStart();
      resKnoepfeFrei();
      break;

    // --- Maßnahmen (v8.2, Vertrag M3 §9) ---
    case 'massnahmeVorschau': {
      // Die Antwort auf „Beheben“: die wartenden Knöpfe kommen frei, dann der Dialog. Nur
      // auf dem Ergebnis-Bildschirm, zu dem der Klick gehört; wer ihn inzwischen verlassen
      // hat, sieht keinen Dialog über einer fremden Ansicht (erst Bildschirm, dann Dialog).
      resKnoepfeFrei();
      if(S.screen !== 'result' && !(S.screen === 'sub' && rueckkehrZu(m.schluessel) === S.sub)) break;
      const ok = vorschauModal(m);
      // Belegaufnahme (--view check,massnahme:<kennung>): „Jetzt ausführen“ drücken. Bei
      // Stufe 3 vorher das Kontrollkästchen setzen (mit change-Ereignis, das den Knopf
      // freigibt), sonst bliebe der Klick an der Sperre hängen (Vertrag M4 §7).
      if(S.shot && S.shotAusfuehren){
        S.shotAusfuehren = false;
        if(ok) setTimeout(() => {
          const kasten = document.querySelector('.modal input[data-verlust]');
          if(kasten && !kasten.checked){ kasten.checked = true; kasten.dispatchEvent(new Event('change')); }
          ok.click();
        }, 800);
      }
      break;
    }

    // --- Hilfe, Schutz, Bündel (v8.5, host/HilfeFlow.cs) ---
    case 'hilfeThemen':
      S.hilfeThemen = m.themen || [];
      if(S.sub === 'hilfe' && S.screen === 'sub' && !S.hilfe) renderHilfeThemen();
      break;
    case 'hilfe':
      // Wer die Ansicht inzwischen verlassen hat, wird nicht zurückgeholt.
      if(S.sub !== 'hilfe' || S.screen !== 'sub') break;
      S.hilfe = { thema:m.thema, schritte:m.schritte || [], nr:0, stand:(m.schritte || []).map(() => null), ende:null };
      hilfeZeigen();
      break;
    case 'schutz':
      if(S.sub === 'schutz' && S.screen === 'sub') renderSchutz(m);
      break;
    case 'buendelVorschau':
      if(S.screen !== 'result') break;
      if(!(m.posten || []).length) infoModal('Hier gibt es nichts gemeinsam zu beheben', 'Die Punkte brauchen jeweils eine eigene Entscheidung; die Knöpfe stehen an den Karten.', '');
      else buendelModal('Was soll behoben werden?', m.posten, null);
      break;

    // --- Für den Techniker (v8.3, Vertrag M4 §4, §7) ---
    case 'techniker':
      // Nur in der Ansicht selbst; ein verspätetes Bild schreibt sonst in eine fremde Liste.
      if(S.sub === 'techniker' && S.screen === 'sub') renderTechniker(m);
      break;
    case 'technikerText':
      subKnoepfeFrei();
      technikerKopieren(m.text);
      break;
    case 'technikerGespeichert':
      // Der Host schickt neben ok und pfad den grund (nicht ok; abgelehnt = Dialog geschlossen)
      // und einen hinweis (ok, aber N Stellen blieben unredigiert); beide stehen wörtlich da.
      subKnoepfeFrei();
      if(m.ok === true) toast('Gespeichert', 'Das Systembild liegt unter ' + (m.pfad || 'dem gewählten Pfad') +
        (m.hinweis ? '. ' + m.hinweis : ' (redigiert wie bei --aufzeichnen).'), m.hinweis ? 'warn' : 'good');
      else toast('Nicht gespeichert', m.grund || (m.pfad
        ? 'Die Datei ' + m.pfad + ' ließ sich nicht schreiben; die Tabellen hier bleiben stehen.'
        : 'Es wurde keine Datei gewählt; die Tabellen hier bleiben stehen.'), 'warn');
      break;

    case 'freigaben':
      // Antwort auf freigabenSetzen: die Schalter zeigen den gespeicherten Stand, nicht
      // den geklickten; bei ok = false stehen sie wieder so, wie es in der Datei steht.
      freigabenAnzeigen(Array.isArray(m.freigaben) ? m.freigaben : []);
      if(m.ok === true) toast('Gespeichert', 'Die Freigaben gelten ab der nächsten geplanten Wartung.', 'good');
      else toast('Nicht gespeichert', 'Die Freigaben ließen sich nicht schreiben; die Schalter zeigen den gespeicherten Stand.', 'bad');
      break;

    // --- Einzelaktionen aus dem Werkzeugkasten ---
    case 'log':
      appendLine(m.text, m.kind);
      break;

    case 'progress':
      setBar(m.percent);
      break;

    case 'state':
      // Gleiche Begründung wie bei 'done': maßgeblich ist der sichtbare Bildschirm,
      // nicht der Modus.
      if(m.running) queueLoslassen();
      if(!m.running && S.screen === 'run'){ S.stepIndex = (S.steps.length || 1) + 1; renderSteps(); }
      break;

    case 'done':
      // Dieser Zweig hing früher an S.mode === 'action'. Startet der Host einen Lauf von
      // sich aus (geplante Wartung aus dem Zeitplan), steht S.mode aber noch auf 'check'
      // oder 'fix' - die Fertigmeldung lief damit ins Leere, und der Ablauf-Bildschirm
      // blieb für immer stehen, während im Protokollfenster darunter schon „Fertig in
      // 615,3s“ stand. Genau das ist am 22.08.2026 passiert. Maßgeblich ist deshalb, ob
      // der Ablauf-Bildschirm sichtbar ist, nicht wer den Lauf gestartet hat.
      if(S.screen === 'run'){
        S.stepIndex = (S.steps.length || 1) + 1;
        renderSteps();
        setBar(100);
        $('#run-status').textContent = m.message;
        $('#run-foot').innerHTML = svg(m.kind === 'good' ? 'check' : 'alert') + '<span>' + esc(m.message) + '</span>';
        // Ein Lauf aus dem Werkzeugkasten führt dorthin zurück; ein Lauf, den der Host
        // gestartet hat, dorthin, wo der Nutzer vorher stand (S.herkunft); alles andere zum Start.
        const ziel = S.mode === 'action' ? (S.herkunft || 'tools') : 'start';
        // Ein Werkzeug aus der Hilfe zählt als getaner Schritt; „Zurück“ führt zur Frage danach.
        if(ziel === 'hilfe-weiter' && S.hilfe) hilfeGetan(S.hilfe.nr, null);
        $('#btn-cancel').textContent = 'Zurück';
        $('#btn-cancel').onclick = () => {
          $('#btn-cancel').textContent = 'Abbrechen';
          $('#btn-cancel').onclick = cancelClick;
          zurueckNach(ziel);
        };
      }
      // In einer Nebenansicht (Sicherungspunkt, Apps, Zeitplan) ist die Meldung am Rand die
      // einzige sichtbare Antwort auf den Klick; sie hängt dort nicht am Schalter für die
      // Windows-Mitteilung (B26). Die Liste selbst schickt der Host nach 'done' neu.
      if(SET.notify || S.screen === 'sub') toast(m.title, m.message, m.kind);
      queueLoslassen();
      subKnoepfeFrei();  // wartende Knöpfe der Nebenansichten (B26)
      umstellenFrei();   // Selbststart-Umstellung lief ohne Ablauf-Bildschirm, siehe dort
      break;

    // --- Speicher- und Registrierungs-Suche ---
    case 'scanProgress': {
      const st = $('#scan-status');
      if(st) st.textContent = laufText(m.text);
      break;
    }

    case 'storageResult':
      if(S.sub === 'storage') renderStorage(m);
      break;

    case 'storageCleaned': {
      // Seit 8.3.1 kann ein Posten mit Grund übersprungen sein (Neustart steht aus, Windows
      // Update arbeitet): dann steht der Grund in der Zeile statt „0 Byte“.
      const zeilen = (m.posten || []).map(p => p.uebersprungen
        ? p.titel + ': nicht aufgeräumt, ' + p.uebersprungen + '.'
        : p.titel + ': ' + p.groesse).join('\n');
      const uebersprungen = (m.posten || []).some(p => p.uebersprungen);
      // Die Zusicherung „Ihre Dokumente wurden nicht angerührt“ darf NICHT fallen, wenn
      // der Papierkorb dabei war: dort liegen genau diese Dateien. Wer sich darauf
      // verlässt, sucht später gar nicht erst im Papierkorb nach.
      const korbDabei = (m.posten || []).some(p => p.schluessel === 'papierkorb');
      // Ein abgebrochener Lauf (Abbrechen auf dem Wartebildschirm) hat denselben Bericht:
      // der Helfer hält an der nächsten sicheren Stelle an und meldet, was bis dahin frei
      // wurde. Das steht dann auch so da, nicht als „Aufgeräumt“.
      const abgebrochen = m.abgebrochen === true;
      infoModal(abgebrochen ? 'Abgebrochen' : 'Aufgeräumt',
        (abgebrochen
          ? 'Das Aufräumen wurde angehalten. ' + (m.gesamtBytes > 0
              ? 'Bis dahin sind ' + m.gesamt + ' frei geworden.\n\n' + zeilen
              : 'Bis dahin ist nichts frei geworden.' + (zeilen ? '\n\n' + zeilen : ''))
          : m.gesamtBytes > 0
          ? 'Es sind ' + m.gesamt + ' frei geworden.\n\n' + zeilen
          : uebersprungen
          ? 'Es ist nichts frei geworden. Was übersprungen wurde, steht mit Grund darunter; ' +
            'nach einem Neustart lässt es sich aufräumen.\n\n' + zeilen
          : 'Es ist nichts frei geworden. Vermutlich waren die Dateien gerade in Benutzung; ' +
            'nach einem Neustart klappt es meist.\n\n' + zeilen) +
        (korbDabei
          ? '\n\nDer Papierkorb wurde geleert. Was darin lag, lässt sich nicht mehr ' +
            'zurückholen. Ihre übrigen Dokumente, Fotos und Programme wurden nicht angerührt.'
          : '\n\nIhre Dokumente, Fotos und Programme wurden nicht angerührt.'),
        abgebrochen ? 'warn' : '');
      break;
    }

    case 'registryResult':
      if(S.sub === 'registry') renderRegistry(m);
      break;

    case 'registryCleaned': {
      // Der Helfer weiß, warum es keinen neuen Sicherungspunkt gab (24-Stunden-Drossel von
      // Windows, Systemschutz aus, nicht lesbar) und schickt den Satz wörtlich mit
      // (sicherungspunktSatz, ohne Schlusspunkt). Die Vermutung „Systemschutz ausgeschaltet“
      // steht nur noch da, wenn der Satz fehlt.
      const punktSatz = String(m.sicherungspunktSatz || '').trim().replace(/\.$/, '');
      const punktNr = (punktSatz.match(/Nr\. (\d+)/) || [])[1];
      // „trotzdem geschrieben“ nur, wenn es die Sicherungsdatei wirklich gibt; ohne sie
      // wurde nichts verändert, das steht weiter unten.
      const trotzdem = m.sicherung ? ' Die Sicherungsdatei unten wurde trotzdem geschrieben.' : '';
      const punktText = m.sicherungspunkt
        ? 'Vorher wurde ein Sicherungspunkt von Windows angelegt' + (punktNr ? ' (Nr. ' + punktNr + ')' : '') + '.\n\n'
        : (punktSatz
            ? punktSatz + '.' + trotzdem + '\n\n'
            : 'Ein Sicherungspunkt ließ sich nicht anlegen (vermutlich ist der Systemschutz ' +
              'ausgeschaltet).' + trotzdem + '\n\n');
      const dlg = buildModal({
        title: m.entfernt === 0 ? 'Es wurde nichts entfernt'
             : m.entfernt === 1 ? 'Ein Eintrag wurde entfernt'
                                : m.entfernt + ' Einträge wurden entfernt',
        body: (m.fehlgeschlagen > 0
                ? m.fehlgeschlagen + ' Eintrag/Einträge ließen sich nicht entfernen und wurden ' +
                  'unverändert gelassen.\n\n' : '') +
              punktText +
              (m.sicherung
                ? 'Die Sicherung liegt hier:\n' + m.sicherung + '\n\nEin Doppelklick auf diese ' +
                  'Datei holt die Einträge zurück.'
                : 'Es wurde nichts verändert.'),
        icon: 'save' });
      const zu = el('button','btn btn-ghost','Schließen');
      zu.onclick = dlg.close;
      dlg.btns.appendChild(zu);
      if(m.sicherung){
        const auf = el('button','btn btn-primary btn-md','Sicherung anzeigen');
        auf.onclick = () => { dlg.close(); send({type:'openRegBackup'}); };
        dlg.btns.appendChild(auf);
        auf.focus({preventScroll:true});
      } else zu.focus({preventScroll:true});
      break;
    }

    case 'scanError': {
      // Aufräumen oder Entfernen kam nicht zustande (UAC-Dialog abgelehnt, Helfer beschäftigt
      // oder nicht gestartet): nichts lief, das Suchergebnis gilt weiter, der Host hält es
      // ebenfalls. Deshalb kommt die Liste mit der Auswahl zurück, damit der nächste Versuch
      // ein Klick ist und keine neue Suche (auf einem vollen Laufwerk Minuten). Vorher leerte
      // der Fehlerzweig die Liste, obwohl sich nichts verändert hatte (B25). Nur wenn die
      // Suche selbst gescheitert ist (S.storage bzw. S.registry seit openSub null), gibt es
      // wirklich kein Ergebnis.
      const welche = m.scan || S.sub;
      const alt = welche === 'registry' ? S.registry : (welche === 'storage' ? S.storage : null);
      const abgelehnt = m.abgelehnt === true || /^Ohne Administratorrechte/.test(m.message || '');
      if(S.screen === 'sub' && S.sub === welche && $('#scan-status')){
        if(alt && welche === 'registry') renderRegistry(alt);
        else if(alt && welche === 'storage') renderStorage(alt);
        else $('#sub-body').innerHTML = '<div class="empty">Es liegt kein Ergebnis vor.</div>';
      }
      // Abgelehnter Dialog: kein Fehler des PCs, Meldung am Rand statt Dialog (Entwurf
      // Abschnitt 13). Das Feld abgelehnt ist der Vertrag, der Satzanfang der Rückfall.
      if(abgelehnt) toast('Nicht gestartet', m.message, 'warn');
      else infoModal('Das hat nicht geklappt', m.message, 'warn');
      break;
    }

    // --- Nebenansichten ---
    case 'history':      renderHistory(m.items); break;
    case 'restorePoints':renderRestore(m.items); break;
    case 'powerPlans':   renderPower(m.items); break;
    case 'bloatPackages':renderApps(m.items); break;
    case 'autostart':
      renderAutostart(m.items);
      if(m.fehlgeschlagen) toast('Ließ sich nicht umstellen',
        'Windows hat die Änderung nicht angenommen. Der Schalter steht wieder so, wie es ' +
        'wirklich ist.', 'bad');
      break;
    case 'selfstart': {
      const warVeraltet = S.selfStartVeraltet;
      S.selfStart = !!m.on;
      // veraltet = die Aufgabe startet noch mit höchsten Rechten (Bestand aus 8.0); der
      // nicht erhöhte Host kann sie weder löschen noch ersetzen, nur der Helfer.
      S.selfStartVeraltet = !!m.veraltet;
      // hinweis 'erhoeht' (Entwurf Abschnitt 14): der Host läuft selbst erhöht und legt
      // deshalb keine Aufgabe an; sie würde bei jedem Anmelden nach Rechten fragen.
      const erhoeht = m.hinweis === 'erhoeht' || S.admin;
      { const i = $('#as-self'); if(i) i.checked = S.selfStart; }
      { const alt = $('#as-alt'); if(alt) alt.hidden = !S.selfStartVeraltet; }
      { const eh = $('#as-erhoeht'); if(eh) eh.hidden = !erhoeht; }
      umstellenFrei();
      if(m.changed === true && warVeraltet && !S.selfStartVeraltet && S.selfStart)
        toast('Umgestellt', 'Die Selbststart-Aufgabe läuft jetzt ohne Administratorrechte.', 'good');
      else if(m.changed === true) toast(S.selfStart ? 'Eingerichtet' : 'Entfernt',
        S.selfStart ? 'Windows-Wartung startet künftig mit dem PC.' : 'Windows-Wartung startet nicht mehr automatisch.', 'good');
      if(m.changed === false){
        // Vier Gründe, vier Sätze. Der Rat „Nutzen Sie „Umstellen““ steht nur dann, wenn
        // der Nutzer diesen Knopf NICHT gerade gedrückt hat: nach einer abgelehnten
        // Umstellung (warVeraltet) zeigte er sonst auf den eben verneinten Weg (B27).
        let satz;
        if(erhoeht) satz = 'Bitte das Programm normal (ohne Administratorrechte) starten, um den Selbststart zu ändern.';
        else if(warVeraltet) satz = 'Die Umstellung wurde nicht durchgeführt; die Aufgabe startet weiter mit ' +
                                    'Administratorrechten. Sie können „Umstellen“ erneut versuchen.';
        else if(S.selfStartVeraltet) satz = 'Die Selbststart-Aufgabe lässt sich nur mit Administratorrechten ändern. Nutzen Sie „Umstellen“.';
        else satz = 'Der Eintrag ließ sich nicht anpassen.';
        toast('Nicht geändert', satz, 'bad');
      }
      break;
    }
    case 'schedule':     renderSchedule(m); break;

    // --- Update ---
    /* „Jetzt aktualisieren“ ist vom Klick bis zum Ende des Updates gesperrt: ein zweiter
       Klick startete im Host einen zweiten Download in denselben Arbeitsordner (B28). Frei
       wird der Knopf mit jeder update-Nachricht (der Host schickt sie erneut, wenn das
       Update warten muss oder der UAC-Dialog verneint wurde) und mit updateError. */
    case 'update':
      S.updateVersion = m.version || '';
      $('#ub-text').textContent = 'Es gibt eine neue Fassung (' + S.updateVersion + ').';
      $('#ub-get').disabled = false;
      $('#update-bar').classList.add('show');
      break;
    case 'updateProgress':
      $('#ub-get').disabled = true;
      $('#ub-text').textContent = m.percent >= 0
        ? 'Neue Fassung wird geladen … ' + m.percent + ' %'
        : 'Neue Fassung wird geladen …';
      break;
    case 'updateStatus':
      // v8.3 (Vertrag M4 §4, §7): das ZIP-Update läuft als Plan update.anwenden über den
      // erhöhten Helfer. 'admin' schickt der Host, wenn er den Helfer verbindet und den Plan
      // übergibt (der UAC-Dialog kommt nur, wenn der Helfer in dieser Sitzung noch nicht
      // verbunden war); 'restart' nach Exit 0, unmittelbar vor dem Neustart des Programms.
      // 'extract' gibt es seit 8.3 nicht mehr; ein älterer Host bekommt einen ehrlichen Satz.
      $('#ub-get').disabled = true;
      $('#ub-text').textContent = m.phase === 'extract' ? 'Das Paket wird vorbereitet …'
        : m.phase === 'admin' ? 'Der Helfer prüft Prüfsumme, Signatur und Inhalt und tauscht die Dateien …'
        : (m.phase === 'restart' ? 'Das Programm startet gleich neu …' : 'Wird geladen …');
      break;
    case 'updateError': {
      $('#ub-get').disabled = false;
      // Verneinter UAC-Dialog: kein Fehler, kein Dialog, kein Rat zum Herunterladen von
      // Hand. Die Leiste bleibt stehen, der zweite Klick ist der Weg (Entwurf Abschnitt 14).
      // Das Feld abgelehnt ist der Vertrag, der Satzanfang der Rückfall.
      const leisteZurueck = () => {
        $('#ub-text').textContent = 'Es gibt eine neue Fassung' + (S.updateVersion ? ' (' + S.updateVersion + ')' : '') + '.';
        $('#update-bar').classList.add('show');
      };
      if(m.abgelehnt === true || /^Ohne Administratorrechte/.test(m.message || '')){
        leisteZurueck();
        toast('Nicht installiert', /erneut versuchen/.test(m.message || '')
          ? m.message : m.message + ' Sie können es erneut versuchen.', 'warn');
        break;
      }
      // v8.3 (Vertrag M4 §10.4): meldet der Helfer ein Problem (Exit 1: Prüfsumme, Herausgeber,
      // fremde Datei im Paket, Tausch zurückgerollt), schickt der Host dessen letzte Zeile als
      // message; sie steht wörtlich im Dialog. Die Leiste kommt zurück: nichts wurde geändert,
      // der zweite Klick ist ein neuer Versuch, der Browser der Weg von Hand.
      leisteZurueck();
      const dlg = buildModal({
        title: 'Die Aktualisierung hat nicht geklappt',
        body: m.message + '\n\nNichts wurde getauscht, das Programm läuft in der bisherigen Fassung weiter. ' +
              'Sie können es über die Leiste unten erneut versuchen oder die neue Fassung im Browser ' +
              'herunterladen und von Hand installieren.',
        icon: 'alert', tone: 'warn' });
      const zu = el('button','btn btn-ghost','Schließen');
      zu.onclick = dlg.close;
      const br = el('button','btn btn-primary btn-md','Im Browser öffnen');
      br.onclick = () => { dlg.close(); send({type:'openUpdate'}); };
      dlg.btns.appendChild(zu);
      dlg.btns.appendChild(br);
      br.focus({preventScroll:true});
      break;
    }
    case 'updated':
      toast('Aktualisiert', 'Das Programm läuft jetzt in der Fassung ' + m.version + '.', 'good');
      break;

    case 'updateFailedSilently':
      // Ohne diese Meldung wäre für den Nutzer nach dem Klick auf „Jetzt aktualisieren“
      // einfach nichts passiert, und er hätte keine Ahnung, warum.
      infoModal('Die Aktualisierung wurde rückgängig gemacht',
        'Beim Austauschen der Programmdateien ist etwas schiefgegangen, deshalb haben wir ' +
        'die bisherige Fassung wiederhergestellt. Ihr PC hat davon keinen Schaden genommen ' +
        'und das Programm läuft normal weiter.\n\n' +
        'Sie können es später noch einmal versuchen. Klappt es wieder nicht, laden Sie die ' +
        'Fassung ' + m.version + ' am besten von Hand herunter.', 'warn');
      break;

    case 'shutdownScheduled':
      $('#sb-text').textContent = 'Der PC wird in ' + dauer(m.delay) + ' ' +
        (m.mode === 'restart' ? 'neu gestartet' : 'heruntergefahren') + '.';
      $('#shutdown-bar').classList.add('show','alarm');
      break;
    case 'shutdownCancelled':
      $('#shutdown-bar').classList.remove('show','alarm');
      toast('Abgebrochen', 'Der PC bleibt an.', 'good');
      break;
  }
}

/* ---------- Nebenansichten rendern ---------- */
function renderHistory(items){
  const b = $('#sub-body');
  if(!items || !items.length){
    b.innerHTML = '<div class="empty">Hier ist noch nichts eingetragen.<br>' +
      'Sobald Sie eine Prüfung oder ein Werkzeug starten, erscheint es hier.</div>';
    return;
  }
  const words = { good:'Erfolgreich', bad:'Fehlgeschlagen', warn:'Mit Hinweisen' };
  let h = '<div class="panel"><div class="panel-h" style="display:flex;align-items:center;' +
    'justify-content:space-between;gap:12px"><span><span class="panel-t">' + items.length +
    (items.length === 1 ? ' Eintrag' : ' Einträge') + '</span></span>' +
    '<button class="link danger" id="hist-clear">Verlauf leeren</button></div><div class="panel-b">';
  items.forEach(it => {
    const k = ['good','bad','warn'].indexOf(it.kind) >= 0 ? it.kind : 'unknown';
    // v8.2: ein Eintrag mit Sicherung (der Host schickt sie nur, solange die Datei noch
    // unter sicherungen\massnahmen liegt) bietet „Rückgängig“ auf demselben Weg wie die
    // Nachweiskarte; der Dateiname reist im Datenfeld, nicht im Text. Mehrere Einträge
    // tragen denselben Knopftext, deshalb nennt der Name für Vorlesehilfen Maßnahme und Zeit.
    const hinTitel = it.sicherungTitel || String(it.action || '').replace(/^Maßnahme: /, '');
    h += '<div class="row"><span class="dot ' + (k === 'good' ? 'ok' : (k === 'bad' ? 'bad' : 'warn')) + '"></span>' +
      '<span class="row-b"><span class="row-t">' + esc(it.action) + '</span>' +
      '<span class="row-s">' + esc(words[k] || 'Ausgeführt') + (it.message ? ' · ' + esc(it.message) : '') + '</span></span>' +
      (it.sicherung
        ? '<button class="btn btn-ghost" type="button" data-rueckweg="' + esc(it.sicherung) + '" data-titel="' +
          esc(hinTitel) + '" aria-label="' + esc('Rückgängig: ' + hinTitel + (it.time ? ' vom ' + it.time : '')) + '">Rückgängig</button>'
        : '') +
      '<span class="row-m">' + esc(it.time || '') + '</span></div>';
  });
  h += '</div></div>';
  b.innerHTML = h;
  $('#hist-clear').onclick = () => confirmModal('Verlauf leeren?',
    'Alle Einträge werden endgültig gelöscht. Auf Ihren PC hat das keine Auswirkung.',
    'Leeren', () => send({type:'historyClear'}));
  b.querySelectorAll('[data-rueckweg]').forEach(btn => {
    btn.onclick = () => rueckwegFragen(btn, btn.dataset.rueckweg, btn.dataset.titel);
  });
}

/* Knöpfe der Nebenansichten, die einen Plan über den Helfer starten (Sicherungspunkt,
   Zurücksetzen, Apps entfernen, Zeitplan): vom Klick bis zur Antwort des Hosts gesperrt,
   mit Zwischentext. Ein zweiter Klick startete sonst einen zweiten Plan, den der Host als
   „läuft schon“ abweist (flowBusy-Dialog). Frei werden sie mit 'done' (Ende des Laufs),
   'flowBusy' (Start abgewiesen, kein 'done' folgt) oder wenn die Liste neu gezeichnet wird
   (der Host schickt sie nach 'done' erneut) (B26).
   Gemerkt wird der Inhalt, nicht der Text: ein Stufe-3-Knopf trägt das Symbol alert vor
   dem Titel (Vertrag M4 §10.4), und textContent sieht vom svg nichts; nach dem ersten
   Abbruch in der Vorschau stand der Knopf sonst wie einer der Stufe 2 da. Der Inhalt ist
   eigener, beim Bauen schon über esc() und svg() gesetzter Text, nie Host-Text. */
function knopfWartet(btn, text){
  if(!btn || btn.disabled) return;
  btn.dataset.wartetInhalt = btn.innerHTML;
  // Ein eigener Name für Vorlesehilfen („Rückgängig: …“) ruht, solange der Zwischentext
  // steht; sonst hieße der Knopf anders, als er aussieht.
  if(btn.hasAttribute('aria-label')){
    btn.dataset.wartetLabel = btn.getAttribute('aria-label');
    btn.removeAttribute('aria-label');
  }
  btn.disabled = true;
  if(text) btn.textContent = text;
}
function knopfFrei(b){
  b.disabled = false;
  b.innerHTML = b.dataset.wartetInhalt;
  delete b.dataset.wartetInhalt;
  if(b.dataset.wartetLabel){
    b.setAttribute('aria-label', b.dataset.wartetLabel);
    delete b.dataset.wartetLabel;
  }
}
function subKnoepfeFrei(){
  $$('#sub-body [data-wartet-inhalt]').forEach(knopfFrei);
}

function renderRestore(items){
  const b = $('#sub-body');
  let h = '<div class="panel"><div class="panel-h"><div class="panel-t">Neuen Sicherungspunkt anlegen</div>' +
    '<div class="panel-d">Sichert den aktuellen Zustand. Sinnvoll, bevor Sie etwas Größeres ändern. ' +
    esc(UAC_SATZ) + '</div></div>' +
    '<div class="row"><span class="row-b"><input type="text" id="rp-desc" maxlength="60" ' +
    'placeholder="Beschreibung (freiwillig)" style="width:100%" /></span>' +
    '<button class="btn btn-primary btn-md" id="rp-new">Anlegen</button></div></div>';

  if(!items || !items.length){
    h += '<div class="empty">Es sind keine Sicherungspunkte vorhanden.<br>' +
         'Möglicherweise ist der Systemschutz von Windows ausgeschaltet. Legen Sie oben einen Punkt an, um ihn einzuschalten.</div>';
  } else {
    h += '<div class="panel"><div class="panel-b">';
    items.forEach(it => {
      h += '<div class="row"><span class="row-b"><span class="row-t">' +
        esc(it.desc || 'Ohne Beschreibung') + '</span>' +
        '<span class="row-s">' + esc(it.time || '') + ' · ' + rpType(it.rtype) + '</span></span>' +
        '<button class="btn btn-ghost" data-seq="' + esc(it.seq) + '">Hierhin zurück</button></div>';
    });
    h += '</div></div>';
  }
  b.innerHTML = h;
  // Während der Punkt entsteht (oder Windows zurückgesetzt wird), wartet die ganze
  // Ansicht: der eine Knopf mit Zwischentext, die anderen nur gesperrt.
  const alleSperren = (aktiv, text) => {
    knopfWartet(aktiv, text);
    knopfWartet($('#rp-new'));
    b.querySelectorAll('[data-seq]').forEach(x => knopfWartet(x));
  };
  $('#rp-new').onclick = () => {
    const desc = ($('#rp-desc').value || '').trim();
    alleSperren($('#rp-new'), 'Wird angelegt …');
    send({type:'restoreCreate', desc:desc});
  };
  b.querySelectorAll('[data-seq]').forEach(btn => {
    btn.onclick = () => {
      const seq = parseInt(btn.dataset.seq, 10);
      confirmModal('Windows zurücksetzen?',
        'Windows wird auf diesen früheren Stand zurückgesetzt und der PC startet dabei neu.\n\n' +
        'Ihre persönlichen Dateien bleiben erhalten. Programme, Treiber und Einstellungen, die Sie ' +
        'seitdem geändert haben, gehen verloren.\n\n' + UAC_SATZ,
        'Weiter', () => zuruecksetzenModal(() => {
          alleSperren(btn, 'Wird zurückgesetzt …');
          send({type:'restoreRevert', seq:seq, bestaetigt:true});
        }), true);
    };
  });
}

/* Der Verlust-Satz des Kerns zu wiederherstellungspunkt.zurueck (Katalogeintrag aus der
   catalog-Nachricht, Feld verlust). Fehlt der Eintrag oder das Feld (Katalog einer anderen
   Fassung), steht ein fester Satz mit demselben Inhalt da; verschwiegen wird der Verlust nie. */
function zuruecksetzenVerlust(){
  const k = S.massnahmen && S.massnahmen['wiederherstellungspunkt.zurueck'];
  const v = k && typeof k.verlust === 'string' ? k.verlust.trim() : '';
  return v || 'Programme und Treiber, die nach dem gewählten Punkt installiert wurden, sind danach ' +
    'weg und müssen neu installiert werden; eigene Dateien (Dokumente, Bilder) bleiben, keine davon geht verloren.';
}

/* Letzte Nachfrage vor dem Zurücksetzen (Ansicht Sicherungspunkte). wiederherstellungspunkt.zurueck
   ist im Kern Stufe 3 (nicht umkehrbar ohne den Punkt, den Windows selbst anlegt): wie im
   vorschauModal steht der Kasten „Was verloren geht“ mit dem Satz des Kerns und dem
   Kontrollkästchen „Ich habe verstanden, was verloren geht“; „Jetzt zurücksetzen“ bleibt
   gesperrt, bis es gesetzt ist, und der Host lehnt restoreRevert ohne bestaetigt = true ab
   (Vertrag M4 §0.1, §4; Prüfung der Phase 2). onOk läuft nur mit gesetztem Kästchen. */
function zuruecksetzenModal(onOk){
  const m = buildModal({ title:'Wirklich? Letzte Nachfrage',
                         body:'Bitte speichern Sie jetzt Ihre Arbeit. Der PC startet gleich neu.',
                         icon:'alert', tone:'warn' });
  const box = el('div','modal-verlust');
  box.setAttribute('role','group');
  box.setAttribute('aria-label','Was verloren geht');
  box.innerHTML =
    '<span class="mv-ico" aria-hidden="true">' + svg('alert') + '</span>' +
    '<div class="mv-b"><div class="lead">Was verloren geht</div>' +
    '<p>' + esc(zuruecksetzenVerlust()) + '</p>' +
    '<label class="mv-check"><input type="checkbox" data-verlust="1" /> ' +
    '<span>Ich habe verstanden, was verloren geht</span></label></div>';
  const kasten = box.querySelector('input');
  m.box.insertBefore(box, m.btns);
  const cancel = el('button','btn btn-ghost','Abbrechen');
  cancel.onclick = m.close;
  const ok = el('button','btn btn-danger','Jetzt zurücksetzen');
  ok.disabled = true;
  kasten.onchange = () => { ok.disabled = !kasten.checked; };
  // Auch ein Klick, der die Sperre umgeht, startet nichts: bestaetigt gibt es nur mit Häkchen.
  ok.onclick = () => { if(!kasten.checked){ ok.disabled = true; return; } m.close(); onOk(); };
  m.btns.appendChild(cancel);
  m.btns.appendChild(ok);
  // Der Fokus liegt auf dem sicheren Weg, wie bei jeder riskanten Nachfrage (confirmModal).
  cancel.focus({preventScroll:true});
  m.box.scrollTop = 0;
}
function rpType(t){
  t = parseInt(t, 10);
  if(t === 0)  return 'vor einer Programm-Installation';
  if(t === 10) return 'vor einer Systemänderung';
  if(t === 12) return 'vor einer Einstellungsänderung';
  if(t === 13) return 'vor einer Deinstallation';
  return 'angelegt';
}

function renderPower(items){
  const b = $('#sub-body');
  if(!items || !items.length){ b.innerHTML = '<div class="empty">Es wurden keine Energiepläne gefunden.</div>'; return; }
  let h = '<div class="panel"><div class="panel-b">';
  items.forEach(p => {
    h += '<div class="row"><span class="row-b"><span class="row-t">' + esc(p.name) + '</span></span>' +
      (p.active ? '<span class="pill ok">aktiv</span>'
                : '<button class="btn btn-ghost" data-guid="' + esc(p.guid) + '">Auswählen</button>') + '</div>';
  });
  h += '</div></div>';
  b.innerHTML = h;
  b.querySelectorAll('[data-guid]').forEach(x => x.onclick = () => send({type:'powerSet', guid:x.dataset.guid}));
}

function renderAutostart(items){
  const b = $('#sub-body');
  b.innerHTML = '';

  // Selbststart der App und der Weg zum Autostart-Ordner. Beides stand in v6.6
  // ueber der Liste und war beim Umbau verlorengegangen.
  const kopf = el('div','panel');
  kopf.innerHTML = '<div class="panel-h"><div class="panel-t">Windows-Wartung selbst</div>' +
    '<div class="panel-d">Das Programm kann sich beim Anmelden von allein starten. ' +
    'Es läuft dann ohne Administratorrechte; Windows fragt erst, wenn Sie etwas ändern lassen.</div></div>';
  const selbst = switchRow('Mit dem PC starten',
    'Wird über die Aufgabenplanung von Windows eingerichtet.',
    !!S.selfStart, v => send({type:'selfStartSet', on:v}));
  selbst.querySelector('input').id = 'as-self';
  kopf.appendChild(selbst);
  // Eine ältere Aufgabe startet noch mit höchsten Rechten (UAC-Dialog bei jedem Anmelden).
  // Der nicht erhöhte Host kann sie weder löschen noch ersetzen („Zugriff verweigert“, das
  // Rezept „aus- und wieder einschalten“ scheiterte deshalb genau dann, wenn der Hinweis
  // stand). Die Umstellung geht über den Helfer: selfStartSet mit umstellen:true, der Host
  // löscht die Aufgabe erhöht und legt sie ohne Rechte neu an (Entwurf Abschnitt 13).
  // Der Hinweis hängt am Feld veraltet der Nachricht selfstart; die kommt getrennt von der
  // Liste, deshalb wird er hier angelegt und dort ein- oder ausgeblendet.
  const alt = el('div','catnote');
  alt.id = 'as-alt';
  alt.hidden = !S.selfStartVeraltet;
  alt.innerHTML = svg('alert') + '<div>Die Selbststart-Aufgabe startet noch mit Administratorrechten; ' +
    'die Umstellung braucht einmal Administratorrechte.</div>';
  const um = el('button','btn btn-ghost','Umstellen');
  um.type = 'button';
  um.id = 'as-umstellen';
  um.onclick = () => {
    // Bis „done“ oder die nächste selfstart-Nachricht kommt, wartet die Schaltfläche:
    // ein zweiter Klick würde einen zweiten Plan starten, den der Host als „läuft schon“
    // abweist.
    um.disabled = true;
    um.textContent = 'Wird umgestellt …';
    send({type:'selfStartSet', on:true, umstellen:true});
  };
  alt.appendChild(um);
  kopf.appendChild(alt);
  // Läuft das Programm selbst erhöht, legt der Host keine Aufgabe an (sie würde bei jedem
  // Anmelden nach Rechten fragen, Entwurf Abschnitt 14). Der Satz steht hier, bevor der
  // Schalter umgelegt wird; die Nachricht selfstart (hinweis 'erhoeht') blendet ihn ein.
  const eh = el('div','catnote');
  eh.id = 'as-erhoeht';
  eh.hidden = !S.admin;
  eh.innerHTML = svg('info') + '<div>Bitte das Programm normal (ohne Administratorrechte) starten, ' +
    'um den Selbststart zu ändern. Mit Administratorrechten angelegt, würde die Aufgabe bei jedem ' +
    'Anmelden nach Rechten fragen.</div>';
  kopf.appendChild(eh);
  b.appendChild(kopf);

  const ordner = el('div','panel');
  ordner.innerHTML = '<div class="panel-h"><div class="panel-t">Eigene Programme mitstarten lassen</div>' +
    '<div class="panel-d">Legen Sie eine Verknüpfung in den Autostart-Ordner, dann startet ' +
    'das Programm künftig mit. „Nur für mich“ gilt für Ihr Benutzerkonto, „Für alle“ für jeden ' +
    'an diesem PC.</div></div>';
  const zeile = el('div','row');
  zeile.innerHTML = '<span class="row-b"><span class="row-s">Ordner im Explorer öffnen</span></span>';
  const b1 = el('button','btn btn-ghost', svg('folder') + 'Nur für mich');
  b1.onclick = () => send({type:'openStartupFolder', scope:'user'});
  const b2 = el('button','btn btn-ghost', svg('folder') + 'Für alle');
  b2.onclick = () => send({type:'openStartupFolder', scope:'common'});
  zeile.appendChild(b1); zeile.appendChild(b2);
  ordner.appendChild(zeile);
  b.appendChild(ordner);

  if(!items || !items.length){
    b.appendChild(el('div','empty','Es starten keine zusätzlichen Programme mit.'));
    return;
  }
  const groups = {};
  items.forEach(it => { (groups[it.locName] = groups[it.locName] || []).push(it); });
  const box = el('div','panel');
  Object.keys(groups).forEach(g => {
    box.appendChild(el('div','group', esc(g)));
    groups[g].forEach(it => {
      const row = el('label','row');
      row.innerHTML =
        '<span class="row-b"><span class="row-t">' + esc(it.name) + '</span>' +
        '<span class="row-s">' + esc(it.cmd || '') + '</span></span>' +
        '<span class="switch"><input type="checkbox"' + (it.enabled ? ' checked' : '') +
        ' aria-label="' + esc(it.name) + ' beim Start mitladen" /><i></i></span>';
      row.querySelector('input').onchange = e =>
        send({type:'autostartSet', loc:it.loc, key:it.key, enable:e.target.checked});
      box.appendChild(row);
    });
  });
  b.appendChild(box);
}

/* Gibt die Schaltfläche „Umstellen“ wieder frei, wenn sie gerade wartet. Die Umstellung
   läuft als Plan über den Runner, ohne Ablauf-Bildschirm: 'done' gibt die Schaltfläche
   frei, egal wie der Lauf ausging, der Stand selbst kommt mit der nächsten selfstart-
   Nachricht (die ruft ebenfalls hierher). Außerhalb der Startprogramme-Ansicht gibt es
   die Schaltfläche nicht, dann passiert nichts. */
function umstellenFrei(){
  const um = $('#as-umstellen');
  if(!um || !um.disabled) return;
  um.disabled = false;
  um.textContent = 'Umstellen';
}

function renderApps(items){
  const b = $('#sub-body');
  if(!items || !items.length){
    b.innerHTML = '<div class="empty">Es wurden keine entfernbaren vorinstallierten Apps gefunden.</div>';
    return;
  }
  const groups = {};
  items.forEach(it => { (groups[it.cat] = groups[it.cat] || []).push(it); });
  const box = el('div','panel');
  Object.keys(groups).forEach(g => {
    box.appendChild(el('div','group', esc(g)));
    groups[g].forEach(it => {
      const row = el('label','row');
      row.innerHTML =
        '<span class="row-b"><span class="row-t">' + esc(it.label) + '</span></span>' +
        '<span class="switch"><input type="checkbox" data-full="' + esc(it.full) + '"' +
        ' aria-label="' + esc(it.label) + ' zum Entfernen auswählen" /><i></i></span>';
      box.appendChild(row);
    });
  });
  b.innerHTML = '';
  b.appendChild(box);
  const bar = el('div','next');
  bar.innerHTML = '<span class="next-b"><span class="next-t">Ausgewählte Apps entfernen</span>' +
    '<span class="next-s">Vorher legen wir einen Sicherungspunkt an. Sie können die Apps später ' +
    'jederzeit kostenlos aus dem Microsoft Store neu installieren.</span></span>';
  const go2 = el('button','btn btn-danger','Entfernen');
  go2.onclick = () => {
    const sel = Array.prototype.slice.call(b.querySelectorAll('input[data-full]:checked'));
    if(!sel.length){ toast('Nichts ausgewählt','Wählen Sie zuerst mindestens eine App aus.','warn'); return; }
    const names = sel.map(x => x.closest('.row').querySelector('.row-t').textContent);
    confirmModal('Diese Apps entfernen?',
      names.join('\n') + '\n\nSie können sie später jederzeit kostenlos aus dem Microsoft Store zurückholen.\n\n' + UAC_SATZ,
      'Entfernen', () => {
        // Bis 'done' gesperrt; danach schickt der Host die Liste ohne die entfernten Apps neu.
        knopfWartet(go2, 'Wird entfernt …');
        send({type:'bloatRemove', restore:true, fulls:sel.map(x => x.dataset.full)});
      }, true);
  };
  bar.appendChild(go2);
  b.appendChild(bar);
}

function renderSchedule(m){
  const b = $('#sub-body');
  const tasks = (S.catalog && S.catalog.autoTasks) || [];
  // Zwei Zusatzfelder des Hosts: fehler = die Eingabe wurde abgewiesen, nichts lief (der
  // Grund stand vorher nur in der unsichtbaren Konsole); justCreated = der Plan
  // zeitplan.anlegen ist durch, true heißt eingerichtet. Beides als Meldung am Rand, das
  // Formular darunter wird wie immer neu gezeichnet.
  if(m.fehler) toast('Nicht eingerichtet', m.fehler, 'bad');
  if(m.justCreated === true) toast('Eingerichtet', 'Der PC wartet sich künftig von allein.', 'good');
  if(m.justCreated === false) toast('Nicht eingerichtet', 'Der Zeitplan ließ sich nicht anlegen. Den Grund sehen Sie im Verlauf.', 'bad');
  let h = '';
  if(m.exists && m.config){
    const c = m.config;
    const when = c.mode === 'weekly'
      ? 'Jeden ' + (c.days || []).map(d => DAY[d] || d).join(', ') + ' um ' + esc(c.time) + ' Uhr'
      : (c.mode === 'monthly' ? 'Am ' + (parseInt(c.dom,10) || 1) + '. jedes Monats um ' + esc(c.time) + ' Uhr'
                              : 'Jeden Tag um ' + esc(c.time) + ' Uhr');
    h += '<div class="panel"><div class="row"><span class="pill ok">eingerichtet</span>' +
      '<span class="row-b"><span class="row-t">' + esc(when) + '</span>' +
      '<span class="row-s">Läuft still im Hintergrund und meldet sich, wenn sie fertig ist.</span></span>' +
      '<button class="link danger" id="sc-del">Abschalten</button></div></div>';
  } else {
    h += '<div class="panel"><div class="row"><span class="pill unknown">nicht eingerichtet</span>' +
      '<span class="row-b"><span class="row-s">Aktuell wartet sich der PC nicht von allein.</span></span></div></div>';
  }

  h += '<div class="panel"><div class="panel-h"><div class="panel-t">Wann soll gewartet werden?</div></div>' +
    '<div class="row"><span class="row-b"><span class="row-t">Wie oft</span></span>' +
    '<select id="sc-mode"><option value="daily">Jeden Tag</option>' +
    '<option value="weekly">Einmal in der Woche</option>' +
    '<option value="monthly">Einmal im Monat</option></select></div>' +
    '<div class="row"><span class="row-b"><span class="row-t">Uhrzeit</span>' +
    '<span class="row-s">Am besten eine Zeit, zu der der PC an ist, aber nicht gebraucht wird.</span></span>' +
    '<input type="time" id="sc-time" value="12:00" /></div></div>';

  // Zwei getrennte Listen (Vertrag M3 §8.9): die Werkzeugsätze laufen bei jeder Wartung,
  // die Freigaben darunter nur, wenn ein Befund die Maßnahme vorschlägt.
  h += '<div class="panel"><div class="panel-h"><div class="panel-t">Was soll erledigt werden?</div>' +
    '<div class="panel-d">Ohne Änderung läuft der bewährte Standard.</div></div>';
  tasks.forEach(t => {
    h += '<label class="row"><span class="row-b"><span class="row-t">' + esc(t.title) + '</span>' +
      '<span class="row-s">' + esc(t.desc) + ' Läuft bei jeder Wartung.</span></span>' +
      '<span class="switch"><input type="checkbox" data-key="' + esc(t.key) + '"' +
      (t.std ? ' checked' : '') + ' aria-label="' + esc(t.title) + '" /><i></i></span></label>';
  });
  h += '</div>';

  // v8.2: Freigaben. Die Liste kommt vom Host (freischaltbar, aus dem Kern: sechs Kennungen
  // der Stufe 1), der Stand aus zeitplan.json (freigaben). Vorgabe: alles aus. Jede Änderung
  // wird sofort mit der vollen Liste gespeichert (freigabenSetzen), unabhängig vom Zeitplan;
  // die Antwort freigaben setzt die Schalter auf den gespeicherten Stand.
  const frei = Array.isArray(m.freischaltbar) ? m.freischaltbar : [];
  const freigaben = Array.isArray(m.freigaben) ? m.freigaben : [];
  h += '<div class="panel" id="sc-frei"><div class="panel-h"><div class="panel-t">Was das Programm von selbst beheben darf</div>' +
    '<div class="panel-d">Nur, wenn die Prüfung es vorschlägt; die Werkzeugsätze oben laufen immer. ' +
    'Ohne Haken bleibt es beim Vorschlag im Ergebnis' +
    (m.exists ? '.' : '; wirksam wird die Freigabe, sobald die automatische Wartung eingerichtet ist.') + '</div></div>';
  if(!frei.length){
    h += '<div class="empty">Es liegt keine freischaltbare Maßnahme vor.</div>';
  }
  frei.forEach(f => {
    h += '<label class="row"><span class="row-b"><span class="row-t">' + esc(f.titel || f.kennung) + '</span>' +
      '<span class="row-s">' + esc(f.wasPassiert || '') +
      (f.dauer ? ' Dauer: etwa ' + esc(dauerText(f.dauer)) + '.' : '') + '</span></span>' +
      '<span class="switch"><input type="checkbox" data-kennung="' + esc(f.kennung) + '"' +
      (freigaben.indexOf(f.kennung) >= 0 ? ' checked' : '') +
      ' aria-label="' + esc(f.titel || f.kennung) + ' von selbst beheben" /><i></i></span></label>';
  });
  h += '</div>';

  // Die Aufgabe braucht höchste Rechte (DISM und SFC), also den Helfer: der UAC-Satz steht
  // hier, bevor geklickt wird, nicht erst in der verborgenen Konsole des Ablauf-Bildschirms.
  h += '<div class="next"><span class="next-b"><span class="next-t">Automatische Wartung einrichten</span>' +
    '<span class="next-s">Sie können das jederzeit wieder abschalten. ' + esc(UAC_SATZ) + '</span></span>' +
    '<button class="btn btn-primary btn-md" id="sc-save">Einrichten</button></div>';

  b.innerHTML = h;
  // Freigaben: beim Umlegen sind alle Schalter gesperrt, bis der Host geantwortet hat; ein
  // zweiter Klick dazwischen schickte sonst eine Liste, die der ersten widerspricht.
  b.querySelectorAll('input[data-kennung]').forEach(x => {
    x.onchange = () => {
      const liste = $$('#sub-body input[data-kennung]:checked').map(i => i.dataset.kennung);
      $$('#sub-body input[data-kennung]').forEach(i => { i.disabled = true; });
      send({type:'freigabenSetzen', freigaben:liste});
    };
  });
  const del = $('#sc-del');
  if(del) del.onclick = () => confirmModal('Automatische Wartung abschalten?',
    'Der PC wartet sich dann nicht mehr von allein. Sie können sie jederzeit wieder einrichten.\n\n' + UAC_SATZ,
    'Abschalten', () => {
      knopfWartet(del, 'Wird abgeschaltet …');
      knopfWartet($('#sc-save'));
      send({type:'scheduleDelete'});
    });
  $('#sc-save').onclick = () => {
    const mode = $('#sc-mode').value;
    const parts = ($('#sc-time').value || '12:00').split(':');
    const keys = Array.prototype.slice.call(b.querySelectorAll('input[data-key]:checked')).map(x => x.dataset.key);
    if(!keys.length){ toast('Nichts ausgewählt','Wählen Sie mindestens eine Aufgabe aus.','warn'); return; }
    const msg = {type:'scheduleCreate', mode:mode, hh:parseInt(parts[0],10), mm:parseInt(parts[1],10), actions:keys};
    if(mode === 'weekly') msg.days = ['SAT'];
    if(mode === 'monthly') msg.dom = 1;
    // Bis 'done' oder zur nächsten schedule-Nachricht gesperrt (die zeichnet das Formular neu).
    knopfWartet($('#sc-save'), 'Wird eingerichtet …');
    knopfWartet(del);
    send(msg);
  };
}
const DAY = {MON:'Montag',TUE:'Dienstag',WED:'Mittwoch',THU:'Donnerstag',FRI:'Freitag',SAT:'Samstag',SUN:'Sonntag'};

/* Die Freigabe-Schalter auf den Stand des Hosts setzen und wieder freigeben. Außerhalb der
   Ansicht „Automatische Wartung“ gibt es die Schalter nicht, dann passiert nichts. */
function freigabenAnzeigen(liste){
  $$('#sub-body input[data-kennung]').forEach(i => {
    i.checked = liste.indexOf(i.dataset.kennung) >= 0;
    i.disabled = false;
  });
}

/* =====================================================================
   Für den Techniker (v8.3, Vertrag M4 §4, §7)

   Die Antwort techniker {…} des Hosts ist das ganze Ergebnis der letzten Prüfung ohne
   Auslese: je Bereich eine Tabelle mit jedem Befund (auch „in Ordnung“), dazu die
   Fehlerliste des Systembilds, was nicht geprüft wurde, die letzten Protokolle und der
   Laufzeitordner. Nichts hier startet einen Eingriff; die zwei Knöpfe kopieren einen Text
   und schreiben eine Datei. Jeder Text vom Host läuft über esc().
   ===================================================================== */

/* Das Wort und die Farbe der Plakette zu einem Zustand des Kerns; ein unbekanntes Wort
   steht wörtlich da, statt als „in Ordnung“ durchzugehen. */
function tkZustand(z, abgehakt){
  const bekannt = ['ok','warn','bad','unknown','absicht','frage'];
  const k = bekannt.indexOf(z) >= 0 ? z : 'unknown';
  const wort = abgehakt ? ABGEHAKT_WORD : (STATE_WORD[z] || (z ? String(z) : 'keine Daten'));
  return '<span class="pill ' + k + '">' + esc(wort) + '</span>';
}

/* Eine Zelle in Schreibmaschinenschrift; leer bleibt leer (kein „null“ in der Tabelle).
   klasse ergänzt die Zelle, etwa tk-key für den Schlüssel (darf bei 360 px umbrechen). */
function tkMono(text, klasse){
  return '<td class="mono' + (klasse ? ' ' + klasse : '') + '">' + esc(text == null ? '' : text) + '</td>';
}

/* Der Messwert als eine Zelle: „14,2 GB“ oder leer. Der Host schickt messwert und einheit
   getrennt (Vertrag M4 §4); ein Objekt {wert, einheit} wie im Ergebnis wird auch verstanden. */
function tkMesswert(b){
  if(b.messwert && typeof b.messwert === 'object'){
    return b.messwert.wert == null ? '' : String(b.messwert.wert) + (b.messwert.einheit ? ' ' + b.messwert.einheit : '');
  }
  if(b.messwert == null || b.messwert === '') return '';
  return String(b.messwert) + (b.einheit ? ' ' + b.einheit : '');
}

/* Größe eines Protokolls: der Host darf Bytes (Zahl) oder einen fertigen Text schicken. */
function tkGroesse(g){
  if(typeof g === 'number') return groesse(g);
  return g == null ? '' : String(g);
}

function renderTechniker(m){
  const b = $('#sub-body');
  b.innerHTML = '';
  $('#sub-foot').innerHTML = '';
  // Zurück zum Ergebnis, aus dem der Nutzer kam; der Knopf „Zurück“ oben führt in den Werkzeugkasten.
  if(S.result){
    const zurueck = el('button','link','Zurück zum Ergebnis');
    zurueck.type = 'button';
    zurueck.onclick = () => show('result');
    $('#sub-foot').appendChild(zurueck);
  }

  // Ohne Ergebnis gibt es 0 Zeilen; der eine Weg hier ist die Prüfung. Kam der Host mit dem
  // Zusammenstellen nicht zurecht, schickt er leer mit fehler: der Satz steht dann statt des
  // Standardsatzes da, der Weg ist derselbe (neu prüfen).
  if(!m || m.leer === true){
    const leer = el('div','panel');
    leer.innerHTML = '<div class="empty">' + (m && m.fehler ? esc(m.fehler) : 'Erst prüfen, dann gibt es hier etwas zu sehen.') + '<br>' +
      'Die Tabellen entstehen aus der letzten Prüfung; ohne Prüfung liegen 0 Befunde vor.</div>';
    const row = el('div','row tk-mitte');
    const los = el('button','btn btn-primary btn-md','Jetzt prüfen');
    los.onclick = () => startFlow('check');
    row.appendChild(los);
    leer.appendChild(row);
    b.appendChild(leer);
    return;
  }

  const bereiche = Array.isArray(m.bereiche) ? m.bereiche : [];
  const fehlerliste = Array.isArray(m.fehlerliste) ? m.fehlerliste : [];
  const protokolle = Array.isArray(m.protokolle) ? m.protokolle : [];
  const win = m.windows || {};
  const hw = m.hardware || {};
  const befundeGesamt = bereiche.reduce((n, br) => n + (Array.isArray(br.befunde) ? br.befunde.length : 0), 0);

  /* ---- Kopf: Prüfung, Fassung, Rechte, Windows, Hardware; die zwei Knöpfe; das Suchfeld ---- */
  const kopf = el('div','panel');
  const kopfZeilen = [];
  kopfZeilen.push('Fassung ' + (m.version || S.version || 'unbekannt') +
    (m.erhoeht === true ? ', gemessen mit Administratorrechten' : ', gemessen ohne Administratorrechte'));
  const winTeile = [win.produkt, win.build ? 'Build ' + win.build : null, win.sprache].filter(Boolean);
  if(winTeile.length) kopfZeilen.push('Windows: ' + winTeile.join(', '));
  const hwTeile = [hw.system, hw.cpu, hw.ramGb != null ? String(hw.ramGb) + ' GB RAM' : null].filter(Boolean);
  if(hwTeile.length) kopfZeilen.push('Hardware: ' + hwTeile.join(', '));
  kopf.innerHTML = '<div class="panel-h"><div class="panel-t">' +
    (m.aufgezeichnet ? 'Prüfung vom ' + esc(m.aufgezeichnet) : 'Letzte Prüfung') +
    ' <span class="tk-count">' + befundeGesamt + (befundeGesamt === 1 ? ' Befund' : ' Befunde') + ' in ' +
    bereiche.length + (bereiche.length === 1 ? ' Bereich' : ' Bereichen') + '</span></div>' +
    '<div class="panel-d">' + kopfZeilen.map(esc).join('<br>') + '</div></div>';
  const knoepfe = el('div','row tk-knoepfe');
  knoepfe.innerHTML = '<span class="row-b"><span class="row-s">Der Text ist der Bericht aus „Bericht speichern“ plus 2 Abschnitte ' +
    '(Systembild-Fehler, Protokolle); die Datei ist das Systembild als JSON, redigiert wie bei --aufzeichnen.</span></span>';
  const kopieren = el('button','btn btn-ghost','Als Text kopieren');
  kopieren.type = 'button';
  kopieren.onclick = () => { knopfWartet(kopieren, 'Wird geholt …'); send({type:'technikerText'}); };
  const speichern = el('button','btn btn-ghost','Systembild speichern');
  speichern.type = 'button';
  speichern.onclick = () => { knopfWartet(speichern, 'Wird gespeichert …'); send({type:'technikerSpeichern'}); };
  knoepfe.appendChild(kopieren);
  knoepfe.appendChild(speichern);
  kopf.appendChild(knoepfe);
  const suche = el('div','row tk-suche');
  suche.innerHTML = '<label class="row-b" for="tk-suche"><span class="row-t">Zeilen filtern</span>' +
    '<span class="row-s">Schlüssel, Titel, Satz, Quelle, Kennung oder Wert; Groß und Klein sind egal.</span></label>' +
    '<input type="text" id="tk-suche" spellcheck="false" placeholder="Zum Beispiel firewall" />' +
    '<span class="row-m" id="tk-treffer"></span>';
  kopf.appendChild(suche);
  b.appendChild(kopf);

  /* ---- Je Bereich eine Tabelle ---- */
  bereiche.forEach(br => {
    const befunde = Array.isArray(br.befunde) ? br.befunde : [];
    const fehlend = Array.isArray(br.fehlend) ? br.fehlend : [];
    const p = el('div','panel tk-bereich');
    p.innerHTML = '<div class="panel-h"><div class="panel-t">' + tkZustand(br.zustand) + ' ' + esc(br.titel || br.bereich || '') +
      ' <span class="tk-count">' + befunde.length + (befunde.length === 1 ? ' Befund' : ' Befunde') + '</span></div>' +
      (fehlend.length ? '<div class="panel-d">Nicht geprüft: <span class="fach">' + esc(fehlend.join(', ')) + '</span></div>' : '') +
      '</div>';
    if(!befunde.length){
      p.appendChild(el('div','empty','Dieser Bereich hat 0 Befunde' + (fehlend.length ? '; ' + fehlend.length + (fehlend.length === 1 ? ' Quelle fehlt.' : ' Quellen fehlen.') : '.')));
      b.appendChild(p);
      return;
    }
    const wrap = el('div','tk-wrap');
    const t = el('table','tk-table');
    t.innerHTML = '<thead><tr><th class="tk-th-toggle"><span class="sr-only">Details</span></th><th>Zustand</th>' +
      '<th>Schlüssel</th><th>Titel</th><th>Messwert</th><th>Schwelle</th><th>Quelle</th></tr></thead>';
    const tb = el('tbody','');
    befunde.forEach(f => {
      const kennungen = Array.isArray(f.massnahmen) ? f.massnahmen : [];
      const param = f.parameter && typeof f.parameter === 'object' ? f.parameter : {};
      const detail = Array.isArray(f.detail) ? f.detail : (f.detail ? [String(f.detail)] : []);
      const frageText = f.frage && typeof f.frage === 'object' ? f.frage.text : f.frage;
      // Alles, wonach das Suchfeld fragt, hängt als Text an der Zeile, auch das Zugeklappte.
      const suchText = [f.schluessel, f.titel, f.satz, f.rat, tkMesswert(f), f.schwelle, f.quelle, f.zustand,
                        f.abgehakt ? ABGEHAKT_WORD : STATE_WORD[f.zustand], kennungen.join(' '), parameterText(param), detail.join(' '), frageText, f.antwort]
                       .filter(Boolean).join(' ').toLowerCase();
      const tr = el('tr','tk-row');
      tr.dataset.tkText = suchText;
      tr.innerHTML = '<td class="tk-td-toggle"><button type="button" class="tk-toggle" aria-expanded="false" aria-label="' +
        esc('Details zu ' + (f.titel || f.schluessel || 'diesem Befund')) + '">' + svg('chevron') + '</button></td>' +
        '<td>' + tkZustand(f.zustand, f.abgehakt) + '</td>' + tkMono(f.schluessel, 'tk-key') + '<td>' + esc(f.titel || '') + '</td>' +
        tkMono(tkMesswert(f)) + tkMono(f.schwelle) + tkMono(f.quelle);
      const dr = el('tr','tk-detail');
      dr.hidden = true;
      const zeilen = [];
      if(f.satz) zeilen.push('<div>' + esc(f.satz) + '</div>');
      if(f.rat) zeilen.push('<div><b>Rat:</b> ' + esc(f.rat) + '</div>');
      if(frageText) zeilen.push('<div><b>Frage:</b> ' + esc(frageText) +
        (f.antwort ? ' <b>Antwort:</b> ' + esc(f.antwort === 'absicht' ? 'so gewollt' : (f.antwort === 'reparieren' ? 'beheben' : f.antwort)) : ' <b>Antwort:</b> offen') + '</div>');
      if(kennungen.length) zeilen.push('<div><b>Kennungen:</b> <span class="fach">' + kennungen.map(k => {
        const mk = S.massnahmen[k];
        return esc(k + (mk ? ' (' + (mk.titel || '') + ', Stufe ' + (mk.stufe != null ? mk.stufe : '?') + ')' : ' (nicht im Katalog)'));
      }).join('; ') + '</span></div>');
      if(Object.keys(param).length) zeilen.push('<div><b>Parameter:</b> <span class="fach">' +
        esc(Object.keys(param).map(k => k + '=' + param[k]).join(' ')) + '</span></div>');
      if(detail.length) zeilen.push('<div class="fach tk-detail-zeilen">' + detail.map(esc).join('<br>') + '</div>');
      if(!zeilen.length) zeilen.push('<div>Zu diesem Befund liegen 0 weitere Zeilen vor.</div>');
      dr.innerHTML = '<td colspan="7"><div class="tk-detail-b">' + zeilen.join('') + '</div></td>';
      const toggle = tr.querySelector('.tk-toggle');
      const umschalten = () => {
        dr.hidden = !dr.hidden;
        toggle.setAttribute('aria-expanded', String(!dr.hidden));
      };
      toggle.onclick = e => { e.stopPropagation(); umschalten(); };
      // Ein Klick auf die Zeile klappt auf; wer gerade Text markiert, will nichts umschalten.
      tr.onclick = () => { if(String(window.getSelection && window.getSelection()).length) return; umschalten(); };
      tb.appendChild(tr);
      tb.appendChild(dr);
    });
    t.appendChild(tb);
    wrap.appendChild(t);
    p.appendChild(wrap);
    p.appendChild(el('div','empty tk-keine','0 Zeilen passen zum Suchtext.'));
    b.appendChild(p);
  });

  /* ---- Nicht geprüft: je Bereich die Quellen ohne Wert ---- */
  const nicht = bereiche.filter(br => Array.isArray(br.fehlend) && br.fehlend.length);
  const pn = el('div','panel');
  const quellen = nicht.reduce((n, br) => n + br.fehlend.length, 0);
  pn.innerHTML = '<div class="panel-h"><div class="panel-t">Nicht geprüft</div>' +
    '<div class="panel-d">' + (quellen === 0
      ? 'Jede Quelle hat geliefert; 0 Quellen fehlen.'
      : quellen + (quellen === 1 ? ' Quelle hat' : ' Quellen haben') + ' keinen Wert geliefert' +
        (m.erhoeht === true ? '; die Messung lief schon mit Administratorrechten.' : '; ein Teil davon braucht Administratorrechte.')) +
    '</div></div>';
  nicht.forEach(br => {
    const row = el('div','row');
    row.innerHTML = '<span class="row-b"><span class="row-t">' + esc(br.titel || br.bereich || '') + '</span>' +
      '<span class="row-s fach">' + esc(br.fehlend.join(', ')) + '</span></span>';
    pn.appendChild(row);
  });
  b.appendChild(pn);

  /* ---- Fehler beim Messen: die Fehlerliste des Systembilds ---- */
  const pf = el('div','panel');
  pf.innerHTML = '<div class="panel-h"><div class="panel-t">Fehler beim Messen <span class="tk-count">' +
    fehlerliste.length + (fehlerliste.length === 1 ? ' Eintrag' : ' Einträge') + '</span></div>' +
    '<div class="panel-d">Was der Sammler nicht lesen konnte, mit Quelle und Art; 0 Einträge heißt, jede Quelle war lesbar.</div></div>';
  if(fehlerliste.length){
    const wrap = el('div','tk-wrap');
    wrap.innerHTML = '<table class="tk-table tk-table-3"><thead><tr><th>Quelle</th><th>Art</th><th>Text</th></tr></thead><tbody>' +
      fehlerliste.map(f => '<tr class="tk-row" data-tk-text="' + esc([f.quelle, f.art, f.text].filter(Boolean).join(' ').toLowerCase()) + '">' +
        tkMono(f.quelle) + tkMono(f.art) + '<td>' + esc(f.text || '') + '</td></tr>').join('') +
      '</tbody></table>';
    pf.appendChild(wrap);
    pf.appendChild(el('div','empty tk-keine','0 Zeilen passen zum Suchtext.'));
  }
  b.appendChild(pf);

  /* ---- Protokolle: die jüngsten Dateien unter <Laufzeitordner>\protokolle ---- */
  const pp = el('div','panel');
  pp.innerHTML = '<div class="panel-h"><div class="panel-t">Protokolle <span class="tk-count">' +
    protokolle.length + (protokolle.length === 1 ? ' Datei' : ' Dateien') + '</span></div>' +
    '<div class="panel-d">Die 10 jüngsten Laufprotokolle; jede Zeile eines Laufs steht dort mit Zeit und Stufe.</div></div>';
  if(protokolle.length){
    const wrap = el('div','tk-wrap');
    wrap.innerHTML = '<table class="tk-table tk-table-3"><thead><tr><th>Name</th><th>Zeit</th><th>Größe</th></tr></thead><tbody>' +
      protokolle.map(p => '<tr class="tk-row" data-tk-text="' + esc([p.name, p.zeit].filter(Boolean).join(' ').toLowerCase()) + '">' +
        tkMono(p.name) + '<td>' + esc(p.zeit || '') + '</td><td class="tk-zahl">' + esc(tkGroesse(p.groesse)) + '</td></tr>').join('') +
      '</tbody></table>';
    pp.appendChild(wrap);
    pp.appendChild(el('div','empty tk-keine','0 Zeilen passen zum Suchtext.'));
  } else {
    pp.appendChild(el('div','empty','Es liegen 0 Protokolle im Laufzeitordner.'));
  }
  b.appendChild(pp);

  /* ---- Laufzeitordner ---- */
  const pl = el('div','panel');
  const sich = Number(m.sicherungen);
  pl.innerHTML = '<div class="panel-h"><div class="panel-t">Laufzeitordner</div>' +
    '<div class="panel-d">Protokolle, Verlauf, Zeitplan und Sicherungen liegen hier; die Sicherungen der Maßnahmen ' +
    'unter sicherungen\\massnahmen (' + (isFinite(sich) ? sich + (sich === 1 ? ' Datei' : ' Dateien') : 'Zahl nicht gelesen') + ').</div></div>' +
    '<div class="row"><span class="row-b"><span class="row-s fach tk-pfad">' + esc(m.laufzeitordner || 'nicht gemeldet') + '</span></span></div>';
  b.appendChild(pl);

  /* ---- Suchfeld: filtert jede Tabellenzeile nach Text, die Zähler laufen mit ---- */
  const feld = $('#tk-suche');
  const treffer = $('#tk-treffer');
  const alleZeilen = $$('#sub-body tr.tk-row');
  const filtern = () => {
    const q = (feld.value || '').trim().toLowerCase();
    let sichtbar = 0;
    alleZeilen.forEach(tr => {
      const passt = !q || (tr.dataset.tkText || '').indexOf(q) >= 0;
      tr.hidden = !passt;
      // Die Detailzeile folgt ihrer Zeile: weg, wenn die Zeile weg ist; sonst wie aufgeklappt.
      const dr = tr.nextElementSibling;
      if(dr && dr.classList.contains('tk-detail')){
        const auf = tr.querySelector('.tk-toggle').getAttribute('aria-expanded') === 'true';
        dr.hidden = !passt || !auf;
      }
      if(passt) sichtbar++;
    });
    $$('#sub-body .tk-keine').forEach(k => {
      const tabelle = k.parentNode.querySelector('table');
      const offen = tabelle ? Array.prototype.some.call(tabelle.querySelectorAll('tr.tk-row'), tr => !tr.hidden) : true;
      k.hidden = offen;
    });
    treffer.textContent = q ? sichtbar + ' von ' + alleZeilen.length + ' Zeilen' : alleZeilen.length + ' Zeilen';
  };
  feld.oninput = filtern;
  filtern();
}

/* „Als Text kopieren“: der Bericht kommt als technikerText {text} vom Host und geht in die
   Zwischenablage. navigator.clipboard.writeText braucht ein Dokument mit Fokus und eine
   frische Nutzerhandlung (der Klick liegt höchstens einige Sekunden zurück); scheitert es,
   bleibt der Weg über ein markiertes Textfeld und execCommand, danach eine ehrliche Meldung. */
function technikerKopieren(text){
  const t = String(text == null ? '' : text);
  if(!t){ toast('Nichts kopiert', 'Der Host hat 0 Zeichen geschickt; erst prüfen, dann kopieren.', 'warn'); return; }
  const gut = () => toast('Kopiert', 'Der Bericht liegt in der Zwischenablage (' + t.length + ' Zeichen).', 'good');
  const schlecht = () => toast('Nicht kopiert', 'Die Zwischenablage ließ sich nicht beschreiben; „Systembild speichern“ schreibt stattdessen eine Datei.', 'bad');
  const ersatz = () => {
    try{
      const ta = document.createElement('textarea');
      ta.value = t;
      ta.setAttribute('aria-hidden','true');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;-webkit-user-select:text;user-select:text';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      if(ok) gut(); else schlecht();
    }catch(_){ schlecht(); }
  };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(t).then(gut, ersatz);
  } else ersatz();
}

/* Wartezeiten in Alltagssprache. „in 1800 Sekunden“ rechnet niemand im Kopf um. */
function dauer(sekunden){
  const s = Number(sekunden) || 0;
  if(s < 90) return s + ' Sekunden';
  const m = Math.round(s / 60);
  return m === 1 ? 'einer Minute' : m + ' Minuten';
}

/* Größen in Alltagsschreibweise. Die Einzelposten bringt der Host schon fertig mit;
   für Summen, die erst hier entstehen, wird dieselbe Staffelung nachgebildet. */
function groesse(bytes){
  const b = Number(bytes) || 0;
  if(b >= 1073741824) return (b / 1073741824).toFixed(1).replace('.', ',') + ' GB';
  if(b >= 1048576)    return Math.round(b / 1048576) + ' MB';
  if(b >= 1024)       return Math.round(b / 1024) + ' KB';
  return b + ' Byte';
}

/* Wartezustand der beiden Suchläufe. Ein Suchlauf ohne Ausweg wäre eine Sackgasse:
   auf einem vollen Rechner kann das Durchsehen der eigenen Ordner dauern.

   Drei Spielarten des Abbrechens:
   - Suchlauf (abbrechbar, bleiben=false): der Host meldet nach dem Abbruch nichts mehr
     (ein halbes Ergebnis wird nicht gezeigt), also geht es sofort in den Werkzeugkasten.
   - Aufräumen (abbrechbar, bleiben=true): der Helfer hält an der nächsten sicheren Stelle
     an und meldet, was bis dahin frei wurde (storageCleaned mit abgebrochen, danach die
     Neumessung). Der Wartebildschirm bleibt bis dahin stehen; ein Sprung in den
     Werkzeugkasten hätte diese Meldung als Dialog ins Nichts geworfen.
   - Entfernen aus der Registrierung (abbrechbar=false): dort laufen Sicherungspunkt und
     Sicherungsdatei, und ein Knopf, der mittendrin nichts mehr ausrichtet, wäre ein
     Versprechen, das die App nicht halten kann. */
function scanLaeuft(text, unterzeile, abbrechbar, bleiben){
  const b = $('#sub-body');
  b.innerHTML = '';
  const p = el('div','panel');
  p.innerHTML = '<div class="panel-h"><div class="panel-t">' + esc(text) + ' …</div>' +
    '<div class="panel-d">' + esc(unterzeile || 'Dabei wird nichts verändert. Wir schauen nur nach.') + '</div></div>';
  const row = el('div','row');
  row.innerHTML = '<span class="row-b"><span class="row-s" id="scan-status">Einen Moment bitte …</span></span>';
  if(abbrechbar !== false){
    const ab = el('button','btn btn-ghost','Abbrechen');
    ab.onclick = () => {
      send({type:'cancel'});
      if(!bleiben){ go('tools'); return; }
      ab.disabled = true;
      ab.textContent = 'Wird angehalten …';
      const st = $('#scan-status');
      if(st) st.textContent = 'Wird an der nächsten sicheren Stelle angehalten …';
    };
    row.appendChild(ab);
  }
  p.appendChild(row);
  b.appendChild(p);
  $('#sub-foot').innerHTML = '';
}

/* =====================================================================
   Wo steckt der Platz?

   Zwei Listen mit klar verschiedener Bedeutung, und das muss man sehen:
   oben, was die App selbst gefahrlos wegräumen kann, unten, was IHNEN
   gehört und was wir deshalb nicht anfassen.
   ===================================================================== */
function renderStorage(m){
  S.storage = m;
  const b = $('#sub-body');
  b.innerHTML = '';

  const belegt = el('div','panel');
  belegt.innerHTML = '<div class="panel-h"><div class="panel-t">Ihr Windows-Laufwerk</div>' +
    '<div class="panel-d">' + esc(m.frei) + ' von ' + esc(m.gesamt) + ' sind noch frei.</div></div>';
  b.appendChild(belegt);

  /* ---- Teil 1: aufräumbar ---- */
  const posten = (m.aufraeumbar || []).filter(p => p.aufraeumbar);

  // Der Papierkorb wird getrennt ausgewiesen. Er steckte vorher in derselben Summe und
  // unter demselben Satz „legt Windows neu an“ - und genau dort liegen die gelöschten
  // Dokumente und Fotos, die derselbe Satz für nicht betroffen erklärte.
  const nachwachsend = posten.filter(p => !p.unwiederbringlich);
  const korb = posten.filter(p => p.unwiederbringlich);
  const summe = nachwachsend.reduce((s,p) => s + (p.bytes || 0), 0);

  const weg = el('div','panel');
  weg.innerHTML = '<div class="panel-h"><div class="panel-t">Das können wir für Sie wegräumen</div>' +
    '<div class="panel-d">Zusammen ' + esc(groesse(summe)) + '. Das alles legt Windows bei Bedarf ' +
    'neu an. Ihre Dokumente, Fotos und Programme sind nicht dabei.' +
    (korb.length
      ? '<br><br>Der Papierkorb steht gesondert darunter und zählt hier nicht mit: Er enthält ' +
        'gelöschte Dateien, die noch zurückzuholen wären. Was Sie dort wegräumen, ist danach weg.'
      : '') +
    '</div></div>';
  if(!posten.length){
    weg.appendChild(el('div','empty','Es liegt nichts herum, das wir wegräumen könnten.'));
  } else {
    nachwachsend.concat(korb).forEach(p => {
      const row = el('label','row');
      row.innerHTML =
        '<span class="row-b"><span class="row-t">' + esc(p.titel) +
          (p.unwiederbringlich ? '<span class="tag warn">endgültig</span>' : '') + '</span>' +
        '<span class="row-s">' + esc(p.erklaerung) + '</span></span>' +
        '<span class="row-m">' + esc(p.groesse) + '</span>' +
        '<span class="switch"><input type="checkbox" data-key="' + esc(p.schluessel) + '"' +
        // Der Papierkorb ist NICHT vorangehakt: was darin liegt, ist danach wirklich weg.
        // Alles andere legt Windows von allein neu an.
        (p.unwiederbringlich ? '' : ' checked') +
        ' aria-label="' + esc(p.titel) + ' aufräumen" /><i></i></span>';
      weg.appendChild(row);
    });
  }
  b.appendChild(weg);

  if(posten.length){
    const bar = el('div','next');
    bar.innerHTML = '<span class="next-b"><span class="next-t">Ausgewähltes aufräumen</span>' +
      '<span class="next-s">Dateien, die gerade in Benutzung sind, bleiben liegen. Wir sagen Ihnen ' +
      'hinterher, wie viel wirklich frei geworden ist.</span></span>';
    const go2 = el('button','btn btn-primary btn-md','Jetzt aufräumen');
    go2.onclick = () => starteAufraeumen(b, posten);
    bar.appendChild(go2);
    b.appendChild(bar);
  }

  /* ---- Teil 2: die großen Brocken, die uns nicht gehören ---- */
  const brocken = m.brocken || [];
  if(brocken.length){
    const gross = el('div','panel');
    gross.innerHTML = '<div class="panel-h"><div class="panel-t">Die größten Brocken in Ihren Ordnern</div>' +
      '<div class="panel-d">Das hier gehört Ihnen, deshalb fassen wir es nicht an. Wenn Sie Platz ' +
      'brauchen, schauen Sie am besten selbst nach, was davon Sie noch benötigen.</div></div>';
    brocken.forEach((p, i) => {
      const row = el('div','row');
      row.innerHTML =
        '<span class="row-b"><span class="row-t">' + esc(p.titel) + '</span>' +
        '<span class="row-s">' + esc(p.erklaerung) + '</span></span>' +
        '<span class="row-m">' + esc(p.groesse) + '</span>';
      const zeig = el('button','btn btn-ghost', svg('folder') + 'Anzeigen');
      zeig.setAttribute('aria-label','„' + p.titel + '“ im Explorer anzeigen');
      zeig.onclick = () => send({type:'openBrocken', index:i});
      row.appendChild(zeig);
      gross.appendChild(row);
    });
    b.appendChild(gross);
  }

  $('#sub-foot').innerHTML = svg('info') +
    '<span>Der Ordner „Downloads“ steht bewusst nicht in der oberen Liste: dort legen viele ' +
    'Menschen Dateien ab, die sie behalten möchten.</span>';
}

function starteAufraeumen(b, posten){
  const sel = Array.prototype.slice.call(b.querySelectorAll('input[data-key]:checked'));
  if(!sel.length){ toast('Nichts ausgewählt','Wählen Sie zuerst aus, was wir wegräumen sollen.','warn'); return; }
  const keys = sel.map(x => x.dataset.key);
  const zeilen = keys.map(k => {
    const p = posten.find(x => x.schluessel === k) || {};
    return '· ' + p.titel + ' (' + p.groesse + ')';
  }).join('\n');
  const endgueltig = keys.some(k => (posten.find(x => x.schluessel === k) || {}).unwiederbringlich);

  confirmModal('Das hier wegräumen?',
    zeilen + (endgueltig
      ? '\n\nDer Papierkorb ist dabei. Was darin liegt, ist danach endgültig weg und lässt sich ' +
        'nicht mehr zurückholen. Schauen Sie vorher kurz nach, ob noch etwas Wichtiges darin ist.'
      : '\n\nAll das legt Windows bei Bedarf von allein neu an.') +
    '\n\n' + UAC_SATZ,
    'Jetzt aufräumen', () => {
      // Abbrechbar, aber ohne Sprung: der Host hält zwischen zwei Posten an und schickt
      // den Bericht (storageCleaned) oder scanError; bis dahin bleibt dieser Bildschirm.
      scanLaeuft('Wird aufgeräumt', 'Wir räumen die ausgewählten Punkte weg und messen danach neu. ' + UAC_SATZ, true, true);
      send({type:'storageClean', keys:keys});
    }, endgueltig);
}

/* =====================================================================
   Einträge, die ins Leere zeigen

   Haltung: Diese Ansicht verspricht NICHTS. Kein „macht Ihren PC schneller“,
   keine Punktzahl, keine roten Zahlen. Sie zeigt, was gefunden wurde, warum
   es als tot gilt und wo die Sicherung liegt - und überlässt die Entscheidung
   dem Nutzer.
   ===================================================================== */
function renderRegistry(m){
  S.registry = m;
  const funde = m.funde || [];
  const b = $('#sub-body');
  b.innerHTML = '';

  const kopf = el('div','panel');
  kopf.innerHTML = '<div class="panel-h"><div class="panel-t">' +
    (funde.length === 0 ? 'Es wurde nichts gefunden'
      : funde.length === 1 ? 'Ein Eintrag zeigt ins Leere'
      : funde.length + ' Einträge zeigen ins Leere') + '</div>' +
    '<div class="panel-d">Gemeldet wird nur, was sich nachweisen lässt: Der Eintrag nennt eine Datei, ' +
    'und die gibt es nicht mehr. Vermutungen bleiben außen vor.<br><br>' +
    'Ehrlich gesagt: Ihr PC wird davon nicht schneller. Diese Einträge kosten so gut wie keinen ' +
    'Platz und bremsen nichts. Was das Aufräumen bringt, ist Ordnung.</div></div>';
  b.appendChild(kopf);

  if(!funde.length){
    b.appendChild(el('div','empty','Alles in Ordnung. Es gibt hier nichts zu tun.'));
    $('#sub-foot').innerHTML = '';
    return;
  }

  // Nach Kategorie gruppieren, darin nach der fehlenden Datei: ein Programm hinterlässt
  // oft mehrere Einträge zur selben Datei. Als getrennte Zeilen sähe das nach mehr aus,
  // als es ist - genau die Zahlenschinderei, die wir nicht wollen.
  const kats = {};
  funde.forEach(f => {
    const k = kats[f.kategorie] || (kats[f.kategorie] = {});
    const g = k[f.ziel] || (k[f.ziel] = { titel:f.titel, grund:f.grund, ziel:f.ziel, ids:[], titel2:[] });
    g.ids.push(f.id);
    // Jeder Name wird mitgeführt. Sonst verschwindet der zweite Eintrag einer Gruppe
    // still: der Nutzer entfernt ihn mit, ohne ihn je gelesen zu haben.
    if(g.titel2.indexOf(f.titel) < 0) g.titel2.push(f.titel);
  });

  Object.keys(kats).forEach(kat => {
    const gruppen = Object.keys(kats[kat]).map(z => kats[kat][z]);
    const p = el('div','panel');
    p.innerHTML = '<div class="panel-h"><div class="panel-t">' + esc(kat) +
      ' <span class="pill unknown">' + gruppen.length + '</span></div>' +
      '<div class="panel-d">' + esc((m.hinweise && m.hinweise[kat]) || '') + '</div></div>';

    // Lange Gruppen werden zugeklappt. Die Merkzettel machen allein 98 Prozent aller
    // Funde aus; ausgeklappt steht der Nutzer vor mehreren hundert Zeilen und findet den
    // Knopf am Ende nie. Wichtig dabei: Der Knopf „Alle auswählen“ liegt MIT drin. Wer
    // hunderte Einträge auf einmal auswählt, soll sie vorher wenigstens aufgeklappt haben.
    const ziel = gruppen.length > 12 ? zugeklappt(p, gruppen.length) : p;

    const alle = el('div','row');
    alle.innerHTML = '<span class="row-b"><span class="row-s">Alle in dieser Gruppe auswählen</span></span>';
    const knopf = el('button','btn btn-ghost','Alle auswählen');
    // Der Knopf richtet sich nach seiner eigenen Beschriftung, nicht nach dem Zustand
    // der Kästchen. Sonst kehrte er sich um, sobald der Nutzer eine einzelne Zeile von
    // Hand abwählte: „Auswahl aufheben“ hakte dann alles an, auch die eben abgewählte
    // Zeile - und das auf dem Weg, der Einträge entfernt.
    let angehakt = false;
    knopf.onclick = () => {
      angehakt = !angehakt;
      Array.prototype.slice.call(p.querySelectorAll('input[data-ids]'))
        .forEach(x => { x.checked = angehakt; });
      knopf.textContent = angehakt ? 'Auswahl aufheben' : 'Alle auswählen';
    };
    alle.appendChild(knopf);
    ziel.appendChild(alle);

    gruppen.forEach(g => {
      const row = el('label','row');
      row.innerHTML =
        '<span class="row-b"><span class="row-t">' + esc(g.titel2.join(', ')) +
          (g.ids.length > 1 ? '<span class="tag rec">' + g.ids.length + ' Einträge</span>' : '') + '</span>' +
        '<span class="row-s">' + esc(g.grund) + '</span>' +
        '<span class="row-s">Zeigt auf: ' + esc(g.ziel) + '</span></span>' +
        '<span class="switch"><input type="checkbox" data-ids="' + esc(g.ids.join(',')) + '"' +
        // Nichts ist vorangehakt. Wer in der Registrierung etwas entfernt, soll das
        // bewusst tun - nicht, weil ein Programm es ihm vorausgewählt hat.
        ' aria-label="' + esc(g.titel) + ' entfernen" /><i></i></span>';
      ziel.appendChild(row);
    });
    b.appendChild(p);
  });

  const bar = el('div','next');
  bar.innerHTML = '<span class="next-b"><span class="next-t">Ausgewählte Einträge entfernen</span>' +
    '<span class="next-s">Vorher schreiben wir eine Sicherungsdatei. Damit lässt sich jeder ' +
    'einzelne Eintrag mit einem Doppelklick zurückholen. Zusätzlich versuchen wir, einen ' +
    'Sicherungspunkt von Windows anzulegen.</span></span>';
  const go2 = el('button','btn btn-danger','Entfernen');
  go2.onclick = () => starteRegistryClean(b);
  bar.appendChild(go2);
  b.appendChild(bar);

  $('#sub-foot').innerHTML = svg('info') +
    '<span>Es wird nichts entfernt, was nur gerade nicht erreichbar ist: Einträge auf USB-Sticks, ' +
    'Speicherkarten und Netzlaufwerken bleiben unangetastet.</span>';
}

/* Hängt einen zugeklappten Bereich an ein Panel und gibt den Platz darin zurück.
   Dasselbe Muster wie „Im Einzelnen ansehen“ im Ergebnis-Bildschirm. */
function zugeklappt(panel, anzahl){
  const d = el('details','disc');
  d.style.margin = '0';
  d.style.border = '0';
  d.innerHTML = '<summary>' + svg('chevron') +
    ' <b>Alle ' + anzahl + ' Einträge ansehen</b>' +
    '<span style="color:var(--text-3)">Zugeklappt, weil es sehr viele sind</span></summary>';
  const platz = el('div','');
  d.appendChild(platz);
  panel.appendChild(d);
  return platz;
}

function starteRegistryClean(b){
  const sel = Array.prototype.slice.call(b.querySelectorAll('input[data-ids]:checked'));
  if(!sel.length){ toast('Nichts ausgewählt','Wählen Sie zuerst aus, was entfernt werden soll.','warn'); return; }

  const ids = [];
  sel.forEach(x => x.dataset.ids.split(',').filter(Boolean).forEach(i => ids.push(i)));
  if(!ids.length){ toast('Nichts ausgewählt','Zu dieser Auswahl liegt kein Eintrag vor.','warn'); return; }

  const namen = sel.slice(0, 12)
    .map(x => '· ' + x.closest('.row').querySelector('.row-t').textContent.replace(/\d+ Einträge$/,'').trim())
    .join('\n');
  const rest = sel.length > 12 ? '\n· … und ' + (sel.length - 12) + ' weitere' : '';
  // Eine Zeile kann für mehrere Einträge stehen. Dann muss die Sicherheitsfrage die
  // echte Zahl nennen, sonst bestätigt der Nutzer mehr, als vor ihm steht.
  const anzahl = ids.length !== sel.length
    ? '\n\nDas sind zusammen ' + ids.length + ' Einträge.' : '';

  confirmModal('Diese Einträge entfernen?',
    namen + rest + anzahl +
    '\n\nVorher schreiben wir eine Sicherungsdatei mit genau diesen Einträgen. Lässt sie ' +
    'sich nicht vollständig schreiben, wird nichts verändert. Zusätzlich versuchen wir, ' +
    'einen Sicherungspunkt von Windows anzulegen; ob das geklappt hat, sagen wir Ihnen ' +
    'hinterher.\n\n' + UAC_SATZ,
    'Entfernen', () => {
      scanLaeuft('Einträge werden entfernt',
        'Erst der Sicherungspunkt, dann die Sicherungsdatei, dann die Einträge. ' +
        'Das dauert einen Moment und lässt sich nicht mehr anhalten. ' + UAC_SATZ, false);
      send({type:'registryClean', ids:ids});
    }, true);
}

/* ---------- Fenstersteuerung ---------- */
$$('.wc').forEach(b => b.onclick = () => send({type:'win', action:b.dataset.win}));
$$('.rz').forEach(z => z.onmousedown = e => { e.preventDefault(); send({type:'resize', dir:z.dataset.rz}); });
document.addEventListener('mousedown', e => {
  const drag = e.target.closest('[data-drag]');
  if(drag && e.button === 0 && !e.target.closest('button')) send({type:'win', action:'drag'});
});
document.addEventListener('contextmenu', e => e.preventDefault());

$('#sb-cancel').onclick = () => send({type:'cancelShutdown'});
// Gesperrt bis update/updateError (siehe die Zweige dort): ein Doppelklick war zwei Downloads.
$('#ub-get').onclick = () => { $('#ub-get').disabled = true; send({type:'startUpdate'}); };
$('#ub-skip').onclick = () => $('#update-bar').classList.remove('show');

/* ---------- Los ---------- */
renderStart();
send({type:'ready'});
