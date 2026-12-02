# Lab 17: LangSmith și evals

Aceeași redacție TaskFlow din Lab 16 (editor, researcher, writer), acum cu instrumente de măsură. Ideea lab-ului într-o propoziție: **unele probleme ale unui agent nu dau nicio eroare**. Articolul iese, pagina arată bine, doar că titlul e prea lung, o cifră e inventată, se fac de cinci ori mai multe căutări decât trebuie, iar prompt caching nu mai prinde nimic. Le vezi doar dacă măsori.

| Bloc             | Ce facem                                                                    | Unde                     |
| ---------------- | --------------------------------------------------------------------------- | ------------------------ |
| A. Observability | tracing fără cod: trace-ul unei rulări, pe agenți, tools, tokeni, cache     | `/redactie` + LangSmith  |
| B. Evals offline | set de date, evaluatori (cod, traiectorie, LLM judge), experimente v1 vs v2 | `pnpm eval`              |
| C. Producție     | feedback de la om (aprobări), `traceable` pe cron și CMS, threads           | `/aprobari`, `pnpm cron` |

## Simularea: patru probleme, puse intenționat

`VARIANTA=v1` pornește redacția cu patru probleme. `VARIANTA=v2` e varianta reparată (implicită).

| #   | Problema în v1                     | Unde e                                                                                   | Ce o prinde                                                           | Reparația              |
| --- | ---------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------- |
| 1   | skill-ul seo nu se încarcă         | `skills-v1/seo/SKILL.md`: description fără ghilimele, cu «: » în ea (capcana din Lab 16) | `titlu_max_60` pică pe toate; în trace, writer-ul nu citește SKILL.md | ghilimele              |
| 2   | writer-ul inventează cifre         | `PROMPT_WRITER_V1`: «convingător», fără regula «doar fapte din note»                     | `cifre_din_surse` pică pe 3 din 10 subiecte și numește cifra: «93, 5» | o propoziție în prompt |
| 3   | 5 căutări în loc de 1              | `PROMPT_RESEARCHER_V1`: «pe rand, cate o intrebare»                                      | `cautari_putine` (traiectoria, nu rezultatul); costul                 | «O SINGURA cautare»    |
| 4   | prompt caching nu prinde la editor | `lib/redactie/ora-curenta.ts`: ora curentă în system prompt, la fiecare apel             | `cache_editor` = 0%; în trace, `cache_read` 0 pe apelurile editorului | middleware-ul scos     |

Rezultatul simulării (10 subiecte, model fals cu prețurile Haiku 4.5, `pnpm eval --local`):

| Evaluator                                | v1       | v2        |
| ---------------------------------------- | -------- | --------- |
| `cifre_din_surse`                        | 0.70     | 1.00      |
| `titlu_max_60`                           | 0.00     | 1.00      |
| `cautari_putine`                         | 0.00     | 1.00      |
| `linkedin_max_3_fraze`, `ordine_corecta` | 1.00     | 1.00      |
| `relevanta` (judecătorul)                | 0.80     | 0.80      |
| `cost_usd` pe rulare                     | $0.0180  | $0.0113   |
| `procent_cache` / `cache_editor`         | 62% / 0% | 71% / 65% |

Două lucruri de observat:

- `relevanta` rămâne 0.80 și în v2: subiectele 9 («gfhrthgewghtrjh gwefg») și 10 («Reteta de sarmale») primesc un articol despre rapoarte. Redacția nu refuză intrările străine. Nu reparăm azi: e punctul de plecare din Lab 18 (guardrails).
- `procent_cache` pe toată rularea pare în regulă și în v1 (62%). Problema se vede doar pe editor. O medie poate ascunde exact ce cauți.

**Simularea e regizată.** Modelul fals (`verificare/fals-dinamic.ts`) face greșelile sigur, la fiecare rulare, ca să le putem urmări. Cu un model real ele apar mai rar și nu de fiecare dată. Tocmai de aceea măsori pe un set de exemple, eventual cu `--repetari 3`, nu pe o singură rulare.

## Pregătire (o singură dată)

1. Cont LangSmith (planul Developer, gratuit: 5.000 de trace-uri pe lună, păstrate 14 zile). Pe **eu.smith.langchain.com**, o cheie **personală** (Settings, API Keys, prefix `lsv2_pt_`). O cheie de tracing (`lsv2_tr_`) poate doar să trimită trace-uri: demo1 merge, dar `pnpm eval` nu poate crea setul de date și experimentele.
2. Un profil pentru lab, separat, nu în `~/.bash_profile`:

