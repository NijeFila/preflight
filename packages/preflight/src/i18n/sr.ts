import type { Catalog } from './messages.js';
import { srAdvisor } from './sr-advisor.js';
import { srPrompts } from './sr-prompts.js';

const core: Omit<Catalog, keyof typeof srAdvisor | keyof typeof srPrompts> = {
  'runtime.node': 'Node.js',
  'runtime.php': 'PHP',
  'runtime.python': 'Python',
  'runtime.go': 'Go',
  'runtime.rust': 'Rust',
  'runtime.ruby': 'Ruby',
  'runtime.hugo': 'Hugo',
  'engine.mysql': 'MySQL',
  'engine.mariadb': 'MariaDB',
  'engine.postgresql': 'PostgreSQL',
  'engine.sqlite': 'SQLite',
  'engine.mongodb': 'MongoDB',
  'engine.redis': 'Redis',
  'engine.sqlserver': 'SQL Server',
  'provider.vercel': 'Vercel',
  'provider.netlify': 'Netlify',
  'provider.cloudflare': 'Cloudflare',
  'provider.firebase': 'Firebase',
  'provider.fly': 'Fly.io',
  'provider.render': 'Render',
  'provider.railway': 'Railway',
  'provider.heroku': 'platforme u stilu Heroku-a (Procfile)',
  'provider.google-app-engine': 'Google App Engine',
  'provider.aws-amplify': 'AWS Amplify',
  'provider.serverless-framework': 'Serverless Framework',
  'provider.github-pages': 'GitHub Pages',

  'category.static': 'Statički hosting',
  'category.shared': 'Klasični deljeni hosting',
  'category.php': 'Hosting za PHP aplikacije',
  'category.node': 'Hosting za Node.js aplikacije',
  'category.python': 'Hosting za Python aplikacije',
  'category.container': 'Hosting za kontejnere',
  'category.managed': 'Server sa održavanjem',
  'category.vps': 'VPS bez održavanja',
  'category.static.description':
    'Služi gotove HTML, CSS, JavaScript fajlove i slike. Na serveru se ništa ne izvršava, pa je brz, jeftin i ne traži održavanje.',
  'category.shared.description':
    'Hosting nalog sa kontrolnim panelom: PHP, MySQL baze, e-pošta i više sajtova. Odgovara WordPress-u i većini manjih sajtova.',
  'category.php.description':
    'Hosting prilagođen PHP aplikacijama kao što su Laravel i Symfony, sa SSH pristupom, Composer-om, postavljanjem preko Git-a, zakazanim zadacima i radnicima za redove poslova.',
  'category.node.description':
    'Stalno pokreće Node.js server, za aplikacije napravljene sa Express-om, Next.js-om, Nuxt-om, NestJS-om i sličnim alatima.',
  'category.python.description': 'Stalno pokreće Python veb aplikaciju (Django, Flask, FastAPI).',
  'category.container.description':
    'Pokreće aplikaciju iz kontejnerske slike, bez obzira na jezik u kom je napisana.',
  'category.managed.description':
    'Vaš server koji provajder instalira, štiti, ažurira i bekapuje. Za veće sajtove, kada ne želite sami da administrirate server.',
  'category.vps.description':
    'Virtuelni server pod vašom potpunom kontrolom. Na njemu može da radi bilo šta, ali sve sami instalirate, štitite i održavate.',

  'detect.ambiguous':
    'Postoje oprečni tragovi za {role, select, frontend {frontend okvir} backend {backend okvir} meta-framework {full-stack okvir} static-site-generator {generator sajta} build-tool {alat za build} cms {sistem za upravljanje sadržajem} other {okvir}}: {candidates}. Preflight ne može da utvrdi koji projekat zaista koristi.',

  'next.server.export':
    "Podešen je statički izvoz (output: 'export'): `next build` pravi obične fajlove i u produkciji ne radi nikakav server.",
  'next.server.standalone':
    "Projekat je podešen za samostalni Node.js server (output: 'standalone').",
  'next.server.features':
    '{count, plural, one {# funkcija se izvršava} few {# funkcije se izvršavaju} other {# funkcija se izvršava}} na serveru pri svakom zahtevu, pa je sajtu potreban pokrenut Node.js server.',
  'next.server.default':
    'Bez statičkog izvoza, Next.js se pokreće komandom `next start`, a to je Node.js server. Nije pronađena nijedna funkcija koja zahteva server, pa je statički izvoz verovatno moguć.',
  'next.blocker.api-route': 'API ruta {path} se izvršava na serveru za svaki zahtev.',
  'next.blocker.route-handler':
    'Route handler {path} obrađuje {detail} zahteve u trenutku zahteva.',
  'next.blocker.server-action': 'Server Actions u {path} se izvršavaju na serveru kada se pozovu.',
  'next.blocker.middleware': 'Middleware {path} se izvršava na serveru pre zahteva.',
  'next.blocker.server-rendered-page':
    '{path} se renderuje na serveru za svaki zahtev (API-ji koji čitaju zahtev, getServerSideProps ili i18n rutiranje).',
  'next.blocker.server-function': 'Iz package.json se pokreće sopstveni server ({detail}).',
  'next.blocker.incremental-regeneration':
    '{path} koristi revalidaciju (ISR), za koju je potreban server koji ponovo generiše stranice.',
  'next.change.enable-export':
    "Postavite `output: 'export'` u next.config da bi build napravio statičke fajlove.",
  'next.change.images-unoptimized':
    'Projekat koristi next/image. Postavite `images.unoptimized` na `true` ili koristite sopstveni loader slika, jer statički izvoz nema server za optimizaciju slika.',
  'next.change.generate-static-params':
    'Dodajte generateStaticParams u dinamičku rutu {path} kako bi se sve njene stranice napravile tokom build-a.',
  'next.change.config-routing':
    '`{feature}` iz next.config ne važi za statički izvoz; ta pravila treba podesiti u konfiguraciji hostinga.',
  'next.change.output-computed':
    'Podešavanje `output` u next.config se izračunava tokom build-a; proverite koja vrednost važi za produkciju.',

  'nuxt.server.generate':
    'Sajt se generiše unapred (`nuxt generate`, SPA režim ili statički preset); u produkciji ne radi nikakav server.',
  'nuxt.server.routes':
    'Za {count, plural, one {# serversku rutu} few {# serverske rute} other {# serverskih ruta}} u server/ potreban je Nuxt server u trenutku zahteva.',
  'nuxt.server.default':
    '`nuxt build` pravi Node.js server. Serverske rute nisu pronađene, pa `nuxt generate` verovatno može da napravi statički sajt.',
  'nuxt.blocker.server-route': 'Serverska ruta {path} se izvršava na serveru.',
  'nuxt.change.generate': 'Pokrenite build sa `nuxt generate` da biste dobili statičke fajlove.',

  'spa.server.none':
    'Build pravi statičke fajlove (HTML, JavaScript, CSS); u produkciji se na serveru ne izvršava nikakav kod.',
  'angular.server.ssr':
    'Uključeno je renderovanje na serveru, pa aplikacija radi kao Node.js server.',
  'angular.change.static-output':
    'Isključite renderovanje na serveru ili koristite statički režim izlaza da biste postavili statičke fajlove.',
  'sveltekit.server.static':
    'Podešen je adapter-static; sajt se unapred renderuje u statičke fajlove.',
  'sveltekit.server.node': 'Podešen je adapter-node; aplikacija radi kao Node.js server.',
  'sveltekit.server.adapter': 'Podešen je adapter-{adapter}, koji je namenjen određenoj platformi.',
  'sveltekit.change.adapter':
    'adapter-{adapter} je namenjen jednoj platformi; za drugi hosting koristite adapter-node ili adapter-static.',
  'sveltekit.change.adapter-static':
    'Pređite na @sveltejs/adapter-static da biste postavili statičke fajlove.',
  'sveltekit.change.prerender':
    'Dodajte `export const prerender = true` u osnovni +layout da bi se sve stranice unapred renderovale, ili podesite rezervnu stranicu.',
  'sveltekit.blocker.endpoint':
    'Endpoint {path} prima podatke u trenutku zahteva i ne može da se unapred renderuje.',
  'sveltekit.blocker.server-file': '{path} se izvršava na serveru.',
  'astro.server.static':
    'Astro podrazumevano pravi statičke stranice; u produkciji ne radi nikakav server.',
  'astro.server.on-demand':
    'Neke stranice se renderuju na zahtev (adapter: {adapter}), za šta je potreban server.',
  'astro.blocker.on-demand': '{path} isključuje unapred renderovanje (`prerender = false`).',
  'astro.blocker.server-output': "`output: 'server'` renderuje svaku stranicu na zahtev.",
  'gatsby.server.static': 'Gatsby pravi statičke stranice; u produkciji ne radi nikakav server.',
  'gatsby.server.features':
    'Za {count, plural, one {# funkciju} few {# funkcije} other {# funkcija}} potreban je server u trenutku zahteva.',
  'gatsby.blocker.function': 'Gatsby Function {path} se izvršava na serveru.',
  'gatsby.blocker.ssr': '{path} koristi getServerData (renderovanje na serveru).',
  'gatsby.blocker.dsg': '{path} odlaže generisanje stranica do trenutka zahteva (DSG).',
  'react-router.server.spa':
    'Podešen je SPA režim (`ssr: false`); build pravi statičke fajlove i u produkciji ne radi nikakav server.',
  'react-router.server.ssr':
    '{framework} renderuje stranice na Node.js serveru u trenutku zahteva.',
  'react-router.blocker.server-export':
    '{path} izvozi loader ili action, koji se izvršava na serveru pri svakom zahtevu.',
  'react-router.blocker.spa-export':
    '{path} izvozi loader ili action, što SPA režim ne dozvoljava; umesto njih koristite clientLoader i clientAction.',
  'react-router.change.spa-mode':
    'Podesite `ssr: false` u {config} da biste napravili aplikaciju na jednoj stranici kojoj nije potreban server.',
  'react-router.change.remix-vite':
    'Pređite na Remix Vite dodatak i podesite `ssr: false` (SPA režim) da biste dobili statičke fajlove.',
  'ssg.server.none': 'Generator sajta pravi statičke fajlove; u produkciji ne radi nikakav server.',
  'static.server.none': 'Ovo su gotovi fajlovi; mogu da se postave takvi kakvi jesu.',

  'wordpress.server': 'WordPress radi na PHP-u, sa MySQL ili MariaDB bazom.',
  'wordpress.blocker.dynamic': 'WordPress pravi stranice pomoću PHP-a pri svakom zahtevu.',
  'laravel.server': 'Laravel radi na PHP-u; public/index.php obrađuje svaki zahtev.',
  'symfony.server': 'Symfony radi na PHP-u; public/index.php obrađuje svaki zahtev.',
  'php.server': 'Sajt izvršava PHP skripte pri svakom zahtevu.',
  'php.blocker.dynamic': 'Stranice pravi PHP pri svakom zahtevu.',
  'node.server': '{framework} radi kao Node.js proces koji je stalno pokrenut.',
  'python.server': '{framework} radi kao Python proces koji je stalno pokrenut (WSGI ili ASGI).',
  'python.server.generic': 'Izgleda da Python kod pokreće veb server.',
  'compiled.server': '{framework} se kompajlira u program koji radi kao stalno pokrenut proces.',
  'rails.server':
    'Rails radi kao Ruby proces koji je stalno pokrenut (Puma ili drugi Rack server).',
  'container.server': 'Aplikacija je opisana samo kontejnerskom slikom.',
  'server.blocker.process':
    'Aplikacija je serverski program; ne može da se pretvori u statičke fajlove.',
  'library.not-deployable':
    'Ovaj paket je biblioteka koju koriste drugi paketi; ne postavlja se samostalno.',
  'workspace.not-deployable':
    'Ovo je koren monorepozitorijuma. Aplikacije u njemu analiziraju se posebno.',

  'missing.build-script': 'package.json nema build skriptu, pa komanda za build nije poznata.',
  'missing.start-command':
    'Nisu pronađeni start skripta ni glavni fajl, pa nije poznato kojom komandom se server pokreće.',
  'missing.python-entry':
    'Nisu pronađeni WSGI/ASGI ulazna tačka ni Procfile, pa komanda za pokretanje nije poznata.',
  'missing.laravel-entry':
    'Nedostaje artisan ili public/index.php; Laravel aplikacija deluje nepotpuno.',
  'missing.wordpress-core':
    'Ovde je samo deo WordPress-a (tema ili plugin); za rad mu je potrebna kompletna WordPress instalacija.',
  'missing.unreadable-manifest': '{path} nije moguće pročitati ili raščlaniti.',
  'missing.package-json':
    '{count, plural, one {Pronađen je # fajl} few {Pronađena su # fajla} other {Pronađeno je # fajlova}} izvornog koda bez package.json, pa zavisnosti i komande za build nisu poznate.',
  'missing.nothing-recognized':
    'Nisu pronađeni manifest paketa, početna stranica ni konfiguracija nekog okvira.',
  'missing.lockfile':
    'Uz {file} nema lockfile-a, pa instalacija na serveru može da izabere drugačije verzije zavisnosti.',

  'requirement.static-files': 'Hosting koji služi statičke fajlove.',
  'requirement.build-step':
    'Build pre postavljanja: {command}{runtime, select, - {} other { ({runtime, ref, runtime})}}.',
  'requirement.persistent-process':
    'Stalno pokrenut {runtime, select, - {serverski} other {{runtime, ref, runtime}}} proces.',
  'requirement.runtime-php':
    '{range, select, - {PHP (projekat ne navodi ograničenje verzije).} other {PHP {range}.}}',
  'requirement.php-extension': 'PHP ekstenzija {name}.',
  'requirement.database': '{engine, ref, engine} baza podataka.',
  'requirement.websockets': 'WebSocket veze ({detail}).',
  'requirement.background-workers': 'Pozadinski radni procesi ({detail}).',
  'requirement.scheduled-tasks': 'Zakazani zadaci ({detail}).',
  'requirement.container': 'Platforma koja pokreće kontejnerske slike.',
  'requirement.spa-fallback':
    'Nepoznate putanje moraju da vrate index.html, jer se rutiranje odvija u pregledaču.',
  'requirement.spa-fallback-configured':
    'Nepoznate putanje moraju da vrate index.html; projekat već sadrži pravilo za to.',
  'requirement.url-rewrites': 'Prepisivanje URL adresa (na primer .htaccess RewriteRule).',
  'requirement.writable-storage':
    'Trajan prostor na disku u koji aplikacija može da upisuje otpremljene fajlove ili podatke.',
  'requirement.disk-space': 'Najmanje {bytes, size} prostora na disku za {path}.',
  'requirement.disk-space-root': 'Najmanje {bytes, size} prostora na disku za fajlove projekta.',
  'requirement.file-count':
    'Prostor za {count, plural, one {# fajl} few {# fajla} other {# fajlova}} ({path}).',
  'requirement.file-count-root':
    'Prostor za {count, plural, one {# fajl} few {# fajla} other {# fajlova}}.',

  'compat.static.met': 'Statički fajlovi se služe.',
  'compat.static.unmet': 'Ovaj hosting ne služi statičke fajlove.',
  'compat.static.unknown': 'Profil ne navodi da li se statički fajlovi služe.',
  'compat.build.local':
    'Ovaj hosting ne pokreće build: pokrenite {command} na svom računaru ili u CI-ju i otpremite rezultat.',
  'compat.build.on-server': 'Build ({command}) može da se pokrene tokom postavljanja.',
  'compat.build.local-version':
    'Build zahteva {runtime, ref, runtime} {range}, a serveri za build nude {available}.',
  'compat.change.build-locally':
    'Pokrenite {command} na svom računaru ili u CI-ju sa odgovarajućom verzijom i otpremite rezultat.',
  'compat.build.unknown':
    'Profil ne navodi da li se build pokreće tokom postavljanja; {command} uvek možete da pokrenete na svom računaru ili u CI-ju i otpremite rezultat.',
  'compat.runtime.any-version':
    '{runtime, ref, runtime} je dostupan; projekat ne navodi ograničenje verzije.',
  'compat.runtime.verify-version':
    '{runtime, ref, runtime} je dostupan, ali profil ne navodi verzije. Proverite da li je ponuđena verzija koja odgovara {range}.',
  'compat.runtime.unparsed-range':
    'Ograničenje verzije {range} za {runtime, ref, runtime} nije moguće protumačiti; proverite ga ručno.',
  'compat.runtime.version-met':
    'Uslov {runtime, ref, runtime} {range} ispunjava verzija {matching}.',
  'compat.runtime.version-unmet':
    'Potreban je {runtime, ref, runtime} {range}; ovaj hosting nudi {available}.',
  'compat.runtime.unsupported': '{runtime, ref, runtime} nije dostupan na ovom hostingu.',
  'compat.runtime.unknown': 'Profil ne navodi da li je {runtime, ref, runtime} dostupan.',
  'compat.process.unsupported':
    'Ovaj hosting ne pokreće stalne {runtime, select, - {serverske} other {{runtime, ref, runtime}}} procese.',
  'compat.process.unknown': 'Profil ne navodi da li su dozvoljeni stalno pokrenuti procesi.',
  'compat.process.unknown-runtime':
    'Nije poznato na kom jeziku radi server, pa ne može da se proveri sa ovim hostingom.',
  'compat.process.container': 'Radi kao kontejner napravljen iz Dockerfile-a projekta.',
  'compat.process.containerize': 'Moguće je kada se aplikacija spakuje u kontejnersku sliku.',
  'compat.process.static-alternative':
    'Ovaj hosting ne može da pokrene {runtime, select, - {serverski} other {{runtime, ref, runtime}}} proces, ali projekat može da se izmeni tako da pravi statičke fajlove.',
  'compat.change.dockerfile': 'Dodajte Dockerfile koji pravi i pokreće aplikaciju.',
  'compat.database.met': '{engine, ref, engine} je dostupan.',
  'compat.database.compatible':
    '{engine, ref, engine} nije naveden, ali je ponuđen {equivalent, ref, engine}, koji odgovara većini aplikacija.',
  'compat.database.separate':
    'Baze podataka nisu deo ovog hostinga; predvidite poseban {engine, ref, engine} servis.',
  'compat.database.sqlite':
    'SQLite čuva podatke u fajlu i treba mu samo prostor na disku u koji može da upisuje.',
  'compat.database.external':
    '{engine, ref, engine} ovde nije ponuđen; aplikacija bi morala da koristi spoljni {engine, ref, engine} servis.',
  'compat.change.external-database':
    'Koristite upravljani {engine, ref, engine} servis i prosledite podatke za povezivanje kroz promenljive okruženja.',
  'compat.database.unmet': '{engine, ref, engine} nije dostupan.',
  'compat.database.unlisted':
    '{engine, ref, engine} nije naveden, a profil ne navodi da li može da se koristi baza smeštena na drugom mestu.',
  'compat.database.unknown': 'Profil ne navodi koje su baze podataka dostupne.',
  'compat.websockets.met': 'WebSocket veze su podržane.',
  'compat.websockets.unmet': 'WebSocket veze nisu podržane.',
  'compat.websockets.unknown': 'Profil ne navodi da li su WebSocket veze podržane.',
  'compat.background-workers.met': 'Pozadinski radni procesi mogu da rade.',
  'compat.background-workers.unmet': 'Pozadinski radni procesi ovde ne mogu da rade.',
  'compat.background-workers.unknown':
    'Profil ne navodi da li pozadinski radni procesi mogu da rade.',
  'compat.background-workers.cron':
    'Stalni radni procesi nisu dostupni, ali zakazani zadaci jesu: red poslova može da obrađuje zakazani zadatak.',
  'compat.change.worker-from-cron':
    'Obrađujte red poslova iz zakazanog zadatka (komanda radnog procesa sa vremenskim ograničenjem, pokretana svakog minuta) umesto stalnog procesa.',
  'compat.scheduled-tasks.met': 'Zakazani zadaci (cron) su dostupni.',
  'compat.scheduled-tasks.unmet': 'Zakazani zadaci nisu dostupni.',
  'compat.scheduled-tasks.unknown': 'Profil ne navodi da li su zakazani zadaci dostupni.',
  'compat.container.met': 'Kontejnerske slike mogu da se pokreću.',
  'compat.container.unmet': 'Kontejneri nisu podržani.',
  'compat.container.unknown': 'Profil ne navodi da li su kontejneri podržani.',
  'compat.spa.automatic': 'Hosting automatski odgovara stranicom index.html na nepoznate putanje.',
  'compat.spa.configurable':
    'Podesite hosting da na nepoznate putanje odgovara stranicom index.html.',
  'compat.spa.htaccess-present': 'Pravilo u .htaccess fajlu projekta pokriva rute u pregledaču.',
  'compat.spa.htaccess': 'Rutama u pregledaču je potrebno rezervno pravilo u .htaccess fajlu.',
  'compat.change.spa-htaccess':
    'Dodajte u otpremljeni folder .htaccess fajl koji nepoznate putanje preusmerava na /index.html.',
  'compat.spa.unsupported': 'Hosting ne može da služi index.html za nepoznate putanje.',
  'compat.change.hash-routing':
    'Prebacite ruter na adrese sa heš znakom (/#/stranica) ili unapred renderujte sve rute.',
  'compat.spa.unknown': 'Profil ne navodi kako se obrađuju nepoznate putanje.',
  'compat.rewrites.htaccess': '.htaccess pravila za prepisivanje su podržana.',
  'compat.rewrites.server-config':
    'Prepisivanje adresa mora da se podesi u konfiguraciji veb servera umesto u .htaccess fajlu.',
  'compat.change.server-rewrites':
    'Prenesite .htaccess pravila u konfiguraciju veb servera (na primer nginx try_files).',
  'compat.rewrites.unmet': 'Prepisivanje URL adresa nije dostupno.',
  'compat.rewrites.unknown': 'Profil ne navodi da li je prepisivanje URL adresa dostupno.',
  'compat.storage.met': 'Dostupan je prostor na disku u koji aplikacija može da upisuje.',
  'compat.storage.unmet': 'Aplikacija na ovom hostingu ne može da upisuje fajlove.',
  'compat.storage.verify':
    'Proverite da li aplikacija može da upisuje fajlove koji ostaju sačuvani između postavljanja.',
  'compat.disk.met': 'Potrebno je oko {needed} MB od {limit} MB prostora na disku.',
  'compat.disk.unmet': 'Potrebno je oko {needed} MB, više od dostupnih {limit} MB.',
  'compat.files.met':
    '{count, plural, one {# fajl staje} few {# fajla staju} other {# fajlova staje}} u ograničenje od {limit}.',
  'compat.files.unmet':
    '{count, plural, one {# fajl premašuje} few {# fajla premašuju} other {# fajlova premašuje}} ograničenje od {limit}.',
  'compat.extensions.met':
    '{count, plural, =1 {Potrebna PHP ekstenzija je dostupna} other {Sve potrebne PHP ekstenzije (#) su dostupne}}.',
  'compat.extensions.unmet': 'Nedostaju PHP ekstenzije: {names}.',
  'compat.extensions.verify': 'Proverite da li su uključene ove PHP ekstenzije: {names}.',
  'compat.verdict.compatible':
    'Kompatibilno sa: {builtin, select, yes {{profile, ref, category}} other {{profile}}}, prema dostupnim podacima.{verify, plural, =0 {} one { Kod provajdera proverite # stavku.} few { Kod provajdera proverite # stavke.} other { Kod provajdera proverite # stavki.}}',
  'compat.verdict.compatible-with-changes':
    'Kompatibilno sa: {builtin, select, yes {{profile, ref, category}} other {{profile}}}, uz {changes, plural, one {# izmenu} few {# izmene} other {# izmena}}.',
  'compat.verdict.incompatible':
    'Nije kompatibilno sa: {builtin, select, yes {{profile, ref, category}} other {{profile}}}. {unmet, plural, one {# zahtev nije ispunjen} few {# zahteva nisu ispunjena} other {# zahteva nije ispunjeno}}.',
  'compat.verdict.insufficient-information':
    'Nema dovoljno podataka da se proceni da li projektu odgovara {builtin, select, yes {{profile, ref, category}} other {{profile}}}.',

  'recommend.compatible': '{category, ref, category} odgovara ovom projektu.',
  'recommend.with-changes': '{category, ref, category} odgovara uz navedene izmene.',
  'recommend.none': 'Prema dostupnim podacima, nijedna opšta vrsta hostinga ne odgovara.',

  'providers.config':
    'Podešavanja za {provider, ref, provider} ({files}) važe samo na toj platformi.',
  'providers.services':
    'Projekat koristi servise platforme {provider, ref, provider} ({files}); na drugom mestu rade samo uz mrežni pristup i pristupne podatke.',

  'limitation.static-analysis':
    'Preflight je pročitao fajlove bez instaliranja zavisnosti, build-a i pokretanja bilo čega. Ne može da potvrdi da se projekat uspešno pravi i da radi.',
  'limitation.no-guarantee':
    'Bezbednosne provere traže samo česte greške. To što ništa nije pronađeno nije garancija bezbednosti.',
  'limitation.max-files':
    'Dostignuto je ograničenje broja fajlova; još najmanje {files, plural, one {# fajl nije analiziran} few {# fajla nisu analizirana} other {# fajlova nije analizirano}}.',
  'limitation.max-total-bytes':
    '{files, plural, one {# fajl ({bytes, size}) je izostavljen} few {# fajla ({bytes, size}) su izostavljena} other {# fajlova ({bytes, size}) je izostavljeno}} jer je dostignuto ograničenje ukupne veličine.',
  'limitation.max-depth':
    '{files, plural, one {# folder je} few {# foldera su} other {# foldera je}} previše duboko ugnežđeno i nije analizirano.',
  'limitation.text-too-large':
    '{count, plural, one {# tekstualni fajl je veći} few {# tekstualna fajla su veća} other {# tekstualnih fajlova je veće}} od {limit, size} i nije pregledan sadržaj.',
  'limitation.unreadable':
    '{count, plural, one {# fajl nije moguće pročitati} few {# fajla nije moguće pročitati} other {# fajlova nije moguće pročitati}}.',
  'limitation.unsafe-entries':
    '{count, plural, one {# stavka arhive se raspakovala} few {# stavke arhive su se raspakovale} other {# stavki arhive se raspakovalo}} preko navedene veličine i preskočeno je.',
  'limitation.unreadable-directory':
    '{files, plural, one {# folder nije mogao da se otvori i izostavljen je} few {# foldera nisu mogla da se otvore i izostavljena su} other {# foldera nije moglo da se otvori i izostavljeno je}}.',
  'limitation.max-roots':
    'Projekat sadrži više aplikacija nego što Preflight analizira odjednom; uključeno je samo prvih 40.',

  'package.blocked.no-app': 'Nema statičke aplikacije sa izlazom build-a koja može da se spakuje.',
  'package.blocked.server':
    'Ovoj aplikaciji je potreban server u trenutku zahteva, pa ne može da se otpremi kao folder sa fajlovima. Pakovanje je samo za statički izlaz.',
  'package.blocked.no-output':
    'Izlaz build-a {output} ne postoji ili nema index.html. Prvo pokrenite build; Preflight ne pravi build projekata.',
  'package.blocked.incomplete':
    'Analiza nije obuhvatila sve fajlove (dostignuto je neko ograničenje), pa potpun paket ne može da se garantuje.',
  'package.blocked.too-large': 'Izlaz je veći od ograničenja za pakovanje.',
  'package.blocked.index-excluded':
    '{path} je izostavljen jer je u njemu pronađen pristupni podatak, pa paket ne bi radio. Uklonite pristupni podatak iz izvornog koda i ponovo pokrenite build.',
  'package.warning.not-built-here':
    'Preflight pakuje fajlove onakve kakvi jesu i ništa ne pravi. Proverite da je build ažuran.',
  'package.warning.inferred-output':
    'Izlazni folder je pretpostavljen, a ne preuzet iz poznate konvencije okvira. Proverite spisak fajlova pre otpremanja.',
  'package.warning.spa-fallback':
    'Aplikacija rutira u pregledaču. Hosting mora da na nepoznate putanje odgovara stranicom index.html, inače će direktni linkovi vraćati 404.',
  'package.warning.static-blockers':
    'Za neke funkcije je potreban server u trenutku zahteva i neće raditi iz ovih fajlova.',
  'package.warning.localhost':
    'Izlaz sadrži adrese koje pokazuju na localhost; zahtevi ka njima posetiocima neće uspeti.',
  'package.warning.dotfiles':
    'Ovi skriveni fajlovi su uključeni jer mogu biti potrebni: {files}. Uklonite ih ako nisu.',
  'package.warning.secret-exclusions':
    '{count, plural, one {# fajl je izostavljen} few {# fajla su izostavljena} other {# fajlova je izostavljeno}} jer je pronađen pristupni podatak: {files}. Sajt možda neće raditi bez {count, plural, =1 {njega} other {njih}}. Uklonite pristupni podatak i ponovo pokrenite build; ako je poklapanje lažna uzbuna i označeno je kao opciono, vratite fajl.',
  'package.warning.unscanned':
    'Ovi fajlovi su preveliki da bi se proverili na pristupne podatke, pa ih proverite ručno: {files}.',
  'package.note.static-only':
    'Ovaj paket sadrži samo statičke fajlove i Preflight ga nije napravio build-om.',
  'package.note.server-validation':
    'Hosting platforma koja prima ovaj paket treba ponovo da ga proveri na svojoj strani.',
  'exclusion.version-control': 'podaci sistema za kontrolu verzija',
  'exclusion.environment-file': 'fajl okruženja',
  'exclusion.credential': 'fajl sa pristupnim podacima ili ključem',
  'exclusion.secret-finding': 'sadrži pronađenu tajnu',
  'exclusion.source-map': 'source map fajl',
  'exclusion.system-file': 'fajl operativnog sistema',
  'exclusion.backup': 'rezervna ili privremena kopija',
  'exclusion.log': 'log fajl',
  'exclusion.dependencies': 'instalirane zavisnosti',
  'exclusion.editor': 'podešavanja editora',
  'exclusion.deployment-package': 'raniji paket za postavljanje',
  'exclusion.database-dump': 'izvoz baze podataka',
  'exclusion.development-config': 'razvojna konfiguracija',
  'exclusion.symlink': 'simbolička veza ili poseban fajl',

  'report.title': 'Preflight izveštaj: {name}',
  'report.summary':
    '{files, plural, one {Analiziran je # fajl} few {Analizirana su # fajla} other {Analizirano je # fajlova}} ({size}); {apps, plural, =0 {nema aplikacije za postavljanje} one {# aplikacija za postavljanje} few {# aplikacije za postavljanje} other {# aplikacija za postavljanje}}.',
  'report.generated': 'Napravljeno {date}, Preflight {version}.',
  'report.applications': 'Aplikacije',
  'report.server': 'Na serveru',
  'report.build': 'Build: {command}, izlaz u {output}',
  'report.build-label': 'Build',
  'report.build-command': 'Build: {command}',
  'report.recommended': 'Predloženi hosting',
  'report.requirements': 'Zahtevi',
  'report.findings': 'Nalazi',
  'report.no-findings': 'Nema nalaza. To ne dokazuje da projekat nema problema.',
  'report.more-findings':
    'Još {count, plural, one {# nalaz je} few {# nalaza su} other {# nalaza je}} u celom izveštaju.',
  'report.severity': 'Ozbiljnost',
  'report.finding': 'Nalaz',
  'report.where': 'Gde',
  'report.fix': 'Šta uraditi',
  'report.limitations': 'Ograničenja ove analize',
  'role.application': 'aplikacija',
  'role.library': 'biblioteka',
  'role.workspace': 'koren monorepozitorijuma',
  'role.build-output': 'produkcijski build',
  'role.static-site': 'statički sajt',
  'role.unknown': 'nije prepoznato',

  'finding.secret.private-key.title': 'Privatni ključ u projektu',
  'finding.secret.private-key.detail':
    '{count, plural, one {Pronađen je # privatni ključ} few {Pronađena su # privatna ključa} other {Pronađeno je # privatnih ključeva}}, prvi u {path}. Svako ko dođe do ovih fajlova može da ga koristi.',
  'finding.secret.private-key.fix':
    'Uklonite ključ iz projekta i iz istorije sistema za kontrolu verzija, pa ga zamenite: napravite novi ključ i opozovite stari.',
  'finding.secret.token.title': '{kind} u projektu',
  'finding.secret.token.detail':
    'Vrednost u formatu za {kind} pojavljuje se {count, plural, one {# put} few {# puta} other {# puta}}, prvi put u {path}. Sama vrednost nije prikazana u ovom izveštaju.',
  'finding.secret.token.fix':
    'Opozovite pristupni podatak kod provajdera, uklonite ga iz koda i učitavajte ga iz promenljive okruženja ili skladišta tajni.',
  'finding.secret.connection-string.title': 'Lozinka u adresi za povezivanje',
  'finding.secret.connection-string.detail':
    'Adresa baze ili servisa sa upisanom lozinkom pojavljuje se {count, plural, one {# put} few {# puta} other {# puta}}, prvi put u {path}.',
  'finding.secret.connection-string.fix':
    'Premestite adresu za povezivanje u promenljivu okruženja i promenite lozinku.',
  'finding.secret.assignment.title': 'Moguća tajna upisana u kod',
  'finding.secret.assignment.detail':
    'Vrednost dodeljena nazivu kao što je „{name}” liči na pravu tajnu ({count, plural, one {# mesto} few {# mesta} other {# mesta}}, prvo u {path}). Ovo je poklapanje sa obrascem i može biti lažna uzbuna.',
  'finding.secret.assignment.fix':
    'Proverite vrednost. Ako je prava, premestite je u promenljivu okruženja i zamenite je novom.',
  'finding.secret.env-file.title': 'Fajl sa podešavanjima okruženja',
  'finding.secret.env-file.detail':
    '{path} sadrži podešavanja okruženja{secrets, plural, =0 {.} other {, uključujući vrednosti za {names}.}} Ovakvi fajlovi se često greškom otpreme; u javnom folderu svako može da ih preuzme.',
  'finding.secret.env-file.fix':
    'Ne otpremajte .env fajlove i ne čuvajte ih u sistemu za kontrolu verzija (navedite ih u .gitignore), a vrednosti podesite u kontrolnom panelu hostinga.',
  'finding.secret.public-variable.title': 'Promenljiva koja liči na tajnu dostupna je pregledaču',
  'finding.secret.public-variable.detail':
    '{name} ima prefiks zbog kog se njena vrednost tokom build-a upisuje u kod za pregledač, a naziv ukazuje na tajnu.',
  'finding.secret.public-variable.fix':
    'Preimenujte je bez javnog prefiksa i čitajte je samo u serverskom kodu, ili potvrdite da vrednost treba da bude javna.',
  'finding.secret.browser-key.title': '{kind} u projektu',
  'finding.secret.browser-key.detail':
    '{kind} se pojavljuje {count, plural, one {# put} few {# puta} other {# puta}}, prvi put u {path}. Ključevi koji se koriste na veb stranicama, na primer za Maps ili Firebase, javni su po zamisli i štite ih samo njihova ograničenja. Ključevi za serverske API-je moraju da ostanu tajni.',
  'finding.secret.browser-key.fix':
    'Ako se ključ koristi u pregledaču, ograničite ga na svoje sajtove i na API-je koji su mu potrebni. Ako se koristi na serveru, opozovite ga i učitavajte novi iz promenljive okruženja.',
  'finding.exposure.vcs-metadata.title': 'Folder sistema za kontrolu verzija u javnom folderu',
  'finding.exposure.vcs-metadata.detail':
    '{path} bi bio objavljen. Može da otkrije celu istoriju izvornog koda, uključujući pristupne podatke koji su kasnije obrisani.',
  'finding.exposure.vcs-metadata.fix': 'Ne otpremajte foldere sistema za kontrolu verzija.',
  'finding.exposure.database-dump.title': 'Izvoz baze podataka među fajlovima',
  'finding.exposure.database-dump.detail':
    '{count, plural, one {# fajl liči} few {# fajla liče} other {# fajlova liči}} na izvoz baze podataka, prvi: {path}. U javnom folderu svako može da ga preuzme.',
  'finding.exposure.database-dump.fix':
    'Pre postavljanja premestite izvoze baze van foldera projekta.',
  'finding.exposure.backup-file.title': 'Rezervna ili privremena kopija u javnom folderu',
  'finding.exposure.backup-file.detail':
    '{count, plural, one {# fajl bi se služio} few {# fajla bi se služila} other {# fajlova bi se služilo}} kao obično preuzimanje, prvi: {path}. Kopije PHP fajlova otkrivaju izvorni kod i podešavanja.',
  'finding.exposure.backup-file.fix': 'Obrišite rezervne i privremene kopije iz javnog foldera.',
  'finding.exposure.phpinfo.title': 'Stranica sa phpinfo()',
  'finding.exposure.phpinfo.detail':
    '{path} poziva phpinfo(), koji svakome ko ga otvori prikazuje konfiguraciju servera i promenljive okruženja.',
  'finding.exposure.phpinfo.fix': 'Obrišite fajl pre postavljanja.',
  'finding.exposure.log-file.title': 'Log fajlovi u javnom folderu',
  'finding.exposure.log-file.detail':
    '{count, plural, one {# log fajl} few {# log fajla} other {# log fajlova}}, prvi: {path}. Logovi često sadrže interne putanje, adrese e-pošte ili tokene.',
  'finding.exposure.log-file.fix': 'Čuvajte logove van javnog foldera i ne otpremajte ih.',
  'finding.exposure.source-map.title': 'Source map fajlovi u build-u',
  'finding.exposure.source-map.detail':
    '{count, plural, one {# source map fajl bi bio objavljen} few {# source map fajla bi bila objavljena} other {# source map fajlova bi bilo objavljeno}}, prvi: {path}. Omogućavaju svakome da pročita originalni izvorni kod.',
  'finding.exposure.source-map.fix':
    'Isključite source map fajlove za produkciju ili ih otpremajte samo u servis za praćenje grešaka. Ovo je stvar procene, ne uvek problem.',
  'finding.exposure.dev-files.title': 'Razvojni fajlovi u otpremanju',
  'finding.exposure.dev-files.detail':
    '{count, plural, one {# fajl ili folder koji se koristi} few {# fajla ili foldera koji se koriste} other {# fajlova ili foldera koji se koriste}} samo na računaru programera, prvi: {path}.',
  'finding.exposure.dev-files.fix':
    'Ne otpremajte foldere editora i sistemske fajlove kao što je .DS_Store.',
  'finding.config.debug-enabled.title': 'Uključen je režim za otklanjanje grešaka',
  'finding.config.debug-enabled.detail':
    '{setting} je postavljeno u {path}. Kada dođe do greške, debug ispis može posetiocima da pokaže kod, podešavanja i tajne.',
  'finding.config.debug-enabled.fix':
    'Isključite debug režim u produkciji i podesite ga kroz okruženje servera.',
  'finding.archive.symlink.title': 'Simboličke veze u arhivi',
  'finding.archive.symlink.detail':
    '{count, plural, one {# simbolička veza} few {# simboličke veze} other {# simboličkih veza}}, prva: {path}. Veze nisu praćene. Hosting platforme često odbijaju arhive sa vezama, jer veza može da pokazuje van foldera za otpremanje.',
  'finding.archive.symlink.fix': 'Pre pravljenja arhive zamenite veze fajlovima na koje pokazuju.',
  'finding.archive.unreadable-entry.title': 'Stavke arhive koje nije moguće pročitati',
  'finding.archive.unreadable-entry.detail':
    '{reason, select, invalid-name {{count, plural, one {# stavka ima naziv} few {# stavke imaju nazive} other {# stavki ima nazive}} sa kontrolnim znakovima} other {{count, plural, one {# stavka je šifrovana ili koristi} few {# stavke su šifrovane ili koriste} other {# stavki je šifrovano ili koristi}} nepodržanu kompresiju}}, prva: {path}. {count, plural, one {Nije analizirana} few {Nisu analizirane} other {Nisu analizirane}}.',
  'finding.archive.unreadable-entry.fix':
    '{reason, select, invalid-name {Preimenujte ove fajlove ili ih izostavite iz arhive; nazivi sa kontrolnim znakovima ne mogu pouzdano da se otpreme.} other {Napravite arhivu ponovo, bez lozinke i sa standardnom ZIP kompresijom.}}',
  'finding.archive.compression-bomb.title': 'Stavka sa sumnjivom kompresijom',
  'finding.archive.compression-bomb.detail':
    '{path} se raspakuje mnogo više nego obični fajlovi ili preko navedene veličine. Preskočena je radi zaštite ovog uređaja.',
  'finding.archive.compression-bomb.fix':
    'Ako je fajl ispravan, analizirajte folder umesto arhive ili sačuvajte fajl bez kompresije.',
  'finding.archive.case-collision.title': 'Nazivi fajlova koji se razlikuju samo po veličini slova',
  'finding.archive.case-collision.detail':
    '{path} ima blizanca čiji se naziv razlikuje samo po velikim i malim slovima. Na Windows-u i macOS-u jedan prepisuje drugi.',
  'finding.archive.case-collision.fix': 'Preimenujte jedan od ta dva fajla.',
  'finding.deploy.missing-entry.title': 'Ulazna tačka nije pronađena',
  'finding.deploy.missing-entry.detail': 'Očekuje se ili navodi {entry}, ali taj fajl ne postoji.',
  'finding.deploy.missing-entry.fix': 'Vratite fajl ili ispravite putanju pre postavljanja.',
  'finding.deploy.build-required.title': 'Build još nije napravljen',
  'finding.deploy.build-required.detail':
    'Fajlove za otpremanje pravi `{command}` u {output}, a taj folder još ne postoji.',
  'finding.deploy.build-required.fix':
    'Pokrenite `{command}` i otpremite sadržaj foldera {output}.',
  'finding.deploy.static-export-conflict.title': 'Statički build neće uspeti',
  'finding.deploy.static-export-conflict.detail':
    'Projekat je podešen za statički izlaz, ali {count, plural, one {# deo traži} few {# dela traže} other {# delova traži}} server u trenutku zahteva, prvi: {path}.',
  'finding.deploy.static-export-conflict.fix':
    'Uklonite ili zamenite funkcije koje traže server, navedene uz aplikaciju, ili postavite projekat na hosting koji pokreće server.',
  'finding.deploy.broken-reference.title': 'Stranice upućuju na fajlove koji ne postoje',
  'finding.deploy.broken-reference.detail':
    '{count, plural, one {# referenca pokazuje} few {# reference pokazuju} other {# referenci pokazuje}} na fajlove kojih nema, prva: {reference} u {path}.',
  'finding.deploy.broken-reference.fix': 'Dodajte fajlove koji nedostaju ili ispravite putanje.',
  'finding.deploy.case-mismatch.title': 'Velika i mala slova u nazivu fajla se ne poklapaju',
  'finding.deploy.case-mismatch.detail':
    '{path} upućuje na {reference}, a fajl se zove {actual}. To radi na Windows-u i macOS-u, a ne radi na Linux serverima.',
  'finding.deploy.case-mismatch.fix':
    'Koristite potpuno ista velika i mala slova u putanji i u nazivu fajla.',
  'finding.deploy.localhost-url.title': 'Adresa koja pokazuje na localhost',
  'finding.deploy.localhost-url.detail':
    '{url} se pojavljuje u {path}. Za posetioce ta adresa pokazuje na njihov sopstveni računar, pa ti zahtevi ne uspevaju.',
  'finding.deploy.localhost-url.fix':
    'Pre build-a upišite pravu adresu, na primer kroz promenljivu okruženja koja se čita tokom build-a.',
  'finding.deploy.mixed-content.title': 'Fajlovi se učitavaju preko HTTP-a',
  'finding.deploy.mixed-content.detail':
    '{count, plural, one {# fajl se učitava} few {# fajla se učitavaju} other {# fajlova se učitava}} preko http://, prvi u {path}. Pregledači ih blokiraju na HTTPS stranicama.',
  'finding.deploy.mixed-content.fix': 'Učitavajte ih preko https:// ili sa sopstvenog domena.',
  'finding.deploy.fixed-port.title': 'Fiksni port servera',
  'finding.deploy.fixed-port.detail':
    'Server sluša na portu {port} ({path}) i ne čita promenljivu okruženja PORT. Mnoge platforme same dodeljuju port.',
  'finding.deploy.fixed-port.fix':
    'Slušajte na portu iz promenljive okruženja PORT, a {port} koristite samo kao rezervnu vrednost.',
  'finding.deploy.document-root.title': 'Koreni folder sajta mora da bude javni folder',
  'finding.deploy.document-root.detail':
    'Sa veba sme da bude dostupan samo {webRoot}. Ako se ceo projekat otpremi u javni veb folder, .env i izvorni kod mogu da se preuzmu.',
  'finding.deploy.document-root.fix':
    'Usmerite koreni folder domena (document root) na {webRoot}. Ako kontrolni panel to ne dozvoljava, pitajte hosting kako.',
  'finding.deploy.spa-fallback.title': 'Rutama u pregledaču je potrebno rezervno pravilo',
  'finding.deploy.spa-fallback.detail':
    'Aplikacija menja adresu u pregledaču. Direktno otvaranje takve adrese ili osvežavanje stranice vraća 404, osim ako server ne odgovori stranicom index.html.',
  'finding.deploy.spa-fallback.fix':
    'Dodajte rezervno pravilo (na primer .htaccess preusmeravanje na /index.html) ili uključite SPA opciju na hostingu.',
  'finding.deploy.large-file.title': 'Veoma veliki fajl',
  'finding.deploy.large-file.detail':
    '{path} ima {size} MB{count, plural, =1 {} one { (ukupno # veliki fajl)} few { (ukupno # velika fajla)} other { (ukupno # velikih fajlova)}}. Otpremanje i neke platforme ograničavaju veličinu fajla.',
  'finding.deploy.large-file.fix':
    'Velike medijske fajlove služite iz servisa za skladištenje ili video, ili proverite ograničenja hostinga.',
  'finding.deploy.provider-config.title': 'Podešavanja za jednu određenu platformu',
  'finding.deploy.provider-config.detail':
    '{files} podešava {provider, ref, provider}. Preusmeravanja, zaglavlja i funkcije definisani tamo drugi hosting ignoriše.',
  'finding.deploy.provider-config.fix':
    'Ako postavljate projekat negde drugde, ponovo podesite ova pravila alatima tog hostinga.',
  'finding.deploy.dependencies-included.title': 'Uključene su instalirane zavisnosti',
  'finding.deploy.dependencies-included.detail':
    '{path} sadrži instalirane pakete. Oni znatno povećavaju otpremanje, a obično se instaliraju na serveru ili ih build pakuje.',
  'finding.deploy.dependencies-included.fix':
    'Ne stavljajte node_modules u arhivu niti ga otpremajte.',
  'finding.seo.missing-title.title': 'Stranice bez naslova',
  'finding.seo.missing-title.detail': '{missing} od {pages} stranica nema <title>.',
  'finding.seo.missing-title.fix': 'Svakoj stranici dajte opisni naslov.',
  'finding.seo.missing-description.title': 'Stranice bez opisa',
  'finding.seo.missing-description.detail':
    '{missing} od {pages} stranica nema meta opis, pa pretraživači sami biraju isečak teksta.',
  'finding.seo.missing-description.fix': 'Dodajte kratak meta opis svakoj stranici.',
  'finding.seo.missing-lang.title': 'Jezik stranice nije naveden',
  'finding.seo.missing-lang.detail':
    '{missing} od {pages} stranica nema atribut lang na <html> elementu; na njega se oslanjaju čitači ekrana i pretraživači.',
  'finding.seo.missing-lang.fix': 'Dodajte lang="…" na <html> element.',
  'finding.seo.missing-viewport.title': 'Nema viewport podešavanja',
  'finding.seo.missing-viewport.detail':
    '{missing} od {pages} stranica nema viewport meta oznaku, pa ih telefoni prikazuju kao umanjene desktop stranice.',
  'finding.seo.missing-viewport.fix':
    'Dodajte <meta name="viewport" content="width=device-width, initial-scale=1">.',
  'finding.seo.noindex.title': 'Stranice sakrivene od pretraživača',
  'finding.seo.noindex.detail':
    '{count, plural, one {# stranica sadrži} few {# stranice sadrže} other {# stranica sadrži}} robots noindex oznaku, prva: {path}. Često ostane od probnog okruženja.',
  'finding.seo.noindex.fix':
    'Uklonite noindex oznaku ako ove stranice treba da se pojavljuju u rezultatima pretrage.',
  'finding.seo.missing-robots-sitemap.title': 'Nema robots.txt ili mape sajta',
  'finding.seo.missing-robots-sitemap.detail':
    'Nedostaje: {missing}. Nisu obavezni, ali pomažu pretraživačima da pronađu sve stranice.',
  'finding.seo.missing-robots-sitemap.fix':
    'Dodajte fajlove koji nedostaju ako sajt treba da bude indeksiran.',
  'finding.source.symlink.title': 'Simboličke veze nisu praćene',
  'finding.source.symlink.detail':
    '{count, plural, one {# simbolička veza} few {# simboličke veze} other {# simboličkih veza}}, prva: {path}. Fajlovi na koje pokazuju nisu analizirani.',
  'finding.source.symlink.fix':
    'Proverite da li fajlovi na koje veze pokazuju treba da budu deo postavljanja.',
};

/** Serbian (Latin script, ekavian). */
export const sr: Catalog = { ...core, ...srAdvisor, ...srPrompts };
