/* Example machines, with comments, from the first program to two tapes.
   Each one is checked by tools/test-engine.js: it must compile without
   warnings, stop, and give the expected result. */
(function (root) {
  'use strict';
  var TMS = root.TMS = root.TMS || {};

  TMS.examples = [
    {
      id: 'ciao',
      title: 'Il primo programma',
      description: 'Scrive CIAO sul nastro vuoto. Ogni quintupla è un passo della macchina.',
      tag: 'Base',
      tape: '',
      expected: 'CIAO',
      code: [
        '# Il primo programma: scrive CIAO sul nastro vuoto.',
        '# Ogni quintupla dice: (stato, simbolo letto, nuovo stato, simbolo scritto, movimento)',
        '# Il simbolo - indica la cella vuota; > sposta la testina a destra.',
        '',
        '(0, -, 1, C, >)',
        '(1, -, 2, I, >)',
        '(2, -, 3, A, >)',
        '(3, -, fine, O, -)',
        ''
      ].join('\n')
    },
    {
      id: 'inverti',
      title: 'Inverti i bit',
      description: 'Gli 0 diventano 1 e gli 1 diventano 0, da sinistra a destra.',
      tag: 'Base',
      tape: '100110',
      expected: '011001',
      code: [
        '# Inverte ogni cifra: gli 0 diventano 1 e gli 1 diventano 0.',
        '# La testina scorre verso destra; alla prima cella vuota la macchina si ferma.',
        '',
        '(0, 0, 0, 1, >)',
        '(0, 1, 0, 0, >)',
        '(0, -, fine, -, -)',
        ''
      ].join('\n')
    },
    {
      id: 'successore',
      title: 'Successore in base uno',
      description: 'Il numero n è scritto con n simboli 1: per fare n + 1 basta aggiungerne uno.',
      tag: 'Numeri',
      tape: '111',
      expected: '1111',
      code: [
        '# Successore in base uno: il numero n è scritto con n simboli 1.',
        '# Per sommare 1 basta aggiungere un 1 alla fine.',
        '',
        '(0, 1, 0, 1, >)      # scorre gli 1 verso destra',
        '(0, -, fine, 1, -)   # alla prima cella vuota scrive 1 e si ferma',
        ''
      ].join('\n')
    },
    {
      id: 'somma-unaria',
      title: 'Somma in base uno',
      description: '111+11 diventa 11111: il + diventa 1 e alla fine si toglie un 1.',
      tag: 'Numeri',
      tape: '111+11',
      expected: '11111',
      code: [
        '# Somma di due numeri in base uno: 111+11 diventa 11111.',
        '# Idea: il + diventa un 1, poi si cancella l\'ultimo 1 in fondo.',
        '',
        '(0, 1, 0, 1, >)',
        '(0, +, 1, 1, >)      # il + diventa 1',
        '',
        '(1, 1, 1, 1, >)      # va in fondo al secondo numero',
        '(1, -, 2, -, <)',
        '',
        '(2, 1, fine, -, -)   # cancella l\'ultimo 1',
        ''
      ].join('\n')
    },
    {
      id: 'incremento',
      title: 'Incremento binario',
      description: 'Somma 1 a un numero binario, con il riporto: 1011 diventa 1100.',
      tag: 'Numeri',
      tape: '1011',
      expected: '1100',
      code: [
        '# Somma 1 a un numero binario.',
        '# La testina va in fondo al numero, poi torna indietro facendo il riporto.',
        '',
        '(0, 0, 0, 0, >)',
        '(0, 1, 0, 1, >)',
        '(0, -, 1, -, <)      # fine del numero: torna sull\'ultima cifra',
        '',
        '(1, 1, 1, 0, <)      # 1 + 1 = 0 con riporto: continua a sinistra',
        '(1, 0, fine, 1, -)   # 0 + 1 = 1: finito',
        '(1, -, fine, 1, -)   # riporto oltre la prima cifra: nuova cifra 1',
        ''
      ].join('\n')
    },
    {
      id: 'pari-dispari',
      title: 'Pari o dispari',
      description: 'Guarda l\'ultima cifra di un numero binario e risponde P (pari) o D (dispari).',
      tag: 'Numeri',
      tape: '1011',
      expected: 'D',
      code: [
        '# Dice se un numero binario è pari (P) o dispari (D).',
        '# Basta guardare l\'ultima cifra; poi cancella il numero e scrive la risposta.',
        '',
        '(0, 0, 0, 0, >)',
        '(0, 1, 0, 1, >)',
        '(0, -, 1, -, <)',
        '',
        '(1, 0, pari, -, <)',
        '(1, 1, dispari, -, <)',
        '',
        '# [01] è una classe di caratteri: vale sia per 0 sia per 1.',
        '(pari, [01], pari, -, <)',
        '(pari, -, fine, P, -)',
        '(dispari, [01], dispari, -, <)',
        '(dispari, -, fine, D, -)',
        ''
      ].join('\n')
    },
    {
      id: 'palindromo',
      title: 'Palindromo',
      description: 'Riconosce le parole di A e B che si leggono uguali al contrario: risponde S o N.',
      tag: 'Parole',
      tape: 'ABBA',
      expected: 'S',
      code: [
        '# Riconosce le parole fatte di A e B che si leggono uguali al contrario.',
        '# Risposta: S (sì) oppure N (no).',
        '',
        '# Guarda il primo simbolo, lo cancella e lo ricorda nel nome dello stato.',
        '(0, A, haA, -, >)',
        '(0, B, haB, -, >)',
        '(0, -, si, -, -)          # parola finita: è palindroma',
        '',
        '# Corre fino alla fine della parola.',
        '(haA, [AB], haA, [AB], >)',
        '(haA, -, cfrA, -, <)',
        '(haB, [AB], haB, [AB], >)',
        '(haB, -, cfrB, -, <)',
        '',
        '# Confronta l\'ultimo simbolo con quello ricordato.',
        '(cfrA, A, torna, -, <)',
        '(cfrA, B, no, -, <)',
        '(cfrA, -, si, -, -)       # era rimasto un solo simbolo',
        '(cfrB, B, torna, -, <)',
        '(cfrB, A, no, -, <)',
        '(cfrB, -, si, -, -)',
        '',
        '# Torna all\'inizio della parola e ricomincia.',
        '(torna, [AB], torna, [AB], <)',
        '(torna, -, 0, -, >)',
        '',
        '# Risposte.',
        '(si, -, fine, S, -)',
        '(no, [AB], no, -, <)      # cancella quello che resta',
        '(no, -, fine, N, -)',
        ''
      ].join('\n')
    },
    {
      id: 'copia',
      title: 'Copia una stringa',
      description: '101 diventa 101#101: ogni cifra viene segnata, ricopiata in fondo e ripristinata.',
      tag: 'Parole',
      tape: '101',
      expected: '101#101',
      code: [
        '# Copia una stringa di 0 e 1: 101 diventa 101#101.',
        '# Ogni cifra viene segnata (0 → X, 1 → Y), ricopiata in fondo e alla fine ripristinata.',
        '',
        '# Scrive il separatore # alla fine e torna all\'inizio.',
        '(0, [01], 0, [01], >)',
        '(0, -, inizio, #, <)',
        '(inizio, [01], inizio, [01], <)',
        '(inizio, -, prendi, -, >)',
        '',
        '# Prende la prossima cifra non ancora copiata.',
        '(prendi, 0, porta0, X, >)',
        '(prendi, 1, porta1, Y, >)',
        '(prendi, #, ripristina, #, <)   # copiate tutte',
        '',
        '# Porta la cifra in fondo alla copia.',
        '(porta0, [01#], porta0, [01#], >)',
        '(porta0, -, rientra, 0, <)',
        '(porta1, [01#], porta1, [01#], >)',
        '(porta1, -, rientra, 1, <)',
        '',
        '# Torna indietro fino all\'ultima cifra segnata.',
        '(rientra, [01#], rientra, [01#], <)',
        '(rientra, [XY], prendi, [XY], >)',
        '',
        '# Rimette a posto le cifre segnate.',
        '(ripristina, X, ripristina, 0, <)',
        '(ripristina, Y, ripristina, 1, <)',
        '(ripristina, -, fine, -, >)',
        ''
      ].join('\n')
    },
    {
      id: 'cesare',
      title: 'Cifrario di Cesare',
      description: 'Ogni lettera diventa la successiva. Le classi di caratteri scrivono 25 regole in una riga.',
      tag: 'Classi',
      tape: 'CIAO',
      expected: 'DJBP',
      code: [
        '# Cifrario di Cesare: ogni lettera diventa quella successiva (A → B, ..., Z → A).',
        '# [A..Y] e [B..Z] sono classi di caratteri: vengono abbinate carattere per carattere,',
        '# quindi questa riga vale come 25 quintuple: (0, A, 0, B, >), (0, B, 0, C, >), ...',
        '',
        '(0, [A..Y], 0, [B..Z], >)',
        '(0, Z, 0, A, >)',
        '(0, -, fine, -, -)',
        ''
      ].join('\n')
    },
    {
      id: 'ordina',
      title: 'Ordina 0 e 1',
      description: 'Porta tutti gli 0 prima degli 1: 10110 diventa 00111.',
      tag: 'Parole',
      tape: '10110',
      expected: '00111',
      code: [
        '# Ordina una sequenza di 0 e 1: prima tutti gli 0, poi gli 1.',
        '# Idea: si cerca un blocco di 1 seguito da uno 0; lo 0 si sposta all\'inizio del blocco.',
        '',
        '(0, 0, 0, 0, >)               # salta gli 0 già in ordine',
        '(0, 1, blocco, 1, >)          # inizia un blocco di 1',
        '(0, -, fine, -, -)',
        '',
        '(blocco, 1, blocco, 1, >)',
        '(blocco, 0, indietro, 1, <)   # uno 0 dopo il blocco diventa 1...',
        '(blocco, -, fine, -, -)',
        '',
        '(indietro, 1, indietro, 1, <) # ...torna all\'inizio del blocco...',
        '(indietro, [0-], primo, [0-], >)',
        '(primo, 1, blocco, 0, >)      # ...e il primo 1 del blocco diventa 0',
        ''
      ].join('\n')
    },
    {
      id: 'castoro',
      title: 'Castoro indaffarato',
      description: 'Il "busy beaver" a 3 stati: dal nastro vuoto scrive più 1 possibile e si ferma.',
      tag: 'Curiosità',
      tape: '',
      expected: '111111',
      code: [
        '# Il castoro indaffarato (busy beaver) a 3 stati.',
        '# Partendo dal nastro vuoto scrive il maggior numero possibile di 1 e poi si ferma:',
        '# con 3 stati (più quello finale) il record è 6 simboli 1.',
        '',
        '(0, -, B, 1, >)',
        '(0, 1, fine, 1, >)',
        '(B, -, C, -, >)',
        '(B, 1, B, 1, >)',
        '(C, -, C, 1, <)',
        '(C, 1, 0, 1, <)',
        ''
      ].join('\n')
    },
    {
      id: 'due-nastri',
      title: 'Rovescia con due nastri',
      description: 'Estensione di TMS2: quintuple a 8 parti per due nastri. ROMA diventa AMOR.',
      tag: 'Due nastri',
      tapes: ['ROMA', ''],
      expected: 'AMOR',
      code: [
        '# Rovescia una parola usando due nastri (estensione di TMS2).',
        '# Le regole hanno 8 parti:',
        '# (stato, letto N1, letto N2, nuovo stato, scritto N1, scritto N2, mov N1, mov N2)',
        '',
        '# 1. Sposta la parola dal nastro 1 al nastro 2.',
        '(0, [A..Z], -, 0, -, [A..Z], >, >)',
        '(0, -, -, indietro, -, -, -, <)',
        '',
        '# 2. Rilegge il nastro 2 al contrario e riscrive sul nastro 1.',
        '(indietro, -, [A..Z], indietro, [A..Z], -, >, <)',
        '(indietro, -, -, fine, -, -, -, -)',
        ''
      ].join('\n')
    }
  ];

  TMS.welcome = {
    name: 'Benvenuto',
    tape: '1011',
    code: [
      '# Benvenuto in TMS2!',
      '# Questa macchina somma 1 a un numero binario: sul nastro c\'è 1011, alla fine ci sarà 1100.',
      '# Premi ▶ (o Spazio) per vederla lavorare, → per un passo alla volta, ← per tornare indietro.',
      '',
      '# (stato, simbolo letto, nuovo stato, simbolo scritto, movimento)',
      '(0, 0, 0, 0, >)',
      '(0, 1, 0, 1, >)',
      '(0, -, 1, -, <)      # fine del numero: torna sull\'ultima cifra',
      '',
      '(1, 1, 1, 0, <)      # 1 + 1 = 0 con riporto',
      '(1, 0, fine, 1, -)   # 0 + 1 = 1: finito',
      '(1, -, fine, 1, -)   # riporto oltre la prima cifra',
      ''
    ].join('\n')
  };
}(typeof self !== 'undefined' ? self : this));