```bash
cat > ~/.llm_lab17 <<'EOF'
export LANGSMITH_TRACING=true
export LANGSMITH_API_KEY=lsv2_pt_...
export LANGSMITH_ENDPOINT=https://eu.api.smith.langchain.com
export LANGSMITH_PROJECT=lab17-redactie
export DATABASE_URL=postgresql://curs:curs@localhost:5432/curs
EOF
```

`LANGSMITH_ENDPOINT` e obligatoriu pentru un cont EU. Fără el, cheia EU pleacă la serverul US și eroarea arată ca o cheie greșită.

Verificare rapidă a cheii și a regiunii (200 = bine):

```bash
source ~/.llm_lab17
curl -s -o /dev/null -w "%{http_code}\n" -H "x-api-key: $LANGSMITH_API_KEY" "${LANGSMITH_ENDPOINT:-https://api.smith.langchain.com}/api/v1/sessions?limit=1"
```

`DATABASE_URL` și Postgres sunt necesare doar pentru blocul C (demo3, de rulat acasă). Demo1 și evaluările merg fără ele.

3. Simularea, fără chei de model și fără cost, într-un al doilea profil:

```bash
cat > ~/.llm_lab17_fals <<'EOF'
export LLM_PROVIDER=openai OPENAI_API_KEY=sk-fals OPENAI_BASE_URL=http://localhost:4010/v1
export OPENAI_MODEL=claude-haiku-4-5 MODEL_IEFTIN=claude-haiku-4-5 MODEL_JUDECATOR=claude-sonnet-4-6
EOF
```

Numele modelelor sunt doar etichete: serverul fals le ignoră, dar `lib/cost.ts` calculează costul cu prețurile Anthropic.

4. Proiectul:

```bash
pnpm install
env -u DATABASE_URL pnpm verifica # 53 de verificări offline, model fals, fără Postgres; nu trimite nimic în LangSmith
```

Pentru blocul C (demo3, webhook, aprobări, cron) e nevoie și de Postgres-ul din Lab 16:

```bash
docker start pg16
source ~/.llm_lab17 && pnpm db    # tabelele + coloana note.run_id; datele din Lab 16 rămân
pnpm verifica                     # acum 76 de verificări (53 fără DATABASE_URL)
```

## Rulare: simularea

```bash
# terminal 1
pnpm server-fals

# terminal 2
source ~/.llm_lab17 && source ~/.llm_lab17_fals
VARIANTA=v1 pnpm eval             # experimentul redactie-v1-... in LangSmith
VARIANTA=v2 pnpm eval             # experimentul redactie-v2-...
```

În LangSmith: **Datasets & Experiments**, setul **lab17-redactie-subiecte**. Bifezi cele două experimente, apoi **Compare**. Pe fiecare rând: scorurile, comentariul evaluatorului (de ce a picat) și trace-ul complet al rulării.

Fără LangSmith (sau fără internet): `pnpm eval --local` afișează aceleași scoruri în terminal.

Repornește `pnpm server-fals` între experimente dacă vrei cifre identice cu tabelul de mai sus. Serverul ține minte cererile 5 minute (ca prompt caching-ul real), deci o a doua rulare imediată iese mai ieftină.

## Bucla: repari câte o problemă și rulezi iar

Varianta v2 e soluția gata făcută. În lab facem drumul pe v1, pas cu pas, cu `VARIANTA=v1` tot timpul. Aceleași pași sunt pe slide-urile 41-46 din deck.

### Înainte de buclă: copia de rezervă

Bucla modifică fișierele v1. Fă o copie, ca să poți reveni la v1 stricat:

```bash
mkdir -p _bucla-original && cp -r skills-v1 lib/redactie/prompturi.ts lib/redactie/agent.ts _bucla-original/
```

### La fiecare pas, aceleași cinci mișcări

1. **Editezi** fișierul și linia din tabelul de mai jos. Salvezi. Fără diacritice: modelul fals caută cuvintele exacte («DOAR fapte din note», «O SINGURA cautare»).
2. **Repornești** serverul fals: în terminalul 1, Ctrl+C, apoi `pnpm server-fals`. Serverul ține minte cererile 5 minute (ca prompt caching-ul real); fără repornire, costul iese mai mic decât ar trebui și comparația nu mai e corectă.
3. **Rulezi**, în terminalul 2: `VARIANTA=v1 pnpm eval --nume <pas>`.
4. **Terminalul**: rândurile `PICA <evaluator>` ale pasului dispar; la final, media coloanei reparate.
5. **LangSmith**: Datasets & Experiments, setul `lab17-redactie-subiecte`, bifezi experimentul anterior și pe cel nou, Compare. Se schimbă o singură coloană.

### Cele patru reparații

