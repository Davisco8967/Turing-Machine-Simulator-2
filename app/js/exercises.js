/* Exercises with automatic checking, in the style of the Turing machine
   contests: the machine starts on the input, and when it stops the tape
   (without the empty cells at both ends) must match the expected result.
   Reference solutions live in tools/solutions.js and are checked by
   tools/test-engine.js, so every test here is known to be solvable. */
(function (root) {
  'use strict';
  var TMS = root.TMS = root.TMS || {};

  var T = TMS.T || function (s) { return s; };
  function t(input, expected) { return { input: input, expected: expected }; }

  var list = [
    {
      id: 'a-in-b',
      level: 1,
      title: 'Tutte B',
      summary: 'Ogni A diventa B, le altre lettere restano.',
      text: '<p>Sul nastro c\'è una parola di lettere maiuscole. Trasforma ogni <code>A</code> in <code>B</code> e lascia le altre lettere come sono.</p>',
      examples: [t('ABCA', 'BBCB'), t('CIAO', 'CIBO')],
      tests: [t('ABCA', 'BBCB'), t('A', 'B'), t('CIAO', 'CIBO'), t('BBB', 'BBB'), t('AAAA', 'BBBB'), t('', ''), t('ZAZA', 'ZBZB')],
      hint: 'Basta scorrere verso destra. Per «tutte le altre lettere» puoi usare una classe di caratteri: [B..Z] vale per ogni lettera dalla B alla Z.'
    },
    {
      id: 'per-due',
      level: 1,
      title: 'Per due, in binario',
      summary: 'Moltiplica per 2 un numero binario: 101 diventa 1010.',
      text: '<p>Sul nastro c\'è un numero binario senza zeri iniziali. Moltiplicalo per 2.</p><p>Attenzione al caso particolare: 0 per 2 fa ancora <code>0</code>.</p>',
      examples: [t('101', '1010'), t('0', '0')],
      tests: [t('101', '1010'), t('1', '10'), t('0', '0'), t('111', '1110'), t('1000', '10000'), t('10', '100')],
      hint: 'In base 10 per moltiplicare per 10 si aggiunge uno 0 in fondo; in base 2 vale lo stesso per 2. Guarda la prima cifra per riconoscere il numero 0.'
    },
    {
      id: 'pulizia',
      level: 1,
      title: 'Fai pulizia',
      summary: 'Cancella la parola e scrivi FINE.',
      text: '<p>Sul nastro c\'è una parola di lettere maiuscole (anche vuota). Cancellala tutta e scrivi al suo posto <code>FINE</code>.</p>',
      examples: [t('ABBA', 'FINE'), t('', 'FINE')],
      tests: [t('ABBA', 'FINE'), t('X', 'FINE'), t('', 'FINE'), t('TURING', 'FINE'), t('MACCHINA', 'FINE')],
      hint: 'Per cancellare una cella scrivi - al posto del simbolo. Per scrivere FINE servono quattro stati, uno per lettera.'
    },
    {
      id: 'ultima',
      level: 1,
      title: 'L\'ultima lettera',
      summary: 'Lascia sul nastro solo l\'ultima lettera della parola.',
      text: '<p>Sul nastro c\'è una parola di lettere maiuscole. Alla fine deve restare solo la sua <b>ultima</b> lettera. Se la parola è vuota, il nastro resta vuoto.</p>',
      examples: [t('CIAO', 'O'), t('ROMA', 'A')],
      tests: [t('CIAO', 'O'), t('A', 'A'), t('ROMA', 'A'), t('TURING', 'G'), t('', ''), t('XYZ', 'Z')],
      hint: 'Vai in fondo alla parola, torna indietro di una cella, poi spostati a sinistra cancellando tutto fino alla cella vuota.'
    },
    {
      id: 'parita',
      level: 2,
      title: 'Quanti 1?',
      summary: 'P se il numero di 1 è pari, D se è dispari.',
      text: '<p>Sul nastro c\'è una sequenza di 0 e 1. Se contiene un numero <b>pari</b> di simboli 1 il risultato è <code>P</code>, altrimenti <code>D</code>. Il resto del nastro deve essere vuoto.</p>',
      examples: [t('1011', 'D'), t('11', 'P')],
      tests: [t('1011', 'D'), t('11', 'P'), t('', 'P'), t('0', 'P'), t('1', 'D'), t('100101', 'D'), t('111111', 'P'), t('000', 'P')],
      hint: 'Non serve contare: bastano due stati, «finora pari» e «finora dispari». Ogni 1 fa passare da uno all\'altro.'
    },
    {
      id: 'decremento',
      level: 2,
      title: 'Meno uno',
      summary: 'Toglie 1 a un numero binario, senza lasciare zeri iniziali.',
      text: '<p>Sul nastro c\'è un numero binario maggiore di zero, senza zeri iniziali. Sottrai 1.</p><p>Il risultato non deve avere zeri iniziali: <code>1000</code> diventa <code>111</code>, e <code>1</code> diventa <code>0</code>.</p>',
      examples: [t('1000', '111'), t('101', '100')],
      tests: [t('1000', '111'), t('1', '0'), t('10', '1'), t('101', '100'), t('110', '101'), t('10000', '1111'), t('111', '110')],
      hint: 'È l\'incremento al contrario: dall\'ultima cifra, ogni 0 diventa 1 (prestito) finché trovi un 1 che diventa 0. Poi torna all\'inizio e cancella gli 0 iniziali, ma non l\'ultima cifra.'
    },
    {
      id: 'doppio-unario',
      level: 2,
      title: 'Il doppio in base uno',
      summary: 'Raddoppia un numero scritto con gli 1: 111 diventa 111111.',
      text: '<p>Il numero n è scritto con n simboli <code>1</code>. Scrivi il suo doppio, sempre in base uno.</p>',
      examples: [t('111', '111111'), t('1', '11')],
      tests: [t('111', '111111'), t('1', '11'), t('', ''), t('11', '1111'), t('11111', '1111111111')],
      hint: 'Segna un 1 alla volta (per esempio con una X), vai in fondo e aggiungi un simbolo diverso (per esempio Y). Alla fine trasforma X e Y in 1.'
    },
    {
      id: 'scambia',
      level: 2,
      title: 'Scambia gli estremi',
      summary: 'Scambia la prima e l\'ultima lettera: ROMA diventa AOMR.',
      text: '<p>Sul nastro c\'è una parola di lettere maiuscole. Scambia la prima lettera con l\'ultima.</p><p>Suggerimento da gara: una classe negli stati, come <code>ha[A..Z]</code>, crea 26 stati in una riga sola (HAA, HAB, …) e permette di «ricordare» una lettera.</p>',
      examples: [t('ROMA', 'AOMR'), t('A', 'A')],
      tests: [t('ROMA', 'AOMR'), t('AB', 'BA'), t('A', 'A'), t('TURING', 'GURINT'), t('ZZ', 'ZZ'), t('CASA', 'AASC'), t('', '')],
      hint: 'Prendi la prima lettera e lascia una cella vuota; corri in fondo «ricordandola» nello stato; scrivila al posto dell\'ultima ricordando quella; torna al buco e scrivila. Due classi diverse, [ ] e { }, si combinano in tutte le coppie.'
    },
    {
      id: 'uguali',
      level: 2,
      title: 'Sono uguali?',
      summary: 'Due parole di A e B separate da #: S se sono uguali, N altrimenti.',
      text: '<p>Sul nastro ci sono due parole di <code>A</code> e <code>B</code> separate da <code>#</code> (possono anche essere vuote). Il risultato è <code>S</code> se le due parole sono uguali, <code>N</code> altrimenti. Il resto del nastro deve essere vuoto.</p>',
      examples: [t('AB#AB', 'S'), t('AB#BA', 'N')],
      tests: [t('AB#AB', 'S'), t('AB#BA', 'N'), t('#', 'S'), t('A#A', 'S'), t('AB#A', 'N'), t('A#AB', 'N'), t('ABBA#ABBA', 'S'), t('BBA#BBB', 'N')],
      hint: 'Confronta una lettera alla volta: segna con X la prima lettera non ancora controllata a sinistra, poi cerca a destra del # la prima non segnata e controlla che sia uguale.'
    },
    {
      id: 'somma-binaria',
      level: 3,
      title: 'Somma binaria',
      summary: '101+11 diventa 1000.',
      text: '<p>Sul nastro ci sono due numeri binari separati da <code>+</code>. Scrivi la loro somma in binario.</p>',
      examples: [t('101+11', '1000'), t('0+0', '0')],
      tests: [t('101+11', '1000'), t('1+1', '10'), t('0+0', '0'), t('0+101', '101'), t('111+1', '1000'), t('1010+101', '1111'), t('1111+1111', '11110'), t('100+0', '100')],
      hint: 'Un modo semplice (non veloce): finché il secondo numero non è zero, togligli 1 e aggiungi 1 al primo. Quando il secondo diventa zero, cancellalo insieme al +.'
    },
    {
      id: 'rovescia',
      level: 3,
      title: 'Rovescia la parola',
      summary: 'Con un solo nastro: ABC diventa CBA.',
      text: '<p>Sul nastro c\'è una parola di lettere maiuscole. Scrivila al contrario, usando un solo nastro.</p>',
      examples: [t('ABC', 'CBA'), t('ROMA', 'AMOR')],
      tests: [t('ABC', 'CBA'), t('ROMA', 'AMOR'), t('A', 'A'), t('', ''), t('TURING', 'GNIRUT'), t('ABBA', 'ABBA')],
      hint: 'Metti un separatore prima della parola e un altro dopo. Prendi una lettera alla volta da sinistra, cancellala e portala a sinistra del separatore, in fondo al risultato: le lettere si accumulano al contrario.'
    },
    {
      id: 'parentesi',
      level: 3,
      title: 'Parentesi bilanciate',
      summary: 'S se ogni ( ha la sua ), N altrimenti.',
      text: '<p>Sul nastro c\'è una sequenza di parentesi tonde. Il risultato è <code>S</code> se sono bilanciate, come <code>(()())</code>, altrimenti <code>N</code>.</p><p>Nelle quintuple le parentesi vanno scritte così: <code>\\(</code> e <code>\\)</code>.</p>',
      examples: [t('(()())', 'S'), t('(()', 'N')],
      tests: [t('(())()', 'S'), t('(()', 'N'), t(')(', 'N'), t('', 'S'), t('()', 'S'), t('((()))', 'S'), t('())(()', 'N'), t('(()())(())', 'S')],
      hint: 'Cerca la prima ) e segnala, poi torna a sinistra fino alla ( più vicina non ancora usata e segna anche quella. Se una ) non trova la sua (, o alla fine resta una (, la risposta è N.'
    },
    {
      id: 'conta',
      level: 3,
      title: 'Da uno a due',
      summary: 'Da base uno a binario: 11111 diventa 101.',
      text: '<p>Il numero n è scritto con n simboli <code>1</code> (anche zero simboli). Scrivilo in binario: <code>11111</code> diventa <code>101</code>, il nastro vuoto diventa <code>0</code>.</p>',
      examples: [t('11111', '101'), t('', '0')],
      tests: [t('11111', '101'), t('', '0'), t('1', '1'), t('11', '10'), t('1111111', '111'), t('11111111', '1000'), t('111111111111', '1100')],
      hint: 'Tieni un contatore binario a sinistra, separato da un #. Per ogni 1 dell\'ingresso: segnalo, vai al contatore e fai +1. Alla fine cancella i segni e il #.'
    },
    {
      id: 'massimo',
      level: 3,
      title: 'Il più grande',
      summary: 'Due numeri in base uno separati da #: resta il maggiore.',
      text: '<p>Sul nastro ci sono due numeri in base uno separati da <code>#</code>, per esempio <code>111#11</code>. Lascia sul nastro solo il più grande (se sono uguali, uno dei due).</p>',
      examples: [t('111#11', '111'), t('11#111', '111')],
      tests: [t('111#11', '111'), t('11#111', '111'), t('1#1', '1'), t('#', ''), t('#11', '11'), t('1111#', '1111'), t('11#11', '11'), t('11111#111111', '111111')],
      hint: 'Accoppia gli 1: segnane uno a sinistra (X) e uno a destra (Y), e ripeti. Il primo numero che finisce gli 1 è il più piccolo.'
    }
  ];

  // English pages (i18n.js): every text of the exercises in English.
  if (TMS.lang === 'en' && TMS.T) {
    list.forEach(function (ex) {
      ['title', 'summary', 'text', 'hint'].forEach(function (k) { if (ex[k]) { ex[k] = TMS.T(ex[k]); } });
    });
  }

  TMS.exercises = {
    levels: { 1: T('Primi passi'), 2: T('Numeri e parole'), 3: T('Sfide da gara') },
    list: list,
    byId: function (id) { return list.find(function (e) { return e.id === id; }) || null; }
  };
}(typeof self !== 'undefined' ? self : this));
