# Ricerca: funzioni di shortener e link-in-bio

Dicembre 2026. Copre i prodotti principali, non ogni servizio esistente. Le fonti sono in gran parte recensioni di terzi e pagine commerciali: prezzi e piani sono instabili, quindi non li riporto. Le voci segnate con † vengono da conoscenza generale, non verificata con le ricerche.

Effort: **S** = piccola e isolata, **M** = schema + API + UI, **L** = cambia l'architettura o porta nuovi obblighi (GDPR, abusi).

## Cosa abbiamo già

- **Shortener:** codici custom, alias con promozione, tag, preferiti, ricerca e ordinamento, QR (semplice o con logo, anche trasparente), click e unici stimati per ora/giorno/mese, paese, scope per alias e dalla bio, REST API con OpenAPI, niente cookie.
- **Bio:** 8 temi e opzioni di stile, layout bento o lista, blocchi link/social/sezione/testo/copia/immagine, programmazione (da/a), blocco in evidenza, card repository GitHub/GitLab/Codeberg, vCard, share con QR, immagine OG, visite e CTR, editor con undo.

Programmazione, vCard, bento e QR della pagina, che altrove sono spesso a pagamento, ci sono già.

## I concorrenti

| Prodotto | Cosa fa di interessante |
| --- | --- |
| [Dub](https://dub.co/) | Deep link nelle app, targeting per paese e device, A/B test, password, scadenza, cloaking, conversion tracking. Open source. |
| [Bitly](https://bitly.com/blog/bitly-vs-cuttly/) | Riferimento generalista: analytics, integrazioni, bulk CSV nei piani alti. |
| [Rebrandly](https://www.rebrandly.com/blog/best-url-shorteners) | Link brandizzati, ruoli di team, webhook. |
| [BL.INK, Short.io, T.ly, TinyURL](https://linklyhq.com/blog/best-url-shorteners) | BL.INK enterprise (audit, SSO); gli altri puntano su prezzo e semplicità. |
| [Linkly](https://linklyhq.com/features/list) | Webhook, import bulk. |
| [Sink](https://github.com/ccbikai/Sink) | Slug e metadati OpenGraph generati con AI, scadenza, password, pagina di avviso, estensione, Raycast, Apple Shortcuts. |
| [Shlink, YOURLS, Kutt](https://lenkli.com/blog/url-shorteners/open-source-url-shorteners-compared) | Self-hosted: API/CLI, più domini, plugin, password e scadenza. Shlink ha anche regole di redirect e limite di visite †. |
| [Linktree](https://linktr.ee/features) | Lock sui link, programmazione, raccolta email, vendita, auto-reply Instagram, analytics per link, piattaforma e device. |
| [Beacons, Stan Store](https://mysocial.io/blog/top-3-linktree-alternatives/) | Orientati a vendere: store, media kit, email, corsi. |
| Bento | Griglia con embed ricchi. [Chiuso a febbraio 2026](https://alternativeto.net/news/2025/12/bento-to-shut-down-in-2026-as-linktree-takes-over-and-offers-migration-path). |

## Proposte: shortener

| Funzione | Cosa fa | Effort | Note per il nostro codice |
| --- | --- | --- | --- |
| Durata e scadenza | Online per N ore, oppure da/fino a una data, con destinazione di riserva | M | Colonne su `urls`. La data va controllata nella route, non solo nel risultato in cache. |
| Inoltro query string | `/x?utm_source=cv` arriva alla destinazione | S | Unire i parametri nella route, escludendo `src`. |
| Builder UTM | Campi UTM nel dialog di creazione | S | Solo UI. |
| Sorgente QR | Distingue le scansioni dai click | S | `?src=qr` e un nuovo scope, come `-2` per la bio. |
| QR in SVG e colori | QR stampabile e coordinato | S | `qr-config.ts`. |
| Pagina di anteprima `/x+` † | Mostra dove porta il link prima di aprirlo | S | Il `+` oggi è un codice non valido, quindi non collide. |
| Export CSV | Link e statistiche scaricabili | S | |
| Import CSV | Crea molti link insieme | M | Riusa `createUrlSchema`. |
| Anteprima social custom | Titolo, descrizione e immagine per link | M | I bot ricevono HTML con meta tag, gli altri il 307. |
| Referrer e device | Da dove arrivano i click e con cosa | M | Solo aggregati (dominio del referrer, categoria device). Va aggiornata la privacy policy: oggi il referrer non è salvato. |
| Controllo link rotti | Segnala destinazioni che non rispondono | M | Cron Vercel; bloccare indirizzi privati (SSRF). |
| Token API | Crea link da Shortcuts, Raycast, CLI | M | Oggi l'API accetta solo la sessione OIDC. Token con scope, salvati come hash. |
| Password sul link | Chiede una password prima del redirect | M | Serve rate limit. |
| Limite di click | Link monouso o a N click | M | Il controllo va fatto in modo atomico prima del redirect, non in `after()`. |
| Redirect per paese/device | Es. App Store o Play Store | L | Il paese lo abbiamo già; complica la cache. |

## Proposte: bio

| Funzione | Cosa fa | Effort | Note |
| --- | --- | --- | --- |
| Click per blocco | Sapere quale card viene cliccata | M | Oggi si contano solo i click degli short link: i `direct_url` sfuggono, quindi il CTR è sottostimato. |
| Embed YouTube/Spotify | Player dentro la card | M | Caricarli solo al click, per non introdurre cookie di terzi. |
| Countdown | Conto alla rovescia verso un evento | S | Nuovo tipo di blocco (aggiornare il constraint). |
| Stelle e linguaggio GitHub | Card repo con dati veri | S/M | La card repo esiste già; serve fetch lato server con cache. |
| Ultimo contenuto automatico | Ultimo video, post o repo da RSS/API | M | |
| SEO | JSON-LD `Person`, sitemap, robots | S | |
| Bio IT/EN | Versione in base alla lingua del visitatore | M | |
| Più pagine | Es. `/cv` o una pagina per evento | M | `is_root` esiste già nello schema. |
| Blocco prenotazione | Link o embed Cal.com | S/M | |

## Deciso

Si implementa tutto, tranne quanto elencato in "Cosa salterei" e la parte contatti (form contatti e newsletter).

In più: durata del link ("online da ora per 4 ore"), con scelte rapide e durata libera, oltre alle date di inizio e scadenza. La scadenza si può prolungare, togliere o anticipare.

## Ordine di lavoro

1. Durata, attivazione, scadenza, limite di click, password.
2. Inoltro query, builder UTM, sorgente QR, QR in SVG e colori, anteprima `/x+`, export e import CSV.
3. Click per blocco, referrer e device (con privacy policy), controllo link rotti.
4. Token API, anteprima social custom, redirect per paese/device.
5. Bio: embed, countdown, prenotazione, stelle GitHub, ultimo contenuto, SEO, IT/EN, più pagine.

## Cosa salterei

Vendita di prodotti, corsi e affiliazioni, auto-reply Instagram, A/B test, conversion tracking, deep linking mobile, team e SSO enterprise: servono a marketer e creator che vendono, non a uno shortener privato. Anche lo slug generato con AI aggiunge una dipendenza per poco guadagno.