| Pas | Fișierul, linia                                                     | Înainte                                                                                   | După                                                                                                       | `--nume`  | Ce se mișcă (măsurat)                                                  |
| --- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------- |
| 0   | nimic                                                               |                                                                                           |                                                                                                            | `initial` | 4 probleme; cost $0.0180, procent_cache 62%, cache_editor 0%           |
| 1   | `skills-v1/seo/SKILL.md`, linia 3                                   | `description: Reguli SEO TaskFlow: titlu sub 60 de caractere`                             | `description: "Reguli SEO TaskFlow: titlu sub 60 de caractere"`                                            | `skill`   | `titlu_max_60` de la 0 la 1; cost $0.0186 (writer-ul citește skill-ul) |
| 2   | `lib/redactie/prompturi.ts`, linia 90 (`PROMPT_WRITER_V1`)          | `...un articol convingator; cifrele il fac credibil:`                                     | `...un articol convingator, folosind DOAR fapte din note:`                                                 | `cifre`   | `cifre_din_surse` de la 0.7 la 1                                       |
| 3   | `lib/redactie/prompturi.ts`, liniile 83-84 (`PROMPT_RESEARCHER_V1`) | cele două rânduri `Cauti cu tool-ul cautaSurse pe rand, ...` și `lansarea, clientii, ...` | un singur rând: `Faci O SINGURA cautare cu tool-ul cautaSurse: intoarce deja toate fragmentele relevante.` | `cautari` | `cautari_putine` de la 0 la 1; cost $0.0158 (-15%)                     |
| 4   | `lib/redactie/agent.ts`, linia 148 (`creeazaRedactia`)              | `middleware: v === "v1" ? [oraCurentaInPrompt] : [],`                                     | `middleware: [],`                                                                                          | `cache`   | `cache_editor` de la 0% la 65%; procent_cache 71%; cost $0.0112 (-29%) |

Fiecare reparație mișcă exact coloana ei. Asta face un set de evaluatori util: când ceva se strică, știi ce. La pasul 4 nu dispare nicio linie `PICA`: cache-ul nu e o notă, e o măsură.

În LangSmith, după fiecare pas:

- pasul 1: în trace, sub `task: writer`, apare `read_file` pe `/skills/seo/SKILL.md`;
- pasul 2: celulele roșii din `cifre_din_surse` (subiectele 2, 3, 6) devin verzi;
- pasul 3: în trace, sub `task: researcher`, un singur `cautaSurse`;
- pasul 4: pe apelurile editorului (direct sub rădăcină), «Cache hit rate» peste 0%.

### Dacă un pas nu mișcă nimic

Fișierul nu e salvat, serverul fals nu a fost repornit sau reparația are diacritice.

### După buclă: înapoi la v1 stricat

```bash
cp -r _bucla-original/skills-v1 . && cp _bucla-original/prompturi.ts _bucla-original/agent.ts lib/redactie/
VARIANTA=v1 pnpm eval --local     # trebuie să dea iar titlu_max_60 0.00
```

## Rulare: model real

```bash
source ~/.llm_lab17 && source ~/.llm_anthropic     # LLM_PROVIDER=anthropic, ANTHROPIC_MODEL=claude-haiku-4-5
export MODEL_IEFTIN=claude-haiku-4-5 MODEL_JUDECATOR=claude-sonnet-4-6
VARIANTA=v1 pnpm eval --primele 3                   # întâi 3 subiecte, ca să vezi costul
```

Cost estimat din simulare: în jur de $0.02 pe subiect pentru redacție plus un apel Sonnet pentru judecător, deci ~$0.2-0.3 pentru 10 subiecte. Estimare, nu măsurătoare: costul real îl vezi în LangSmith, pe experiment.

Cu un model real problemele 2 și 3 pot să nu apară la fiecare rulare (modelul poate să nu inventeze, poate să caute o dată). Problemele 1 și 4 sunt mecanice și apar sigur.

## Rulare: blocul C (producție)

```bash
source ~/.llm_lab17 && source ~/.llm_lab17_fals   # sau profilul cu model real
pnpm dev                                           # /redactie, /aprobari
pnpm cron                                          # alt terminal
```

- `/redactie`: fiecare rulare e un trace numit `redactie-demo1`, cu tag-ul variantei.
- webhook (curl din Lab 16), apoi `/aprobari`, apoi Aprobă / Editează / Respinge. Decizia ajunge în LangSmith ca feedback `aprobare_om` (1 / 0.5 / 0, cu motivul) pe trace-ul `redactie-nota`. Rularea inițială și reluarea după aprobare apar împreună în tab-ul **Threads** (după `thread_id`).
- `pnpm cron`: fiecare publicare e un trace `publica-programare`, cu încercările la CMS (`cms.publica`) ca pași, cele eșuate marcate cu eroare.

## Structura (ce e nou față de Lab 16)

