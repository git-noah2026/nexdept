# NEXDEPT by Andrerer – Schuldenübersicht

Die **Schuldenliste** der NEX-Familie (NEXCOUNT = Buchhaltung, NEXLOGISTIC = Lager, NEXpay = Kassa):
Wo habe ich Schulden – und wer hat Schulden bei mir? Eintragen in Sekunden, alles auf einen Blick.

Teil der NEX-Familie – **ein Andrerer-Konto für alle Apps**. Anders als die anderen Apps ist NEXDEPT
**persönlich**: keine Firma, kein Team – jede Person sieht nur ihre eigenen Einträge.

## Funktionen

| Bereich        | Was es kann |
|----------------|-------------|
| **Übersicht**  | Summen „Ich schulde“, „Mir wird geschuldet“ und die Bilanz; zwei Listen *Wo habe ich Schulden?* / *Wer hat Schulden bei mir?* – überfällige zuerst, Suche nach Person oder Zweck |
| **Erfassen**   | Richtung wählen, Person, Betrag – fertig. Optional Zweck, Datum, „Zurückzahlen bis“ und Notiz. Personen werden vorgeschlagen, Schreibweisen vereinheitlicht („anna huber“ → „Anna Huber“). Taste **N** oder **+** am Handy |
| **Bar / Digital / Divers** | Bei Schuld und Rückzahlung wählbar. **Bar** mit Stückelung (Anzahl je Schein/Münze, 500 € bis 1 ct) – die Summe füllt den Betrag automatisch und muss genau stimmen. **Digital** mit Angabe wie (Überweisung, PayPal …), **Divers** mit Beschreibung |
| **Kontodaten** | Je Person Kontoinhaber:in, IBAN (mit Prüfziffer-Kontrolle), BIC, Bank – direkt beim Erfassen oder auf der Personenseite. Eigene Kontodaten unter *Mein Konto*. In der Detailansicht „Überweisen an …“ bzw. „Deine Kontodaten zum Weitergeben“ mit Kopieren-Knopf |
| **Zahlungen**  | Teilzahlungen erfassen (inkl. Zahlungsart und Stückelung), „Alles beglichen“ mit einem Klick, Zahlungen wieder löschen – der offene Betrag wird immer aus Betrag − Zahlungen berechnet |
| **Bestätigungen drucken** | In der Detailansicht (Drucker-Symbol): **Schuldbestätigung** beim Aufnehmen, **Begleichungsbestätigung** wenn alles bezahlt ist, **Quittung** je Zahlung – mit Betrag in Worten, Stückelung, Kontodaten und Unterschriftsfeldern. Papier **A4** oder **Bonrolle 80 / 58 mm** (Kassen-/Thermodrucker; die Seitenlänge passt sich dem Bon an) |
| **Personen**   | Saldo je Person („Max schuldet dir 70 €“ / „Du schuldest Anna 25,50 €“), Detailseite mit allen offenen und erledigten Einträgen, **gegenseitig verrechnen** |
| **Erledigt**   | Beglichene Schulden zum Nachschauen, Filter nach Richtung |
| **Konto**      | Name, E-Mail, Passwort, Hell/Dunkel, CSV-Export (Excel) |

Live-Updates zwischen allen Geräten über Supabase Realtime, installierbar als App (PWA).

**Korrekt rechnen:** Beträge werden in Cent (ganze Zahlen) gespeichert und gerechnet – keine
Rundungsfehler wie 0,1 + 0,2 = 0,30000000000000004. Zahlungen können nie höher als der offene Betrag sein,
und ein Betrag kann nicht unter das bereits Bezahlte gesenkt werden.

## Technik

| Teil          | Dienst |
|---------------|--------|
| Anmeldung     | **Supabase Auth** – dasselbe Projekt wie NEXCOUNT (`xrzovtfaqthaxucaoale`) |
| Datenbank     | **Supabase Postgres**, Tabelle `nd_records` mit Row Level Security (`supabase/migrations/`) |
| Live-Updates  | **Supabase Realtime** auf `nd_records` |
| Oberfläche    | **Cloudflare Workers** (statische Dateien aus `public/`), aus GitHub veröffentlicht |

### Datenmodell

- `nd_records (user_id, collection, id, data, deleted)` – Sammlungen `debts` und `settings`.
  Zugriff nur auf Zeilen mit `user_id = auth.uid()` (lesen, anlegen, ändern); gelöscht wird weich.
- Eine Schuld (`debts`):
  `{ dir: 'owe' | 'owed', person, amount (Cent), method, cash, detail, title, date, due, note, payments: [{ id, date, amount (Cent), method, cash, detail, note }] }`
  – `owe` = ich schulde, `owed` = mir wird geschuldet. Offen = `amount − Σ payments`.
  `method`: `cash` | `digital` | `other` (intern `offset` = verrechnet); `cash` = Stückelung `{ "<Cent>": Anzahl }`.
- Kontodaten (`settings`): je Person `acct_<Hash des Namens>` `{ kind: 'account', key, name, holder, iban, bic, bank }`, eigene unter `myaccount`.

## GitHub ⇄ Cloudflare ⇄ Supabase

```
git push (main)
   ├─ .github/workflows/deploy.yml    → prüft die Skripte, veröffentlicht zu Cloudflare → https://nexdept.andrerer.org
   └─ .github/workflows/supabase.yml  → spielt neue Dateien aus supabase/migrations/ in Supabase ein
```

Wie NEXLOGISTIC führt NEXDEPT ein eigenes Migrationsprotokoll (`nexdept_meta.migrations`,
[`scripts/migrate.mjs`](scripts/migrate.mjs)), damit sich die Apps im gemeinsamen Supabase-Projekt nicht in die Quere kommen.

### Einmalige Einrichtung

1. **Secrets** im Repo: `SUPABASE_ACCESS_TOKEN`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (wie bei NEXLOGISTIC).
   Danach **Actions → „Supabase-Datenbank“ → Run workflow** – oder `supabase/migrations/20261120100000_nexdept_init.sql`
   einmal im Supabase **SQL Editor** ausführen (wiederholbar).
2. **Domain:** `wrangler.jsonc` legt `nexdept.andrerer.org` beim ersten Deploy als Custom Domain an.
3. **Supabase → Authentication → URL Configuration → Redirect URLs:** `https://nexdept.andrerer.org/**` ergänzen.
4. [`public/config.js`](public/config.js) enthält *Project URL* und *Publishable key* (öffentlich gedacht).
   Niemals den `secret`/`service_role` Key ins Repo schreiben!

## Lokal entwickeln

```bash
npm install
npm run dev                                  # http://localhost:8791
SUPABASE_ACCESS_TOKEN=… npm run migrate      # Migrationen von lokal aus einspielen
```

Neue Datenbank-Änderung: neue Datei `supabase/migrations/<JJJJMMTThhmmss>_<name>.sql` anlegen und pushen –
bestehende Migrationen nie nachträglich ändern.
