export const enAdvisor = {
  'advisor.q.purpose': 'What are you putting online?',
  'advisor.o.purpose.website': 'A website for a company, a person or a project',
  'advisor.o.purpose.blog': 'A blog, news or content site',
  'advisor.o.purpose.store': 'An online store',
  'advisor.o.purpose.webapp': 'A web application with user accounts or custom features',
  'advisor.o.purpose.existing': 'I already have a project and want to check it',
  'advisor.o.purpose.unknown': "I don't know yet",
  'advisor.q.platform': 'How will it be built?',
  'advisor.o.platform.wordpress': 'With WordPress',
  'advisor.o.platform.static': 'Ready-made HTML files, or an export from a site builder',
  'advisor.o.platform.custom': 'A developer will program it',
  'advisor.o.platform.unknown': "I don't know yet",
  'advisor.q.storeSize': 'How big will the store be?',
  'advisor.o.storeSize.small': 'Up to a few hundred products and a few orders a day',
  'advisor.o.storeSize.large': 'Thousands of products or many orders every day',
  'advisor.o.storeSize.unknown': "I don't know yet",
  'advisor.q.stack': 'Which technology does the application use?',
  'advisor.o.stack.php': 'PHP (for example Laravel or Symfony)',
  'advisor.o.stack.node':
    'JavaScript on the server: Node.js (for example Next.js, Nuxt or Express)',
  'advisor.o.stack.python': 'Python (for example Django, Flask or FastAPI)',
  'advisor.o.stack.frontend':
    'Only a front end (React, Vue or similar) that talks to an existing service',
  'advisor.o.stack.containers': 'It is delivered as Docker containers',
  'advisor.o.stack.unknown': "I don't know; the developer decides",
  'advisor.q.backend': 'Does something have to keep running in the background?',
  'advisor.h.backend':
    'For example live chat or notifications, scheduled jobs, or long tasks such as sending many e-mails.',
  'advisor.o.backend.yes': 'Yes',
  'advisor.o.backend.no': 'No',
  'advisor.o.backend.unknown': "I don't know",
  'advisor.q.database': 'Will the site store information that people enter?',
  'advisor.h.database': 'For example user accounts, orders, bookings or saved form entries.',
  'advisor.o.database.yes': 'Yes',
  'advisor.o.database.no': 'No',
  'advisor.o.database.unknown': "I don't know",
  'advisor.q.sites': 'How many websites do you want to host?',
  'advisor.o.sites.one': 'One',
  'advisor.o.sites.few': '2 to 5',
  'advisor.o.sites.many': 'More than 5',
  'advisor.o.sites.unknown': "I don't know yet",
  'advisor.q.storage': 'How much space will your files take?',
  'advisor.h.storage':
    'Images, videos, documents and other files you upload. A typical company website needs less than 1 GB.',
  'advisor.o.storage.under-1': 'Less than 1 GB',
  'advisor.o.storage.1-10': '1 to 10 GB',
  'advisor.o.storage.10-50': '10 to 50 GB',
  'advisor.o.storage.over-50': 'More than 50 GB',
  'advisor.o.storage.unknown': "I don't know",
  'advisor.q.email': 'Do you need e-mail addresses on your domain?',
  'advisor.h.email': 'Addresses such as info@yourcompany.com.',
  'advisor.o.email.yes': 'Yes',
  'advisor.o.email.no': 'No, or I already use another e-mail service',
  'advisor.o.email.unknown': "I don't know",
  'advisor.q.traffic': 'How many visits do you expect per month?',
  'advisor.o.traffic.small': 'Up to 10,000',
  'advisor.o.traffic.medium': '10,000 to 100,000',
  'advisor.o.traffic.large': 'More than 100,000',
  'advisor.o.traffic.unknown': "I don't know",
  'advisor.q.experience': 'How much technical work do you want to do yourself?',
  'advisor.o.experience.none': 'None; it should simply work',
  'advisor.o.experience.basic': 'Some: I can use a control panel and upload files',
  'advisor.o.experience.admin': 'I administer Linux servers myself',
  'advisor.o.experience.unknown': "I'm not sure",
  'advisor.q.location': 'Do the data have to be stored in a particular place?',
  'advisor.h.location':
    'Some laws, contracts or customers require data to stay in a country or in the European Union.',
  'advisor.o.location.none': 'No',
  'advisor.o.location.country': 'Yes, in my country',
  'advisor.o.location.eu': 'Yes, in the European Union',
  'advisor.o.location.unknown': "I don't know",

  'advisor.reason.existing':
    'You already have a project, so its own files are the best guide to the hosting it needs.',
  'advisor.reason.static':
    'The site consists of finished files and stores no data, so nothing has to run on the server.',
  'advisor.reason.static-with-backend':
    'The front end itself is static files. The data and background work you mentioned have to live in a separate service, which needs its own hosting.',
  'advisor.reason.wordpress':
    'WordPress needs PHP and a MySQL or MariaDB database, which shared hosting provides along with e-mail and a control panel.',
  'advisor.reason.store':
    'Most small stores run on WordPress with WooCommerce or similar PHP software, which shared hosting supports.',
  'advisor.reason.wordpress-heavy':
    'With this much traffic, data or content, a shared server can become the bottleneck. A server of your own, maintained by the provider, removes that limit without making you the administrator.',
  'advisor.reason.wordpress-heavy-admin':
    'With this much traffic, data or content, a server of your own removes the limits of shared hosting, and you can administer it yourself.',
  'advisor.reason.php':
    'PHP applications need PHP with Composer and usually SSH access and scheduled tasks; PHP application hosting provides them.',
  'advisor.reason.php-background':
    'The application needs work in the background, which needs hosting that can run queue workers and scheduled tasks for PHP.',
  'advisor.reason.node':
    'Node.js applications run as a server that has to stay on; Node.js application hosting keeps it running.',
  'advisor.reason.python':
    'Python web applications run as a server process that has to stay on; Python application hosting keeps it running.',
  'advisor.reason.container':
    'Container images include everything the application needs, so container hosting can run them whatever the language.',
  'advisor.reason.stack-unknown':
    'The right hosting for a custom application depends on the technology it is built with. Without that, any recommendation would be a guess.',
  'advisor.reason.general':
    'Shared hosting suits most small websites: it runs WordPress and plain HTML sites and includes e-mail.',
  'advisor.reason.no-admin':
    'A server you administer yourself is replaced with a provider-maintained one, because you prefer not to do server work.',

  'advisor.alt.shared-if-forms':
    'If the site needs to store form entries or accounts, shared hosting adds PHP and a database.',
  'advisor.alt.shared-email':
    'Static hosting usually has no e-mail; shared hosting includes both the site and e-mail accounts.',
  'advisor.alt.managed':
    'When the application grows, a provider-maintained server gives more room without server work for you.',
  'advisor.alt.managed-growth':
    'If the site grows beyond what a shared server handles, move to a provider-maintained server.',
  'advisor.alt.vps-admin':
    'If you administer servers yourself, a VPS gives the most control for the price.',
  'advisor.alt.shared-start': 'To start small, shared hosting works until traffic grows.',
  'advisor.alt.shared-simple-php':
    'A simple PHP application without background work can also run on shared hosting.',
  'advisor.alt.container':
    'If the application is packaged as a container image, container hosting works too.',
  'advisor.alt.if-php': 'If it is built with PHP (Laravel, Symfony).',
  'advisor.alt.if-node': 'If it is built with Node.js (Next.js, Express, NestJS).',
  'advisor.alt.if-python': 'If it is built with Python (Django, Flask, FastAPI).',
  'advisor.alt.static-simple':
    'If the site is only finished HTML files, static hosting is simpler and cheaper.',

  'advisor.known.database': 'A database. Which kind depends on the application.',
  'advisor.known.database-mysql': 'A MySQL or MariaDB database.',
  'advisor.known.background': 'Processes that keep running in the background, or scheduled tasks.',
  'advisor.known.sites': 'Room for {count} website (domain).',
  'advisor.known.sites-range': 'Room for {min} to {max} websites (domains).',
  'advisor.known.sites-many': 'Room for at least {min} websites (domains).',
  'advisor.known.email':
    'E-mail accounts on your domain, either with the hosting or as a separate service.',
  'advisor.known.location-country':
    'Servers in your country. Ask the provider where its data centers are.',
  'advisor.known.location-eu':
    'Servers in the European Union. Ask the provider where its data centers are.',
  'advisor.known.no-administration':
    'The provider takes care of the server, security updates and backups.',
  'advisor.estimate.storage': 'About {min} to {max} GB for files, by your estimate.',
  'advisor.estimate.storage-under': 'Less than {max} GB for files, by your estimate.',
  'advisor.estimate.storage-over': 'More than {min} GB for files, by your estimate.',
  'advisor.estimate.traffic-small':
    'Up to about 10,000 visits a month, by your estimate. Almost any hosting handles this.',
  'advisor.estimate.traffic-medium': '10,000 to 100,000 visits a month, by your estimate.',
  'advisor.estimate.traffic-large': 'More than 100,000 visits a month, by your estimate.',
  'advisor.estimate.store-large':
    'A large store, by your estimate; database size and speed matter.',
  'advisor.unknown.database':
    'Whether the site stores information that people enter. It decides whether a database is needed.',
  'advisor.unknown.backend':
    'Whether anything has to run in the background. It decides whether simple hosting is enough.',
  'advisor.unknown.sites': 'How many websites you will host.',
  'advisor.unknown.storage':
    'How much space your files need. Check the size of the images and documents you plan to publish.',
  'advisor.unknown.email': 'Whether you need e-mail addresses on your domain.',
  'advisor.unknown.traffic':
    'Expected traffic. Choose a plan that can be upgraded and look at real visitor numbers after launch.',
  'advisor.unknown.location': 'Whether your data has to stay in a particular country or region.',

  'advisor.step.analyze':
    'Check your project with Preflight: it reads the files on your device and tells you what hosting they need.',
  'advisor.step.ask-developer-backend':
    'Ask your developer where the data and background work will run; that part needs its own hosting.',
  'advisor.step.ask-developer-stack':
    'Ask your developer which technology the application uses, then come back or check the project itself.',
  'advisor.step.compare':
    'When you compare plans, go by the requirements in this recommendation, not only by price.',
  'advisor.step.check-project':
    'Once the project exists, check it with Preflight before you buy, to confirm versions and requirements.',
  'advisor.step.email-service':
    'This kind of hosting usually has no e-mail accounts; plan a separate e-mail service for your domain.',
  'advisor.step.measure':
    'Start with a plan that can be upgraded and decide on more resources from measured traffic.',
} as const;
