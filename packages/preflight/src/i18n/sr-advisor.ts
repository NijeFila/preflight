import type { enAdvisor } from './en-advisor.js';

export const srAdvisor: Readonly<Record<keyof typeof enAdvisor, string>> = {
  'advisor.q.purpose': 'Šta postavljate na internet?',
  'advisor.o.purpose.website': 'Sajt firme, osobe ili projekta',
  'advisor.o.purpose.blog': 'Blog, vesti ili sajt sa sadržajem',
  'advisor.o.purpose.store': 'Internet prodavnicu',
  'advisor.o.purpose.webapp': 'Veb aplikaciju sa korisničkim nalozima ili posebnim funkcijama',
  'advisor.o.purpose.existing': 'Već imam projekat i želim da ga proverim',
  'advisor.o.purpose.unknown': 'Još ne znam',
  'advisor.q.platform': 'Kako će biti napravljen?',
  'advisor.o.platform.wordpress': 'U WordPress-u',
  'advisor.o.platform.static': 'Gotovi HTML fajlovi ili izvoz iz alata za pravljenje sajtova',
  'advisor.o.platform.custom': 'Programiraće ga programer',
  'advisor.o.platform.unknown': 'Još ne znam',
  'advisor.q.storeSize': 'Koliko će prodavnica biti velika?',
  'advisor.o.storeSize.small': 'Do nekoliko stotina proizvoda i nekoliko porudžbina dnevno',
  'advisor.o.storeSize.large': 'Hiljade proizvoda ili mnogo porudžbina svakog dana',
  'advisor.o.storeSize.unknown': 'Još ne znam',
  'advisor.q.stack': 'Koju tehnologiju aplikacija koristi?',
  'advisor.o.stack.php': 'PHP (na primer Laravel ili Symfony)',
  'advisor.o.stack.node': 'JavaScript na serveru: Node.js (na primer Next.js, Nuxt ili Express)',
  'advisor.o.stack.python': 'Python (na primer Django, Flask ili FastAPI)',
  'advisor.o.stack.frontend': 'Samo frontend (React, Vue ili slično) koji koristi postojeći servis',
  'advisor.o.stack.containers': 'Isporučuje se kao Docker kontejneri',
  'advisor.o.stack.unknown': 'Ne znam; odlučuje programer',
  'advisor.q.backend': 'Da li nešto mora stalno da radi u pozadini?',
  'advisor.h.backend':
    'Na primer čet ili obaveštenja uživo, zakazani poslovi ili dugi zadaci kao što je slanje velikog broja mejlova.',
  'advisor.o.backend.yes': 'Da',
  'advisor.o.backend.no': 'Ne',
  'advisor.o.backend.unknown': 'Ne znam',
  'advisor.q.database': 'Da li će sajt čuvati podatke koje ljudi unose?',
  'advisor.h.database':
    'Na primer korisničke naloge, porudžbine, rezervacije ili sačuvane unose iz formulara.',
  'advisor.o.database.yes': 'Da',
  'advisor.o.database.no': 'Ne',
  'advisor.o.database.unknown': 'Ne znam',
  'advisor.q.sites': 'Koliko sajtova želite da hostujete?',
  'advisor.o.sites.one': 'Jedan',
  'advisor.o.sites.few': 'Od 2 do 5',
  'advisor.o.sites.many': 'Više od 5',
  'advisor.o.sites.unknown': 'Još ne znam',
  'advisor.q.storage': 'Koliko će prostora zauzimati vaši fajlovi?',
  'advisor.h.storage':
    'Slike, video snimci, dokumenti i drugi fajlovi koje otpremate. Tipičnom sajtu firme je potrebno manje od 1 GB.',
  'advisor.o.storage.under-1': 'Manje od 1 GB',
  'advisor.o.storage.1-10': 'Od 1 do 10 GB',
  'advisor.o.storage.10-50': 'Od 10 do 50 GB',
  'advisor.o.storage.over-50': 'Više od 50 GB',
  'advisor.o.storage.unknown': 'Ne znam',
  'advisor.q.email': 'Da li su vam potrebne adrese e-pošte na vašem domenu?',
  'advisor.h.email': 'Adrese kao što je info@vasafirma.rs.',
  'advisor.o.email.yes': 'Da',
  'advisor.o.email.no': 'Ne, ili već koristim drugi servis za e-poštu',
  'advisor.o.email.unknown': 'Ne znam',
  'advisor.q.traffic': 'Koliko poseta mesečno očekujete?',
  'advisor.o.traffic.small': 'Do 10.000',
  'advisor.o.traffic.medium': 'Od 10.000 do 100.000',
  'advisor.o.traffic.large': 'Više od 100.000',
  'advisor.o.traffic.unknown': 'Ne znam',
  'advisor.q.experience': 'Koliko tehničkog posla želite da radite sami?',
  'advisor.o.experience.none': 'Nimalo; treba samo da radi',
  'advisor.o.experience.basic': 'Malo: snalazim se u kontrolnom panelu i otpremam fajlove',
  'advisor.o.experience.admin': 'Sam administriram Linux servere',
  'advisor.o.experience.unknown': 'Nisam siguran',
  'advisor.q.location': 'Da li podaci moraju da se čuvaju na određenom mestu?',
  'advisor.h.location':
    'Neki zakoni, ugovori ili klijenti traže da podaci ostanu u određenoj zemlji ili u Evropskoj uniji.',
  'advisor.o.location.none': 'Ne',
  'advisor.o.location.country': 'Da, u mojoj zemlji',
  'advisor.o.location.eu': 'Da, u Evropskoj uniji',
  'advisor.o.location.unknown': 'Ne znam',

  'advisor.reason.existing':
    'Već imate projekat, pa su njegovi fajlovi najbolji pokazatelj kakav hosting mu treba.',
  'advisor.reason.static':
    'Sajt se sastoji od gotovih fajlova i ne čuva podatke, pa na serveru ništa ne mora da se izvršava.',
  'advisor.reason.static-with-backend':
    'Sam frontend su statički fajlovi. Podaci i pozadinski poslovi koje ste naveli moraju da budu u posebnom servisu, kome je potreban sopstveni hosting.',
  'advisor.reason.wordpress':
    'WordPress-u su potrebni PHP i MySQL ili MariaDB baza, a deljeni hosting ih nudi zajedno sa e-poštom i kontrolnim panelom.',
  'advisor.reason.store':
    'Većina malih prodavnica radi na WordPress-u sa WooCommerce-om ili sličnim PHP softverom, koji deljeni hosting podržava.',
  'advisor.reason.wordpress-heavy':
    'Uz ovoliko poseta, podataka ili sadržaja, deljeni server može da postane usko grlo. Sopstveni server koji održava provajder uklanja to ograničenje, a vi ne morate da budete administrator.',
  'advisor.reason.wordpress-heavy-admin':
    'Uz ovoliko poseta, podataka ili sadržaja, sopstveni server uklanja ograničenja deljenog hostinga, a možete sami da ga administrirate.',
  'advisor.reason.php':
    'PHP aplikacijama su potrebni PHP i Composer, a obično i SSH pristup i zakazani zadaci; to pruža hosting za PHP aplikacije.',
  'advisor.reason.php-background':
    'Aplikaciji je potreban rad u pozadini, a za to je potreban hosting koji za PHP pokreće radnike za redove poslova i zakazane zadatke.',
  'advisor.reason.node':
    'Node.js aplikacije rade kao server koji mora stalno da bude uključen; hosting za Node.js aplikacije ga održava pokrenutim.',
  'advisor.reason.python':
    'Python veb aplikacije rade kao serverski proces koji mora stalno da bude uključen; hosting za Python aplikacije ga održava pokrenutim.',
  'advisor.reason.container':
    'Kontejnerske slike sadrže sve što je aplikaciji potrebno, pa hosting za kontejnere može da ih pokrene bez obzira na jezik.',
  'advisor.reason.stack-unknown':
    'Pravi hosting za aplikaciju po meri zavisi od tehnologije u kojoj je napravljena. Bez toga bi svaka preporuka bila nagađanje.',
  'advisor.reason.general':
    'Deljeni hosting odgovara većini malih sajtova: pokreće WordPress i obične HTML sajtove i uključuje e-poštu.',
  'advisor.reason.no-admin':
    'Server koji sami administrirate zamenjen je serverom koji održava provajder, jer ne želite da se bavite serverom.',

  'advisor.alt.shared-if-forms':
    'Ako sajt treba da čuva unose iz formulara ili naloge, deljeni hosting dodaje PHP i bazu podataka.',
  'advisor.alt.shared-email':
    'Statički hosting obično nema e-poštu; deljeni hosting uključuje i sajt i naloge e-pošte.',
  'advisor.alt.managed':
    'Kada aplikacija poraste, server koji održava provajder daje više prostora, a vi ne radite na serveru.',
  'advisor.alt.managed-growth':
    'Ako sajt preraste ono što deljeni server može, pređite na server koji održava provajder.',
  'advisor.alt.vps-admin': 'Ako sami administrirate servere, VPS daje najviše kontrole za tu cenu.',
  'advisor.alt.shared-start': 'Za početak, deljeni hosting je dovoljan dok poseta ne poraste.',
  'advisor.alt.shared-simple-php':
    'Jednostavna PHP aplikacija bez rada u pozadini može da radi i na deljenom hostingu.',
  'advisor.alt.container':
    'Ako se aplikacija spakuje u kontejnersku sliku, odgovara i hosting za kontejnere.',
  'advisor.alt.if-php': 'Ako je napravljena u PHP-u (Laravel, Symfony).',
  'advisor.alt.if-node': 'Ako je napravljena u Node.js-u (Next.js, Express, NestJS).',
  'advisor.alt.if-python': 'Ako je napravljena u Python-u (Django, Flask, FastAPI).',
  'advisor.alt.static-simple':
    'Ako je sajt samo skup gotovih HTML fajlova, statički hosting je jednostavniji i jeftiniji.',

  'advisor.known.database': 'Baza podataka. Vrsta zavisi od aplikacije.',
  'advisor.known.database-mysql': 'MySQL ili MariaDB baza podataka.',
  'advisor.known.background': 'Procesi koji stalno rade u pozadini ili zakazani zadaci.',
  'advisor.known.sites': 'Prostor za {count} sajt (domen).',
  'advisor.known.sites-range': 'Prostor za {min} do {max} sajtova (domena).',
  'advisor.known.sites-many': 'Prostor za najmanje {min} sajtova (domena).',
  'advisor.known.email': 'Nalozi e-pošte na vašem domenu, uz hosting ili kao poseban servis.',
  'advisor.known.location-country':
    'Serveri u vašoj zemlji. Pitajte provajdera gde su njegovi data centri.',
  'advisor.known.location-eu':
    'Serveri u Evropskoj uniji. Pitajte provajdera gde su njegovi data centri.',
  'advisor.known.no-administration':
    'Provajder se brine o serveru, bezbednosnim ažuriranjima i rezervnim kopijama.',
  'advisor.estimate.storage': 'Oko {min} do {max} GB za fajlove, po vašoj proceni.',
  'advisor.estimate.storage-under': 'Manje od {max} GB za fajlove, po vašoj proceni.',
  'advisor.estimate.storage-over': 'Više od {min} GB za fajlove, po vašoj proceni.',
  'advisor.estimate.traffic-small':
    'Do oko 10.000 poseta mesečno, po vašoj proceni. To podnosi skoro svaki hosting.',
  'advisor.estimate.traffic-medium': 'Od 10.000 do 100.000 poseta mesečno, po vašoj proceni.',
  'advisor.estimate.traffic-large': 'Više od 100.000 poseta mesečno, po vašoj proceni.',
  'advisor.estimate.store-large':
    'Velika prodavnica, po vašoj proceni; veličina i brzina baze su važne.',
  'advisor.unknown.database':
    'Da li sajt čuva podatke koje ljudi unose. Od toga zavisi da li je potrebna baza podataka.',
  'advisor.unknown.backend':
    'Da li nešto mora da radi u pozadini. Od toga zavisi da li je jednostavan hosting dovoljan.',
  'advisor.unknown.sites': 'Koliko sajtova ćete hostovati.',
  'advisor.unknown.storage':
    'Koliko prostora zauzimaju vaši fajlovi. Proverite veličinu slika i dokumenata koje planirate da objavite.',
  'advisor.unknown.email': 'Da li su vam potrebne adrese e-pošte na vašem domenu.',
  'advisor.unknown.traffic':
    'Očekivana poseta. Izaberite paket koji može da se proširi i posle pokretanja pratite stvaran broj poseta.',
  'advisor.unknown.location': 'Da li podaci moraju da ostanu u određenoj zemlji ili regionu.',

  'advisor.step.analyze':
    'Proverite projekat Preflight-om: on čita fajlove na vašem uređaju i kaže kakav im je hosting potreban.',
  'advisor.step.ask-developer-backend':
    'Pitajte programera gde će raditi podaci i pozadinski poslovi; tom delu je potreban poseban hosting.',
  'advisor.step.ask-developer-stack':
    'Pitajte programera koju tehnologiju aplikacija koristi, pa se vratite ili proverite sam projekat.',
  'advisor.step.compare': 'Kada poredite pakete, gledajte zahteve iz ove preporuke, ne samo cenu.',
  'advisor.step.check-project':
    'Kada projekat bude postojao, proverite ga Preflight-om pre kupovine, da potvrdite verzije i zahteve.',
  'advisor.step.email-service':
    'Ova vrsta hostinga obično nema naloge e-pošte; predvidite poseban servis za e-poštu na vašem domenu.',
  'advisor.step.measure':
    'Počnite sa paketom koji može da se proširi i o većim resursima odlučite na osnovu izmerene posete.',
};
