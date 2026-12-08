# TMS2 · Turing Machine Simulator 2

Il simulatore di macchine di Turing per la scuola, ripensato da capo.
Si scrivono le quintuple, come nel simulatore usato in classe e nelle gare
([turingsimulator.net](https://www.turingsimulator.net)), e si guarda la
macchina lavorare sul nastro: un passo alla volta, avanti e **indietro**, con
il diagramma degli stati che si accende mentre la macchina gira.

Funziona nel browser, anche senza connessione, e non raccoglie dati: i
programmi restano salvati nel browser di chi li scrive.

Creato da **Earl Denver Balitaan Manalili** e **Davide Scozzi**.

## Che cosa fa

- **Quintuple compatibili** con il simulatore della scuola: stessa sintassi
  `(stato, letto, nuovo stato, scritto, movimento)`, stesse classi di
  caratteri (`[A..Z]`, `{..}`, `^`), stato iniziale `0`, cella vuota `-`,
  commenti `#`. Lo stesso programma fa gli stessi passi e dà lo stesso
  risultato (verificato con migliaia di programmi casuali, vedi sotto).
- **Errori spiegati**: ogni errore indica la riga e dice come correggerlo; gli
  avvisi segnalano regole ripetute e stati irraggiungibili.
- **Nastro animato** con lo stato sopra la testina, una frase che racconta
  ogni passo, la barra del tempo per andare a un passo qualsiasi e le
  velocità da 0 a 10 più Max, come nel simulatore della scuola.
- **Diagramma degli stati modificabile**: si trascinano gli stati, si creano
  transizioni trascinando dal `+`, si modificano le frecce. Ogni modifica
  diventa una quintupla nell'editor.
- **Tabella** stati × simboli, modificabile con un clic, e **traccia**
  spazio-tempo di tutta la computazione.
- **14 esercizi con verifica** su tre livelli, con casi di prova controllati
  come nelle gare (nastro finale senza celle vuote agli estremi, al massimo
  100.000 passi). Anche i propri programmi possono avere casi di prova.
- **Macchine a più nastri** (fino a 6), un'estensione di TMS2:
  `(stato, letto1, letto2, nuovo, scritto1, scritto2, mov1, mov2)`.
- **Condivisione** con un link che contiene tutto il programma (niente
  server) e con il codice QR, anche a tutto schermo.
- **Modalità LIM** per spiegare alla lavagna, tema scuro e chiaro, versione
  per telefono e tablet, guida in italiano con esempi da provare.

## Come si usa

È un sito statico: basta servire la cartella del progetto.

```bash
python3 -m http.server 8080
```

Poi apri <http://localhost:8080/> per la pagina di presentazione oppure
<http://localhost:8080/app/> per il simulatore.

La pagina di presentazione (`index.html`) usa lo stesso motore del
simulatore: la macchina che conta in binario in cima alla pagina, la
quintupla che si scompone scorrendo e gli esempi da provare girano davvero.

## Pubblicazione su GitHub Pages

Il sito è statico e non va compilato: GitHub Pages può servire il
repository così com'è. In *Settings → Pages* scegli *Deploy from a branch*,
il branch con il codice e la cartella `/ (root)`. Il file `.nojekyll` evita
che GitHub elabori i file con Jekyll.

In alternativa, con la sorgente *GitHub Actions*, il workflow in
`.github/workflows/pages.yml` esegue i test e pubblica il sito a ogni push
su `main`.

## Struttura

```
index.html            pagina di presentazione
assets/
  css/landing.css     stile della presentazione
  js/landing.js       macchine e animazioni della presentazione
  img/                schermate del simulatore
app/
  index.html          pagina dell'applicazione
  css/app.css         stile (tema scuro e chiaro, telefono, LIM)
  js/engine.js        motore: parser delle quintuple e simulatore
  js/editor.js        editor con evidenziazione ed errori
  js/tape.js          nastro animato
  js/diagram.js       diagramma degli stati modificabile
  js/layout.js        disposizione automatica del diagramma
  js/table.js         tabella delle transizioni
  js/trace.js         traccia spazio-tempo
  js/examples.js      esempi commentati
  js/exercises.js     esercizi con i casi di prova
  js/guide.js         guida
  js/share.js         link e codici QR
  js/app.js           collega tutte le parti
  sw.js               funzionamento offline
tools/
  test-engine.js      test del motore, degli esempi e degli esercizi
  solutions.js        soluzioni di riferimento degli esercizi
  reference/          motore originale di JSTMSimulator, per il confronto
```

## Test

```bash
node tools/test-engine.js
```

Il test confronta il motore di TMS2 con quello originale di JSTMSimulator su
migliaia di programmi e nastri generati a caso (errori con la loro riga,
numero di passi, stato finale e nastro finale devono coincidere), poi
controlla che ogni esempio dia il risultato dichiarato e che ogni esercizio
sia risolto dalla sua soluzione di riferimento. Con `ITER=40000` il confronto
usa più programmi.

## Crediti

La sintassi e il comportamento delle quintuple seguono **JSTMSimulator** di
Vittorio Gambaletta (licenza MIT). Caratteri, libreria QR e relative licenze
sono elencati in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Licenza

TMS2 è di Earl Denver Balitaan Manalili e Davide Scozzi ed è rilasciato con licenza MIT:
puoi usarlo, modificarlo e ridistribuirlo, anche a scuola, purché resti la nota
di copyright. Il testo completo è in [LICENSE](LICENSE). I componenti di terze
parti mantengono le loro licenze, elencate in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