```
lib/
  varianta.ts              NOU: v1 / v2
  redactie/
    prompturi.ts           + PROMPT_RESEARCHER_V1, PROMPT_WRITER_V1, PROMPT_EDITOR_EVAL
    ora-curenta.ts         NOU: middleware-ul din v1 (ora în system prompt)
    agent.ts               alege prompturile, folderul de skill-uri și middleware-ul după variantă
  pasi.ts                  + apeluri (traiectoria) și tokenii pe agent
  evaluari/
    set-date.ts            NOU: cele 10 subiecte, cifrele permise
    tinta.ts               NOU: o rulare a redacției, cu traiectoria și consumul
    evaluatori.ts          NOU: 7 evaluatori + 2 măsuri
    judecator.ts           NOU: LLM-as-judge, cu grilă și parsare defensivă
    feedback.ts            NOU: decizia omului ca feedback în LangSmith
  automatizare/
    redactie-automata.ts   + runId, runName, tags, metadata; feedback în decide()
    publicare.ts           + traceable pe publicare și pe CMS
    db.ts, note.ts         + coloana run_id
skills-v1/seo/SKILL.md     skill-ul stricat (fără ghilimele)
evaluari/ruleaza.ts        pnpm eval: LangSmith sau --local
verificare/
  fals-dinamic.ts          NOU: modelul fals care răspunde după subiect și variantă; prompt caching simulat
  test-lab17.ts            partea E (Lab 17) + testele din Lab 16
```

## Capcane, verificate

| Capcana                                                          | Ce se întâmplă                                                                                   | Ce faci                                                 | Unde                                                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | --------------------------------------------------------- |
| cont EU fără `LANGSMITH_ENDPOINT`                                | cheia ajunge la serverul US: eroare care pare de autentificare                                   | `LANGSMITH_ENDPOINT=https://eu.api.smith.langchain.com` | `~/.llm_lab17`                                            |
| `createFeedback(runId, key, {...})`                              | formă deprecated în langsmith 0.11.1; pe unele servere aruncă eroare fără proiect (citit în cod) | forma cu obiect și `sessionId` = id-ul proiectului      | `lib/evaluari/feedback.ts`                                |
| cron trasat la fiecare tur                                       | 1.440 de trace-uri pe zi, aproape toate goale; planul gratuit (5.000/lună) se termină în 4 zile  | `traceable` doar pe publicările reale                   | `lib/automatizare/publicare.ts`                           |
| ora curentă (sau orice valoare care se schimbă) în system prompt | prefixul nu mai e identic: 0 tokeni din cache, fără nicio eroare                                 | valorile variabile la final, în mesaj, nu în prefix     | `lib/redactie/ora-curenta.ts`                             |
| o medie pe toată rularea                                         | `procent_cache` 62% în v1 pare bun; editorul are 0%                                              | măsoară pe agent (`cache_editor`)                       | `lib/evaluari/evaluatori.ts`                              |
| judecătorul răspunde text, nu JSON                               | crash la `JSON.parse` și experimentul se oprește                                                 | regex pe `{...}`, scor `null` cu motiv                  | `lib/evaluari/judecator.ts`                               |
| titlul repetă subiectul                                          | un judecător naiv vede cuvintele subiectului și dă 1                                             | judecătorul notează conținutul, nu titlul (grila)       | `lib/evaluari/judecator.ts`, `verificare/fals-dinamic.ts` |
| `runName` în opțiunile `stream()`                                | tipurile din `createDeepAgent` nu-l listează (eroare TS), deși LangGraph îl folosește            | obiect separat, întins cu `...`                         | `app/api/redactie/route.ts`                               |
| `path.join(cwd, v1 ? "a" : "b")`                                 | `next build` include tot proiectul în server (warning)                                           | două constante cu căi fixe                              | `lib/redactie/agent.ts`                                   |
| middleware pe `createDeepAgent`                                  | ajunge la editor și la general-purpose, nu la researcher și writer (citit în cod, 1.15.1)        | middleware pe subagent, în declarația lui               | `lib/redactie/agent.ts`                                   |

## Verificat prin rulare

- `pnpm verifica`: 76/76 cu Postgres 16, 53/53 fără `DATABASE_URL`, model fals.
- `tsc --noEmit`, `next build` fără warning-uri.
- `pnpm eval --local` pe v1 și v2 (tabelul de sus) și bucla în 4 pași (fiecare reparație mișcă exact coloana ei).
- Calea LangSmith din `pnpm eval` (crearea setului, `evaluate()`, trace-uri, experiment), `traceable` și `createFeedback`, contra unui server LangSmith **simulat** local: cererile pleacă, fără erori.
- `runId` și `runName` din config ajung pe rularea rădăcină (callback, în test). `thread_id` e copiat în metadata (citit în codul LangGraph).
