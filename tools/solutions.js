/* Reference solutions of the exercises in app/js/exercises.js.
   They are not shipped with the app: tools/test-engine.js runs every test of
   every exercise against them, so the tests are known to be solvable. */
module.exports = {
  'a-in-b': `
(0, A, 0, B, >)
(0, [B..Z], 0, [B..Z], >)`,

  'per-due': `
(0, 1, uno, 1, >)
(0, 0, zero, 0, >)
(uno, [01], uno, [01], >)
(uno, -, fine, 0, -)
(zero, -, fine, -, -)`,

  'pulizia': `
(0, [A..Z], 0, -, >)
(0, -, f1, F, >)
(f1, -, f2, I, >)
(f2, -, f3, N, >)
(f3, -, fine, E, -)`,

  'ultima': `
(0, [A..Z], 0, [A..Z], >)
(0, -, ultima, -, <)
(ultima, [A..Z], cancella, [A..Z], <)
(cancella, [A..Z], cancella, -, <)
(cancella, -, fine, -, -)`,

  'parita': `
(0, 0, 0, -, >)
(0, 1, d, -, >)
(d, 0, d, -, >)
(d, 1, 0, -, >)
(0, -, fine, P, -)
(d, -, fine, D, -)`,

  'decremento': `
(0, [01], 0, [01], >)
(0, -, prestito, -, <)
(prestito, 0, prestito, 1, <)
(prestito, 1, inizio, 0, <)
(inizio, [01], inizio, [01], <)
(inizio, -, zeri, -, >)
(zeri, 0, dopo0, 0, >)
(zeri, 1, fine, 1, -)
(dopo0, [01], cancella0, [01], <)
(dopo0, -, fine, -, -)
(cancella0, 0, zeri, -, >)`,

  'doppio-unario': `
(0, 1, vai, X, >)
(0, Y, conv, 1, >)
(0, -, fine, -, -)
(vai, [1Y], vai, [1Y], >)
(vai, -, torna, Y, <)
(torna, [1Y], torna, [1Y], <)
(torna, X, 0, X, >)
(conv, Y, conv, 1, >)
(conv, -, convX, -, <)
(convX, [1Y], convX, 1, <)
(convX, X, convX, 1, <)
(convX, -, fine, -, -)`,

  'scambia': `
(0, [A..Z], h[A..Z], -, >)
(h[A..Z], {A..Z}, h[A..Z], {A..Z}, >)
(h[A..Z], -, s[A..Z], -, <)
(s[A..Z], {A..Z}, r{A..Z}, [A..Z], <)
(s[A..Z], -, fine, [A..Z], -)
(r[A..Z], {A..Z}, r[A..Z], {A..Z}, <)
(r[A..Z], -, fine, [A..Z], -)`,

  'uguali': `
(0, X, 0, X, >)(0, A, cercaA, X, >)(0, B, cercaB, X, >)(0, #, controlla, #, >)
(cercaA, [AB], cercaA, [AB], >)(cercaA, #, confA, #, >)
(cercaB, [AB], cercaB, [AB], >)(cercaB, #, confB, #, >)
(confA, X, confA, X, >)(confA, A, torna, X, <)(confA, [B-], no, [B-], -)
(confB, X, confB, X, >)(confB, B, torna, X, <)(confB, [A-], no, [A-], -)
(torna, [ABX#], torna, [ABX#], <)(torna, -, 0, -, >)
(controlla, X, controlla, X, >)(controlla, [AB], no, [AB], -)(controlla, -, cancS, -, <)
(cancS, [ABX#], cancS, -, <)(cancS, -, fine, S, -)
(no, [ABX#], no, [ABX#], >)(no, -, cancN, -, <)(cancN, [ABX#], cancN, -, <)(cancN, -, fine, N, -)`,

  'somma-binaria': `
(0, [01+], 0, [01+], >)
(0, -, dec, -, <)
(dec, 0, dec, 1, <)
(dec, 1, inc0, 0, <)
(dec, +, pulisci, -, >)
(inc0, [01], inc0, [01], <)
(inc0, +, inc, +, <)
(inc, 1, inc, 0, <)
(inc, [0-], torna, 1, >)
(torna, [01+], torna, [01+], >)
(torna, -, dec, -, <)
(pulisci, 1, pulisci, -, >)
(pulisci, -, fine, -, -)`,

  'rovescia': `
(0, [A..Z], 0, [A..Z], >)
(0, -, inizio, $, <)
(inizio, [A..Z], inizio, [A..Z], <)
(inizio, -, prendi, #, >)
(prendi, -, prendi, -, >)
(prendi, [A..Z], c[A..Z], -, <)
(prendi, $, chiudi, -, <)
(c[A..Z], -, c[A..Z], -, <)
(c[A..Z], #, d[A..Z], #, <)
(d[A..Z], {A..Z}, d[A..Z], {A..Z}, <)
(d[A..Z], -, ritorna, [A..Z], >)
(ritorna, [A..Z], ritorna, [A..Z], >)
(ritorna, #, prendi, #, >)
(chiudi, -, chiudi, -, <)
(chiudi, #, fine, -, -)`,

  'parentesi': `
(0, [\\(X], 0, [\\(X], >)
(0, \\), cerca, X, <)
(0, -, verifica, -, <)
(cerca, X, cerca, X, <)
(cerca, \\(, 0, X, >)
(cerca, -, no, -, >)
(verifica, X, verifica, X, <)
(verifica, \\(, no, \\(, >)
(verifica, -, si, -, >)
(si, [\\(\\)X], si, -, >)
(si, -, fine, S, -)
(no, [\\(\\)X], no, [\\(\\)X], >)
(no, -, cancN, -, <)
(cancN, [\\(\\)X], cancN, -, <)
(cancN, -, fine, N, -)`,

  'conta': `
(0, [1-], s1, [1-], <)
(s1, -, s2, #, <)
(s2, -, vaiS, 0, >)
(vaiS, [01], vaiS, [01], >)
(vaiS, #, cerca, #, >)
(cerca, X, cerca, X, >)
(cerca, 1, inc0, X, <)
(cerca, -, chiudi, -, <)
(inc0, X, inc0, X, <)
(inc0, #, inc, #, <)
(inc, 1, inc, 0, <)
(inc, [0-], vaiS, 1, >)
(chiudi, X, chiudi, -, <)
(chiudi, #, fine, -, -)`,

  'massimo': `
(0, X, 0, X, >)
(0, 1, vaiD, X, >)
(0, #, vinceD, -, >)
(vaiD, 1, vaiD, 1, >)
(vaiD, #, cercaD, #, >)
(cercaD, Y, cercaD, Y, >)
(cercaD, 1, torna, Y, <)
(cercaD, -, vinceS, -, <)
(torna, [1Y#], torna, [1Y#], <)
(torna, X, 0, X, >)
(vinceS, Y, vinceS, -, <)
(vinceS, #, ripS, -, <)
(ripS, [1X], ripS, 1, <)
(ripS, -, fine, -, -)
(vinceD, [1Y], vinceD, 1, >)
(vinceD, -, pulisci, -, <)
(pulisci, 1, pulisci, 1, <)
(pulisci, -, pulisciX, -, <)
(pulisciX, X, pulisciX, -, <)
(pulisciX, -, fine, -, -)`
};
