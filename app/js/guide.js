/* The guide in the side drawer: short sections in Italian, searchable, with
   "Prova" buttons that load a small program into the editor. */
(function () {
  'use strict';
  var TMS = window.TMS = window.TMS || {};

  var sections = [
    {
      id: 'mdt',
      title: 'Che cos\'è una macchina di Turing',
      html:
        '<p>Una macchina di Turing è il modello più semplice di computer. Ha tre parti:</p>' +
        '<ul><li>un <b>nastro</b> infinito diviso in celle, ognuna con un simbolo oppure vuota;</li>' +
        '<li>una <b>testina</b> che legge e scrive una cella alla volta e si sposta di una cella a destra o a sinistra;</li>' +
        '<li>uno <b>stato</b>, cioè la «memoria» della macchina: un nome che dice che cosa sta facendo.</li></ul>' +
        '<p>Il programma è un elenco di regole, le <b>quintuple</b>. A ogni passo la macchina cerca la regola che corrisponde al suo stato e al simbolo sotto la testina, e la esegue.</p>',
      tries: [{ label: 'Prova: CIAO', tape: '', code: '# Scrive CIAO sul nastro vuoto\n(0, -, 1, C, >)\n(1, -, 2, I, >)\n(2, -, 3, A, >)\n(3, -, fine, O, -)\n' }]
    },
    {
      id: 'quintuple',
      title: 'Le quintuple',
      html:
        '<p>Ogni regola ha cinque parti, tra parentesi e separate da virgole:</p>' +
        '<pre>(stato, letto, nuovo stato, scritto, movimento)</pre>' +
        '<table><tr><th>Parte</th><th>Significato</th></tr>' +
        '<tr><td>stato</td><td>lo stato in cui deve trovarsi la macchina</td></tr>' +
        '<tr><td>letto</td><td>il simbolo che deve trovarsi sotto la testina</td></tr>' +
        '<tr><td>nuovo stato</td><td>lo stato in cui passa la macchina</td></tr>' +
        '<tr><td>scritto</td><td>il simbolo che scrive al posto di quello letto</td></tr>' +
        '<tr><td>movimento</td><td><code>&gt;</code> destra, <code>&lt;</code> sinistra, <code>-</code> resta ferma</td></tr></table>' +
        '<p>Per esempio <code>(0, A, 1, B, &gt;)</code> vuol dire: «se sei nello stato 0 e leggi A, scrivi B, spostati a destra e passa nello stato 1».</p>' +
        '<p>Gli stati e i simboli possono essere nomi qualsiasi: <code>0</code>, <code>q1</code>, <code>cerca</code>, <code>fine</code>. Gli spazi intorno alle virgole non contano.</p>'
    },
    {
      id: 'inizio-fine',
      title: 'Inizio e fine della computazione',
      html:
        '<p>La macchina parte sempre dallo <b>stato 0</b>, con la testina sulla <b>prima cella</b> del nastro di ingresso (la cella 0).</p>' +
        '<p>Si ferma quando <b>non trova nessuna regola</b> per il suo stato e il simbolo letto. Non c\'è uno stato finale speciale: di solito lo si chiama <code>fine</code> o <code>stop</code>, ma conta solo che non abbia regole.</p>' +
        '<p>Nel diagramma gli stati senza regole in uscita hanno il doppio cerchio. Se la macchina non si ferma mai, il simulatore la mette in pausa dopo un milione di passi e chiede se continuare.</p>'
    },
    {
      id: 'nastro',
      title: 'Il nastro e la cella vuota',
      html:
        '<p>Nelle quintuple la cella vuota si scrive con il trattino <code>-</code>. Nel campo del nastro, invece, una cella vuota si scrive con uno <b>spazio</b>: <code>AB C</code> sono quattro celle, la terza vuota.</p>' +
        '<p>Il nastro è infinito nei due versi: a sinistra della cella 0 e a destra dell\'ingresso ci sono infinite celle vuote.</p>' +
        '<p>Il <b>risultato</b> è quello che resta sul nastro alla fine, senza le celle vuote all\'inizio e alla fine.</p>',
      tries: [{ label: 'Prova: vai in fondo', tape: 'ABC', code: '# Va in fondo alla parola e scrive un punto\n(0, [A..Z], 0, [A..Z], >)\n(0, -, fine, ., -)\n' }]
    },
    {
      id: 'movimenti',
      title: 'I movimenti',
      html:
        '<table><tr><th>Simbolo</th><th>Movimento</th></tr>' +
        '<tr><td><code>&gt;</code></td><td>una cella a destra</td></tr>' +
        '<tr><td><code>&lt;</code></td><td>una cella a sinistra</td></tr>' +
        '<tr><td><code>-</code></td><td>la testina resta ferma</td></tr></table>' +
        '<p class="note warn">Le lettere R, L, D, S non valgono come movimenti: il simulatore della scuola accetta solo i tre simboli qui sopra.</p>'
    },
    {
      id: 'commenti',
      title: 'Commenti e più regole per riga',
      html:
        '<p>Il cancelletto <code>#</code> all\'inizio di una riga, o dopo una quintupla, inizia un <b>commento</b>: il resto della riga viene ignorato. Dentro una quintupla, invece, <code>#</code> è un simbolo come gli altri.</p>' +
        '<pre># cerca la fine della parola\n(0, A, 0, A, &gt;)  (0, B, 0, B, &gt;)  # due regole\n(0, #, fine, #, -)</pre>' +
        '<p>Su una riga si possono scrivere più quintuple una dopo l\'altra. Con <kbd>Ctrl</kbd> <kbd>/</kbd> commenti o scommenti le righe selezionate.</p>'
    },
    {
      id: 'maiuscole',
      title: 'Maiuscole e minuscole',
      html:
        '<p>Come nel simulatore della scuola, tutto viene trasformato in <b>maiuscolo</b>: le quintuple e il nastro. <code>(q0, a, q1, b, &gt;)</code> è la stessa regola di <code>(Q0, A, Q1, B, &gt;)</code>.</p>' +
        '<p>Nelle impostazioni si può scegliere di distinguere maiuscole e minuscole; in quel caso il programma potrebbe comportarsi in modo diverso sul simulatore della scuola.</p>'
    },
    {
      id: 'escape',
      title: 'Simboli speciali',
      html:
        '<p>Alcuni caratteri hanno un significato nelle quintuple: <code>( ) , - [ ] { } ^ \\</code>. Per usarli come simboli sul nastro scrivi prima una barra rovesciata:</p>' +
        '<table><tr><th>Scrivi</th><th>Simbolo</th></tr>' +
        '<tr><td><code>\\(</code> <code>\\)</code></td><td>le parentesi tonde</td></tr>' +
        '<tr><td><code>\\,</code></td><td>la virgola</td></tr>' +
        '<tr><td><code>\\-</code></td><td>il trattino vero (non la cella vuota)</td></tr>' +
        '<tr><td><code>\\[</code> <code>\\{</code> <code>\\^</code></td><td>parentesi quadre, graffe, accento</td></tr>' +
        '<tr><td><code>\\\\</code></td><td>la barra rovesciata</td></tr></table>',
      tries: [{ label: 'Prova: parentesi', tape: '(A)', code: '# Trasforma le tonde in quadre\n(0, \\(, 0, \\[, >)\n(0, \\), 0, \\], >)\n(0, A, 0, A, >)\n' }]
    },
    {
      id: 'classi',
      title: 'Classi di simboli',
      html:
        '<p>Una <b>classe</b> scrive tante regole in una volta sola. <code>[ABC]</code> vale per A, B e C; <code>[A..Z]</code> per tutte le lettere, <code>[0..9]</code> per tutte le cifre.</p>' +
        '<pre>(0, [A..Z], 0, [A..Z], &gt;)</pre>' +
        '<p>Se nella stessa regola ci sono più classi tra quadre, vengono abbinate <b>in ordine</b>: il primo simbolo con il primo, il secondo con il secondo. Così <code>(0, [AB], 0, [BA], &gt;)</code> scambia A e B. Le classi abbinate devono avere lo stesso numero di simboli.</p>' +
        '<p>Le classi tra graffe <code>{ }</code> invece si combinano con quelle tra quadre in <b>tutti i modi possibili</b>.</p>' +
        '<p><code>[^AB]</code> vale per tutti i simboli tranne A e B (cella vuota compresa); <code>^</code> da solo vale per qualunque simbolo.</p>' +
        '<p>Negli stati una classe può avere un prefisso e un suffisso: <code>h[A..Z]</code> crea gli stati HA, HB, …, HZ. È il modo per «ricordare» una lettera:</p>' +
        '<pre>(0, [A..Z], h[A..Z], -, &gt;)       # prendo la lettera\n(h[A..Z], -, fine, [A..Z], -)    # e la riscrivo dopo</pre>',
      tries: [{ label: 'Prova: sposta la prima lettera', tape: 'ROMA', code: '# Porta la prima lettera in fondo\n(0, [A..Z], h[A..Z], -, >)\n(h[A..Z], {A..Z}, h[A..Z], {A..Z}, >)\n(h[A..Z], -, fine, [A..Z], -)\n' }]
    },
    {
      id: 'ultima',
      title: 'Regole ripetute',
      html:
        '<p>Se due regole hanno lo stesso stato e lo stesso simbolo letto, vale <b>l\'ultima</b> scritta, come nel simulatore della scuola. TMS2 lo segnala con un avviso giallo, perché di solito è un errore di distrazione.</p>' +
        '<p>Può essere comodo apposta: prima una regola generale con una classe, poi le eccezioni.</p>' +
        '<pre>(0, [^-], 0, [^-], &gt;)   # ogni simbolo resta com\'è…\n(0, A, 0, B, &gt;)         # …tranne la A</pre>'
    },
    {
      id: 'multinastro',
      title: 'Più nastri',
      html:
        '<p>TMS2 simula anche macchine con <b>più nastri</b> (fino a 6), ognuno con la sua testina. La regola elenca prima i simboli letti, poi quelli scritti e infine i movimenti, uno per nastro:</p>' +
        '<pre>(stato, letto1, letto2, nuovo, scritto1, scritto2, mov1, mov2)</pre>' +
        '<p>Tutte le regole di un programma devono usare lo stesso numero di nastri. Il risultato è il contenuto del primo nastro.</p>' +
        '<p class="note">Questa è un\'estensione di TMS2: il simulatore della scuola accetta solo macchine a un nastro.</p>',
      tries: [{ label: 'Prova: copia su due nastri', tapes: ['ABC', ''], code: '# Copia il nastro 1 sul nastro 2\n(0, [A..Z], -, 0, [A..Z], [A..Z], >, >)\n(0, -, -, fine, -, -, -, -)\n' }]
    },
    {
      id: 'viste',
      title: 'Diagramma, tabella e traccia',
      html:
        '<p>Il <b>diagramma</b> mostra gli stati come cerchi e le regole come frecce; durante l\'esecuzione si accendono lo stato attuale e l\'ultima freccia percorsa. Si può modificare: trascina gli stati, tocca uno stato per aggiungere una transizione, tocca una freccia per modificarla. Ogni modifica diventa una quintupla nell\'editor.</p>' +
        '<p>La <b>tabella</b> ha una riga per stato e una colonna per simbolo: in ogni casella c\'è che cosa fa la macchina. Una casella vuota si può riempire con un clic.</p>' +
        '<p>La <b>traccia</b> disegna tutta la computazione: ogni riga è un passo, ogni colonna una cella. Si vede la testina che va avanti e indietro e il nastro che cambia. Un clic porta a quel passo.</p>'
    },
    {
      id: 'controlli',
      title: 'Eseguire passo passo',
      html:
        '<p><b>Esegui</b> riparte dall\'inizio e avvia la macchina. Con i comandi sotto il nastro si va avanti e <b>indietro</b> di un passo, all\'inizio o alla fine; la barra del tempo porta a un passo qualsiasi.</p>' +
        '<p>La velocità va da 0 (lenta) a 10, come nel simulatore della scuola, più <b>Max</b> per arrivare subito alla fine. Sotto il nastro una frase spiega a parole che cosa fa la macchina a ogni passo.</p>'
    },
    {
      id: 'esercizi',
      title: 'Esercizi e verifica',
      html:
        '<p>Ogni esercizio ha alcuni <b>casi di prova</b>: un nastro di partenza e il risultato atteso. <b>Verifica</b> esegue il programma su ognuno e confronta il risultato, come nelle gare:</p>' +
        '<ul><li>il risultato è il nastro finale senza le celle vuote all\'inizio e alla fine;</li>' +
        '<li>la macchina deve fermarsi entro <b>100.000 passi</b>;</li>' +
        '<li>maiuscole e minuscole non contano.</li></ul>' +
        '<p>Anche per i tuoi programmi puoi aggiungere casi di prova nella scheda Verifica: restano salvati con il programma e vengono condivisi con il link.</p>'
    },
    {
      id: 'scorciatoie',
      title: 'Scorciatoie da tastiera',
      html:
        '<table>' +
        '<tr><td><kbd>F5</kbd> o <kbd>Ctrl</kbd> <kbd>Invio</kbd></td><td>esegui da capo</td></tr>' +
        '<tr><td><kbd>Spazio</kbd></td><td>avvia o pausa (fuori dall\'editor)</td></tr>' +
        '<tr><td><kbd>→</kbd> <kbd>←</kbd></td><td>un passo avanti o indietro</td></tr>' +
        '<tr><td><kbd>Home</kbd> <kbd>Fine</kbd></td><td>inizio o fine della computazione</td></tr>' +
        '<tr><td><kbd>Alt</kbd> <kbd>→</kbd> <kbd>Alt</kbd> <kbd>←</kbd></td><td>passo avanti o indietro anche dall\'editor</td></tr>' +
        '<tr><td><kbd>Ctrl</kbd> <kbd>/</kbd></td><td>commenta le righe</td></tr>' +
        '<tr><td><kbd>Ctrl</kbd> <kbd>S</kbd></td><td>scarica il programma</td></tr>' +
        '<tr><td><kbd>L</kbd></td><td>modalità LIM</td></tr>' +
        '<tr><td><kbd>Esc</kbd></td><td>chiudi finestre e menu</td></tr></table>'
    },
    {
      id: 'lim',
      title: 'In classe, sulla LIM',
      html:
        '<p>La <b>modalità LIM</b> (tasto <kbd>L</kbd>) nasconde l\'editor e ingrandisce nastro, stato e comandi, per spiegare alla lavagna. Con <b>Condividi</b> si ottengono un link e un codice QR: chi lo apre trova lo stesso programma, lo stesso nastro e gli stessi casi di prova.</p>'
    },
    {
      id: 'compatibilita',
      title: 'Compatibilità con il simulatore della scuola',
      html:
        '<p>TMS2 legge le quintuple esattamente come il simulatore usato a scuola e nelle gare (turingsimulator.net): stessa sintassi, stesse classi, stesso stato iniziale, stesso numero di passi, stesso risultato. Un programma scritto qui funziona anche lì, e viceversa.</p>' +
        '<p>Le sole differenze sono aggiunte: più nastri, la distinzione tra maiuscole e minuscole (se la attivi) e gli avvisi per le regole ripetute. Gli errori indicano la riga e spiegano come correggerli.</p>'
    }
  ];

  function plain(s) {
    return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function highlight(node, words) {
    if (!words.length) { return; }
    var walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    var texts = [];
    while (walker.nextNode()) { texts.push(walker.currentNode); }
    texts.forEach(function (t) {
      var src = t.nodeValue;
      var low = plain(src);
      var ranges = [];
      words.forEach(function (w) {
        var i = low.indexOf(w);
        while (i !== -1) { ranges.push([i, i + w.length]); i = low.indexOf(w, i + w.length); }
      });
      if (!ranges.length) { return; }
      ranges.sort(function (a, b) { return a[0] - b[0]; });
      var frag = document.createDocumentFragment();
      var pos = 0;
      ranges.forEach(function (r) {
        if (r[0] < pos) { return; }
        frag.appendChild(document.createTextNode(src.slice(pos, r[0])));
        var m = document.createElement('mark');
        m.textContent = src.slice(r[0], r[1]);
        frag.appendChild(m);
        pos = r[1];
      });
      frag.appendChild(document.createTextNode(src.slice(pos)));
      t.parentNode.replaceChild(frag, t);
    });
  }

  /* Renders the guide into host, filtered by query. onTry({code, tape|tapes}). */
  function render(host, query, onTry) {
    var U = TMS.util;
    host.innerHTML = '';
    var words = plain(query || '').split(/\s+/).filter(Boolean);
    var box = U.el('div.guide');
    var shown = sections.filter(function (s) {
      if (!words.length) { return true; }
      var tmp = document.createElement('div');
      tmp.innerHTML = s.html;
      var text = plain(s.title + ' ' + tmp.textContent);
      return words.every(function (w) { return text.indexOf(w) !== -1; });
    });
    if (!words.length) {
      var toc = U.el('nav.guide-toc');
      sections.forEach(function (s) {
        toc.appendChild(U.el('a', { href: '#g-' + s.id, text: s.title, onclick: function (e) {
          e.preventDefault();
          var target = host.querySelector('#g-' + s.id);
          if (target) { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
        } }));
      });
      box.appendChild(toc);
    }
    if (!shown.length) {
      box.appendChild(U.el('p.muted', { text: 'Nessun risultato per «' + query + '».' }));
    }
    shown.forEach(function (s) {
      var num = sections.indexOf(s) + 1;
      var sec = U.el('section', { id: 'g-' + s.id });
      sec.appendChild(U.el('h3', null, [U.el('span.num', { text: (num < 10 ? '0' : '') + num }), s.title]));
      var body = U.el('div', { html: s.html });
      sec.appendChild(body);
      (s.tries || []).forEach(function (t) {
        sec.appendChild(U.el('div.try', null, [U.button(t.label, { icon: 'play', cls: 'pill-btn', onclick: function () { onTry(t); } })]));
      });
      highlight(sec, words);
      box.appendChild(sec);
    });
    host.appendChild(box);
  }

  // English pages (i18n.js): the whole guide in English.
  if (TMS.lang === 'en' && TMS.T) {
    sections.forEach(function (sec) {
      sec.title = TMS.T(sec.title);
      sec.html = TMS.T(sec.html);
      (sec.tries || []).forEach(function (t) { t.label = TMS.T(t.label); t.code = TMS.code(t.code); });
    });
  }

  TMS.guide = { sections: sections, render: render };
})();
