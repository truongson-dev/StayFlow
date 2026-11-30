import { YOUTUBE_CHANNEL_URL } from '../landing-content/videos';
import type { Content } from './types';

// English translation of vi.ts (the Vietnamese master copy). Keep the object
// shape, key order and array lengths identical to vi.ts: components map array
// indexes to icons and images. Every feature claim mirrors vi.ts, which is
// checked against HUONG_DAN_KIEM_THU_BLACKBOX.md; do not add or drop facts here.

export const en: Content = {
  nav: {
    solutions: {
      label: 'Solutions',
      items: [
        {
          label: 'Guest service page',
          desc: 'Guests scan a QR code to send requests, no app to install',
          page: 'guide',
          topic: 'guest',
        },
        {
          label: 'Front-desk tool',
          desc: 'The front desk works right on the counter computer',
          page: 'guide',
          topic: 'extension',
        },
        {
          label: 'Staff app',
          desc: 'Housekeeping gets tasks on Android phones and iPhones',
          page: 'guide',
          topic: 'mobile',
        },
        {
          label: 'Admin site',
          desc: 'Owners set things up and keep an eye on them from anywhere',
          page: 'guide',
          topic: 'console',
        },
      ],
      featured: {
        title: 'See StayFlow at work',
        desc: 'Videos of the front desk, housekeeping and owner tasks.',
        cta: 'Watch the demo videos',
        href: '#xem-demo',
      },
    },
    menu: [
      { label: 'Features', href: '#tinh-nang' },
      { label: 'Pricing', href: '#bang-gia' },
      { label: 'Demo videos', href: '#xem-demo' },
    ],
    support: {
      label: 'Support',
      items: [
        { label: 'User guide', page: 'guide' },
        { label: 'Troubleshooting', page: 'guide', topic: 'support' },
        { label: 'FAQ', href: '#faq' },
        { label: 'Get the apps', href: '#ung-dung' },
        { label: 'Contact', href: '#lien-he' },
      ],
    },
    brochure: 'Product brochure',
    demo: 'Book a demo',
    trial: 'Start free trial',
    signIn: 'Sign in',
    signInOwnerLabel: 'Hotel owner',
    signInOwnerDesc: 'Manage your hotel',
    signInSystemLabel: 'Internal admin',
    signInSystemDesc: 'StayFlow system',
  },
  hero: {
    eyebrow: 'Operations software for hotels, homestays and serviced apartments',

    headline: 'A clear workflow',
    headlineRotating: { before: 'for\u00a0', words: ['hotels', 'homestays', 'serviced apartments'] },

    sub: 'From taking a request to assigning and completing it, StayFlow helps your hotel team coordinate work in one shared system.',

    ctaPrimary: 'Start free trial',
    ctaSecondary: 'Book a consultation',
    linkExplore: 'See how it works',
    follow: 'Follow StayFlow',

    badges: [
      'Guests scan a QR code, no app to install',
      'The front desk works right on the counter computer',
      'Housekeeping gets tasks on Android phones and iPhones',
      'Owners keep an eye on things from anywhere',
      'Walkie-talkie for the whole team',
      'Pulls your room list from your hotel management software',
      'Changing staff permissions needs a verification code',
    ],

    highlightsTitle: 'Requests handled, every task in view',
    highlights: [
      {
        title: 'Guests request with ease',
        desc: 'Scan a QR code for cleaning, extra supplies or repairs — no app to install.',
      },
      {
        title: 'The right team on shift',
        desc: 'Requests reach the team on duty. The front desk is alerted when a request stays unclaimed beyond the set time.',
      },
      {
        title: 'Completion with confirmation',
        desc: 'Staff add photos or videos when work is done. Guests and the front desk can follow the results.',
      },
      {
        title: 'Stay informed from anywhere',
        desc: 'Owners follow task progress and room status directly in the system.',
      },
    ],

    statTitle: 'Today at the hotel',

    showcasePanel: {
      statRows: [
        {
          label: 'Guests in house',
          value: '38',
        },
        {
          label: 'Requests waiting',
          value: '12',
        },
        {
          label: 'Rooms to clean',
          value: '15',
        },
      ],

      recentTitle: 'Just finished',
      recentViewAll: 'View all',

      recentRows: [
        {
          name: 'Nguyễn Thu Hà',
          room: 'P102',
          time: '10:24',
        },
        {
          name: 'Trần Minh Quân',
          room: 'P205',
          time: '10:15',
        },
        {
          name: 'Lê Ngọc Anh',
          room: 'P204',
          time: '09:30',
        },
      ],

      slides: [
        'Front desk staff checking a guest in and handing over a QR code at the desk',
        'Front desk staff reviewing waiting requests on the front desk computer',
        'Guest receiving a welcome card with a QR code at check-in',
        'Front desk staff assigning a request that nobody has picked up yet',
        'Guest service page on a phone, opened by scanning the QR code',
        'Staff app with chat channels for the front desk, housekeeping and maintenance',
        'StayFlow admin site showing room counts by status: ready, occupied, needs cleaning, maintenance',
      ],
    },
  },
  ecosystem: {
    overline: 'Right person, right time',
    title: 'Every task reaches the right person and gets done on time',
    desc: 'Requests reach the right team on shift. Staff are reminded when nobody accepts; after the configured time, the front desk is notified to coordinate.',
    pointTitles: ['Work by shift', 'Timely reminders', 'Cleaning after checkout', 'Confirm completion'],
    points: [
      'Shifts of 4, 8 or 12 hours. Staff see tasks only while on shift.',
      'The hotel sets reminder timing and when to alert the front desk.',
      'Checkout creates a cleaning task without a separate message.',
      'Staff send photos or videos to confirm the result.',
    ],
    note: 'The front desk steps in only when needed, instead of chasing each person.',
    slides: [
      'Manager reviewing the day’s staff activity',
      'Housekeeping staff cleaning a room after checkout, ready for the next guest',
      'A manager’s desk with the day’s figures',
    ],
  },
  problems: {
    overline: 'Guest requests in one place',
    title: 'Every guest request in one place',
    desc: 'Guests send requests by QR and the front desk creates tasks at the counter. One shared list keeps ownership and progress clear.',
    pointTitles: ['Send a request', 'QR for the stay', 'Track progress', 'Front desk tasks'],
    points: [
      'Request cleaning, supplies or repairs, with photos and videos.',
      'The QR code works only during the guest’s stay.',
      'Guests follow status and chat within each request.',
      'Create housekeeping and maintenance requests at the counter.',
    ],
    gallery: {
      label: 'Teams handling guest requests',
      previous: 'Previous photo',
      next: 'Next photo',
      slides: [
        {
          label: 'Front desk',
          alt: 'Guests speaking with staff at the reception desk',
          caption: 'From guest requests to coordination at the front desk.',
        },
        {
          label: 'Housekeeping',
          alt: 'Staff member cleaning a hotel hallway',
          caption: 'Housekeeping receives and handles requests during the shift.',
        },
        {
          label: 'Maintenance',
          alt: 'Worker inspecting a ceiling access panel',
          caption: 'Maintenance teams coordinate repairs.',
        },
      ],
    },
    note: 'Every request has someone clearly responsible for it.',
    caption:
      'Every request is tracked from the moment a guest scans the QR code until staff finish and send a confirmation photo.',
    imageAlt: 'Guest talking with front desk staff at the front desk while other departments are busy',
  },
  solution: {
    title: 'Every step in one place',
    desc: 'The front desk checks the guest in and hands over a QR code. The guest scans it to send requests; staff on shift pick them up, message the guest and send a photo when done. When the guest checks out, the room switches to needs cleaning and a cleaning task appears right away. Everything is recorded in one place.',
    cards: [
      {
        title: 'A QR code the moment guests check in',
        desc: 'The front desk picks the room and check-in and check-out times, then hands the guest a QR code. It only works during the stay.',
      },
      {
        title: 'Everything in one place',
        desc: 'Rooms, guests in house, staff, tasks and notifications all live together, kept separate for each property.',
      },
      {
        title: 'Tasks by team and shift',
        desc: 'A task only reaches staff in the right team who are on shift and allowed to take it.',
      },
      {
        title: 'Clear time limits',
        desc: 'If nobody picks it up, staff get a reminder; if it waits too long, it goes to the front desk to assign. Your hotel sets the times.',
      },
      {
        title: 'Done means a photo',
        desc: 'Staff must send a photo or video before marking a task done; the guest and the front desk can both see how it is going.',
      },
      {
        title: 'Works with the software you already have',
        desc: 'The front-desk tool pulls rooms and room statuses from the hotel management software (PMS) you already use, so nothing has to be typed again.',
      },
    ],
  },
  modules: {
    overline: 'USE WHAT YOU NEED',
    title: 'Start with check-in and guest requests, grow as your team grows',
    desc: 'A small hotel can start with just the admin site and the front-desk tool (a Chrome add-on on the front-desk computer): check guests in, hand out QR codes and receive guest requests. Once you have a housekeeping team, add the staff app on Android phones or iPhones to take tasks by shift, message and use the walkie-talkie. If you already use hotel management software, turn on the connection so you never retype your room list.',
    points: [
      'Start where things slip most: guest requests and rooms that need cleaning',
      'Add the staff app, walkie-talkie and software connection when you need them',
      'Room, guest and task data stays intact as you grow',
    ],
    note: 'Your hotel picks what to use first, with no need to change how everything works on day one.',
    imageAlts: [
      'Guest scanning a QR code on their phone at the front desk',
      'Front desk staff checking a guest in and printing a QR card',
      'Front desk staff following requests and room statuses on a screen in the lobby',
      'Front desk team and manager discussing work during a shift',
    ],
    cards: [
      {
        title: 'QR codes for guests',
        desc: 'The front desk checks guests in, then creates and prints their QR code. Guests scan it to open the service page on their phone, nothing to install.',
      },
      {
        title: 'Front-desk tool',
        desc: 'Installed in Chrome on the front-desk computer to check guests in, look up guest codes and send each request to the right person.',
      },
      {
        title: 'Room management',
        desc: 'Floors, room types and four statuses: ready, occupied, needs cleaning, maintenance. When a guest checks out, the room switches to needs cleaning.',
      },
      {
        title: 'Admin site for owners',
        desc: 'Manage rooms, staff and hotel settings, and send support requests. Switch between properties you own.',
      },
      {
        title: 'Staff app',
        desc: 'Take tasks by shift, message guests, send a photo when done and talk over the walkie-talkie with a single press and hold.',
      },
      {
        title: 'Housekeeping tasks',
        desc: 'Tasks wait for the right team, with a reminder before the time limit and a hand-off to the front desk when late. Finished work needs a photo.',
      },
      {
        title: 'Hotel management software connection',
        desc: 'Pulls hotel details, room types, rooms and room statuses automatically from supported hotel management software.',
      },
      {
        title: 'Safe permissions',
        desc: 'Grant each permission to each staff member and hand off limited rights. Important actions need a verification code sent by email.',
      },
    ],
  },
  process: {
    title: 'Eight steps from arrival to checkout',
    desc: 'Every step has a clear owner, and every step is recorded.',
    steps: [
      {
        n: '01',
        title: 'The front desk checks the guest in',
        desc: 'Pick the room and check-in and check-out times in the front-desk tool. If another guest already has the room for those hours, choose different times.',
      },
      {
        n: '02',
        title: 'Create and print the QR code',
        desc: 'The QR code works from check-in to check-out time. Print it as a welcome card in A6 or 80 mm, or save it as a PDF.',
      },
      {
        n: '03',
        title: 'The guest scans and sends a request',
        desc: 'The guest opens the service page on their phone, picks a service, writes a few words and attaches a photo or video.',
      },
      {
        n: '04',
        title: 'Staff on shift pick it up',
        desc: 'The task shows up in the waiting list for the right team. Whoever picks it up first handles it.',
      },
      {
        n: '05',
        title: 'Reminder, then the front desk',
        desc: 'If nobody picks it up, staff get a reminder; if it runs late, it goes to the front desk, who chooses the right person.',
      },
      {
        n: '06',
        title: 'Guest and staff message each other',
        desc: 'Chat right inside the request, with photos and videos. Only the guest staying in that room and the person handling the task can read it.',
      },
      {
        n: '07',
        title: 'Done, with a photo',
        desc: 'Staff send a photo or video, then mark the task done. The guest sees it is finished; the front desk can see the photo.',
      },
      {
        n: '08',
        title: 'Checkout and cleaning',
        desc: 'When the guest checks out, the QR code stops working, the room switches to needs cleaning and a cleaning task appears right away.',
      },
    ],
  },
  audience: {
    title: 'The right tool for each person, one rhythm for the team',
    desc: 'The right tool for every role. Information connected in one system.',
    photoCredit: 'Illustrative photo',
    tabs: [
      {
        key: 'owner',
        label: 'Owner',
        headline: 'Stay close to your property, wherever you are.',
        summary: 'Keep rooms, people and daily work together in one system.',
        pointTitles: ['Room overview', 'Team management', 'Multiple properties'],
        points: [
          'Manage floors, room types and room status.',
          'Set up staff accounts and access permissions.',
          'One account, with separate data for each property.',
        ],
        photoAlt: 'A professional working on a laptop in a lounge.',
        cta: 'Explore management tools',
      },
      {
        key: 'operator',
        label: 'Manager',
        headline: 'Know the work. Support your team.',
        summary: 'Follow daily activity and coordinate tasks from your phone.',
        pointTitles: ['See who is on shift', 'Review daily activity', 'Delegate access'],
        points: [
          'See who is on duty and who is busy.',
          'Review shift starts, accepted tasks and room updates.',
          'Grant staff permissions within your assigned scope.',
        ],
        photoAlt: 'A person reviewing work on a laptop at a hostel.',
        cta: 'Explore coordination tools',
      },
      {
        key: 'reception',
        label: 'Front desk',
        headline: 'Welcome guests. Keep work moving.',
        summary: 'Check guests in, issue QR codes and route requests from the front desk.',
        pointTitles: ['Smooth check-in', 'Request coordination', 'Room status updates'],
        points: [
          'Create and print QR welcome cards for guests.',
          'Create department requests and assign overdue work.',
          'Connect the room list from your existing PMS.',
        ],
        photoAlt: 'A receptionist using a tablet at a reception desk.',
        cta: 'Explore the front-desk tool',
      },
      {
        key: 'housekeeping',
        label: 'Staff',
        headline: 'Clear tasks. A connected team.',
        summary: 'Accept work, exchange updates and confirm completion from your phone.',
        pointTitles: ['Tasks for your shift', 'Guest conversations', 'Talk to colleagues'],
        points: [
          'See pending, in-progress and completed work.',
          'Send messages, photos and videos within a request.',
          'Hold the push-to-talk button to reach colleagues.',
        ],
        photoAlt: 'A staff member cleaning a hotel corridor.',
        cta: 'Explore the staff app',
      },
      {
        key: 'guest',
        label: 'Guest',
        headline: 'Help is a few taps away.',
        summary: 'Scan a QR code for services, with no app installation or account required.',
        pointTitles: ['Request a service', 'Follow and chat', 'Access for your stay'],
        points: [
          'Request cleaning, extra supplies or report an issue.',
          'Follow progress and message the staff.',
          'The QR code stops working after checkout.',
        ],
        photoAlt: 'A guest using a phone outside a hotel.',
        cta: 'Explore guest services',
      },
    ],
  },
  dashboard: {
    pointTitles: ['Room status', 'Request progress', 'Staff on shift', 'Work notifications'],
    galleryLabels: ['Room overview', 'Room list', 'Track requests', 'Team on shift', 'Notifications and sound'],
    imageLabels: [
      ['Room overview', 'Room list', 'Front-desk dispatch'],
      ['Room list', 'Room overview', 'Shift in the staff app'],
      ['Front-desk dispatch', 'Guest request progress', 'Request conversation'],
      ['Shift in the staff app', 'Staff assignments', 'Staff directory'],
      ['Front-desk notifications', 'Extension sound settings', 'Front-desk dispatch'],
    ],
    previous: 'Previous view',
    next: 'Next view',
    overline: 'Know the moment things change',
    title: 'Rooms, guests and requests on one screen',
    desc: 'The front desk sees room statuses, guests in house and open requests in one place. Managers review each staff member’s activity right on their phone. Owners stay on top of things even when they are away.',
    points: [
      'Four room statuses: ready, occupied, needs cleaning, maintenance',
      'Requests by stage: waiting, in progress, sent to front desk, done',
      'Who is on shift, who is free, who is busy',
      'The staff app alerts with a sound when a new task arrives or one runs late',
    ],
    note: 'Spot problems before guests have to complain.',
    imageAlt: 'StayFlow admin site with room statuses and the room list',
  },
  videoDemo: {
    overline: 'See it in action',
    title: 'See StayFlow in action',
    desc: 'Choose a situation and see how StayFlow handles it, step by step.',
    points: [
      'Guests fill in their details before arriving, so check-in does not wait',
      'Every guest request has an owner and a deadline',
      'After check-out, the room is ready for the next guest',
      'Shift close and the end-of-day audit with transparent figures',
    ],
    note: 'Choose a video below to see each step in StayFlow.',
    playLabel: 'Play video',
    listAria: 'Video list',
    languageNote: 'The videos are in Vietnamese.',
    guideCta: 'Read the full user guide',
    channelCta: 'More videos on YouTube',
  },
  benefits: {
    title: 'What your hotel gets',
    cards: [
      {
        title: 'No request slips through',
        desc: 'Every guest request has someone on it, a time limit and a confirmation photo when done.',
      },
      {
        title: 'Checkout means a cleaning task',
        desc: 'The room switches to needs cleaning and a cleaning task appears right away, no message needed.',
      },
      {
        title: 'Teams work together smoothly',
        desc: 'Front desk, housekeeping and managers look at the same place, and can call each other on the walkie-talkie when it is urgent.',
      },
      {
        title: 'Guests install nothing',
        desc: 'One QR scan opens the service page on their phone to send requests and message staff.',
      },
      {
        title: 'Clear permissions',
        desc: 'Grant each permission to each staff member. Changing permissions needs a verification code, and the before and after are recorded.',
      },
      {
        title: 'Works with the software you already have',
        desc: 'Pulls rooms and room statuses from your hotel management software, so nothing has to be typed again.',
      },
    ],
  },
  pricing: {
    loading: 'Loading prices…',
    loadFailed: 'Could not load prices.',
    retry: 'Try again',
    unavailable: 'Unavailable for this term',

    title: 'Choose a plan for the way you operate',
    desc: 'From stays and team coordination to operational insights — expand as your needs grow.',
    durations: [
      { key: '1m', label: '1 month', unit: '/month', months: 1 },
      { key: '3m', label: '3 months', unit: '/3 months', months: 3 },
      { key: '6m', label: '6 months', unit: '/6 months', months: 6 },
      { key: '1y', label: '1 year', unit: '/year', months: 12, badge: 'Save more' },
    ],
    maxSavingsHint: 'Save up to {percent}% with a longer term.',
    perMonthEquivalent: 'Equivalent to {price}/month',
    savingsLabel: 'Save',
    viewDetails: 'See all features',
    hideDetails: 'Show less',
    ctaLabel: 'Discuss your plan',
    tiers: [
      {
        name: 'Starter',
        code: 'STARTER',
        tagline: 'A foundation for property management, bringing business and day-to-day operations into one system.',
        limits: {
          rooms: 'Up to 20 rooms',
          staff: 'Up to 5 staff accounts',
          branches: '1 property',
        },
        highlights: [
          'Unified operations across the entire guest stay',
          'Consistent room pricing and payment management',
          'Remote property management with staff access controls',
          'Connect and sync with PMS systems supported by StayFlow',
        ],
        moreFeatures: [
          'Manage hotel services and inventory',
          'Control cash flow, receivables, payables and day-end reconciliation',
          'Connect electronic invoicing through MISA',
        ],
      },
      {
        name: 'Professional',
        code: 'PRO',
        tagline:
          'Coordinate reception, housekeeping and other departments with clear ownership and progress for every task.',
        badge: 'Team operations',
        limits: {
          rooms: 'Up to 50 rooms',
          staff: 'Up to 20 staff accounts',
          branches: '1 property',
        },
        highlights: [
          'Everything in Starter',
          'Assign and coordinate work across departments',
          'Track progress, deadlines and responsibility for each task',
          'Team messaging and push-to-talk communication',
        ],
        moreFeatures: [
          'Keep task history and completion photos with the work',
          'Overdue reminders and escalation to reception',
        ],
        featured: true,
      },
      {
        name: 'Business',
        code: 'BUSINESS',
        tagline: 'See business performance, look up data with AI and identify operational bottlenecks.',
        limits: {
          rooms: 'Up to 100 rooms in total',
          staff: 'Up to 50 staff accounts',
          branches: 'Up to 2 properties',
        },
        highlights: [
          'Everything in Professional',
          'AI chatbot for permission-scoped data queries',
          'Charts for guest, cash-flow and demand analysis',
          'BPMN process visualization and bottleneck monitoring',
          'Management reports, exports and performance tracking',
        ],
        moreFeatures: [],
        elevated: true,
      },
      {
        name: 'Enterprise',
        code: 'ENTERPRISE',
        tagline: 'For accommodation groups with room, staff and property capacity agreed by contract.',
        customPrice: 'Contact us',
        customSuffix: 'for a quote',
        limits: {
          rooms: 'Rooms by contract',
          staff: 'Staff by contract',
          branches: 'Properties by contract',
        },
        highlights: [
          'Everything in Business',
          'Manage multiple properties with one owner account',
          'Set staff permissions for each property',
          'Capacity aligned with your rollout',
        ],
        moreFeatures: [
          'AI, reports and BPMN within each property’s scope',
          'Agree the integration scope before rollout',
        ],
        enterprise: true,
      },
    ],
    note: 'Prices cover the whole plan for the selected term. Room and staff limits apply across all properties in the plan. Enterprise capacity is agreed by contract.',
    noteSecondary:
      'AI, bottleneck analysis and external integrations require configuration. Analysis depends on available operational data.',
    noteScale: 'Need a custom setup? Select the foundation, feature groups and extra capacity in Console.',
  },

  social: {
    title: 'Fits every size',
    desc: 'A homestay with a few rooms and a multi-branch hotel chain need very different things. StayFlow includes the admin site, the front-desk tool, the staff app and the guest service page, so each property uses just the parts it needs.',
    partners: ['Independent hotels', 'Homestays', 'Serviced apartments', 'Accommodation chains', 'Setup partners'],
    testimonials: [],
  },
  faq: {
    title: 'Frequently asked questions',
    items: [
      {
        q: 'Do guests need to install an app?',
        a: 'No. When guests check in, the front desk hands them a QR code. They scan it to open the service page on their phone, send requests and message staff. The code works until checkout time.',
      },
      {
        q: 'Does it suit a small hotel?',
        a: 'Yes. The Starter plan is for properties with up to 20 rooms. The owner can run the front desk with the front-desk tool, with no shift to pick. Add the staff app once more people join.',
      },
      {
        q: 'Can the front desk keep track of every request?',
        a: 'Yes. The front desk sees what stage each request is at, who is on it and which ones are about to run late. Requests nobody picks up within the time your hotel sets go to the front desk to assign. The front desk can also create, edit and delete requests for other teams.',
      },
      {
        q: 'What devices do staff need?',
        a: 'Staff and managers use the staff app on Android phones or iPhones. The iPhone version is on the App Store, and the Android version is on Google Play. The front desk uses the front-desk tool in Chrome on the counter computer, from the Chrome Web Store. Owners and guests only need a browser, nothing to install.',
      },
      {
        q: 'Can we start with just part of it?',
        a: 'Yes. Start with the admin site and the front-desk tool to check guests in and receive their requests. Add the staff app once you have a housekeeping team. If you use hotel management software, turn on the connection to pull your room list automatically. Your data stays intact throughout.',
      },
      {
        q: 'How do we get started?',
        a: 'Leave your details, and the StayFlow team recommends a plan and sets up your hotel on StayFlow. The owner enters the room list (or pulls it from your hotel management software), creates staff accounts and grants permissions. Staff install the app, the front desk installs the tool, and you run a trial on the first few rooms.',
      },
    ],
  },
  events: {
    eyebrow: 'Events',
    title: 'Events & Promotions',
    desc: 'Stay up to date with the latest events, programs and offers from StayFlow.',
  },
  apps: {
    eyebrow: 'Downloads',
    title: 'The right tool for every role',
    desc: 'Owners use the admin site in the browser. The front desk uses the front-desk tool in Chrome on the counter computer. Staff use the app on Android phones or iPhones. Guests scan a QR code to open the service page. Everything comes together in StayFlow.',
    heroStats: [
      { value: '3 roles', label: 'Manager • Staff • Front desk' },
      { value: 'Android & iPhone', label: 'Staff app on the App Store and Google Play' },
      { value: '1 add-on', label: 'Front-desk tool for Chrome' },
    ],
    roles: [
      {
        key: 'manager',
        title: 'Manager',
        desc: 'Keep track of shifts, staff activity and tasks right from your phone.',
        points: [
          'Who is on shift and what they are working on',
          'Grant permissions within the limits you were given',
          'Get notified when a task goes to the front desk',
        ],
        badge: 'For managers',
        helper: 'Uses the staff app, no shift to pick. Owners also use the admin site in the browser.',
      },
      {
        key: 'staff',
        title: 'Staff',
        desc: 'Pick a shift, take tasks for your team and snap a photo when done.',
        points: [
          'Waiting, in-progress and finished tasks',
          'Message guests, send photos and videos',
          'Press-and-hold walkie-talkie',
        ],
        badge: 'For staff',
        helper: 'For housekeeping and operations staff, on Android phones and iPhones.',
      },
      {
        key: 'reception',
        title: 'Front desk',
        desc: 'Check guests in, hand out QR codes and assign requests right at the desk.',
        points: [
          'Check guests in, print QR codes, look up guest codes',
          'Assign late tasks nobody has picked up',
          'Pull rooms from your hotel management software',
        ],
        badge: 'For the front desk',
        helper: 'The front-desk tool in Chrome at the counter; the staff app when away from the desk.',
      },
    ],
    actions: {
      getOn: 'Get it on',
      appStore: 'App Store',
      playStore: 'Google Play',
      chromeExtension: 'Install the front-desk tool',
      chromeExtensionDesc: 'Chrome Web Store — for the front-desk computer',
      staffApp: 'The staff app',
      staffAppDesc:
        'For managers, staff, and the front desk when away from the counter. Runs on Android phones and iPhones.',
      chromeStore: 'Chrome Web Store',
      qrAppStore: 'Scan with your iPhone to download the app',
      qrPlayStore: 'Scan with your Android phone to download the app',
      qrChrome: 'Scan to open the extension page, then install it on the front-desk computer',
    },
    noteTitle: 'Owners and guests install nothing',
    noteDesc:
      'The admin site and the guest service page open right in the browser. Only staff install the phone app, and the front desk installs the tool in Chrome.',
    noteCta: 'Need help installing?',
  },
  form: {
    panelTitle: 'Start with StayFlow',
    panelDesc: 'Request a free trial or book a demo.',
    pausePhotos: 'Pause slideshow',
    resumePhotos: 'Resume slideshow',
    viewPhoto: 'View hotel photo',
    photoCredit: 'Photo',

    title: 'Ready for a smoother-running hotel?',
    desc: 'Leave your details to start a free trial or book a demo. The StayFlow team will get in touch, recommend a plan and run a trial with you on the first few rooms.',
    fields: [
      { name: 'fullname', label: 'Full name' },
      { name: 'phone', label: 'Phone number', type: 'tel' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'need', label: 'What do you need?' },
      { name: 'note', label: 'Additional notes', type: 'textarea', optional: true },
    ],
    cta: 'Start your free trial',
    submitting: 'Sending your request…',
    successTitle: 'Registration received!',
    success:
      'Thank you for your interest in StayFlow. Our team will call or email you shortly to help you start your free trial.',
    again: 'Send another request',
    error: 'The request could not be sent. Please try again or use the contact details below.',
    validation: 'Please fill in your name, phone number, a valid email and what you need.',
    captcha: 'Please tick "I\'m not a robot" and send again.',
    unavailable:
      'Verification is temporarily unavailable, so your registration was not sent. Please try again in a few minutes or email info@diid.vn.',
    duplicate:
      'A trial registration for this email or phone number is already being processed. Please check your mailbox to follow its progress. Thank you.',
  },
  footer: {
    brand:
      'StayFlow helps hotels and other lodging businesses manage guests, guest requests, staff tasks and room statuses in one place.',
    columns: [
      {
        title: 'Solutions',
        items: [
          { label: 'Guest service page', page: 'guide', topic: 'guest' },
          { label: 'Front-desk tool', page: 'guide', topic: 'extension' },
          { label: 'Staff app', page: 'guide', topic: 'mobile' },
          { label: 'Admin site', page: 'guide', topic: 'console' },
        ],
      },
      {
        title: 'About StayFlow',
        items: [
          { label: 'Features', href: '#tinh-nang' },
          { label: 'Roles', href: '#vai-tro' },
          { label: 'Pricing', href: '#bang-gia' },
          { label: 'Demo videos', href: '#xem-demo' },
        ],
      },
      {
        title: 'Support',
        items: [
          { label: 'User guide', page: 'guide' },
          { label: 'Troubleshooting', page: 'guide', topic: 'support' },
          { label: 'FAQ', href: '#faq' },
          { label: 'YouTube channel', href: YOUTUBE_CHANNEL_URL },
        ],
      },
      {
        title: 'Legal',
        items: [
          { label: 'Privacy policy', page: 'privacy' },
          { label: 'Terms of use', page: 'terms' },
        ],
      },
    ],
    company: 'Digital Intelligence Development Co., Ltd. (DiiD)',
    contact: [
      { label: 'Email', value: 'info@diid.vn', href: 'mailto:info@diid.vn' },
      { label: 'Address', value: '188 30 Thang 4 Street, Hoa Cuong Ward, Da Nang City, Vietnam' },
    ],
    follow: 'Follow StayFlow',
    getApp: 'Get the staff app',
    copyright: '© 2026 StayFlow. All rights reserved.',
  },
  productTour: {
    title: 'A screen for every role',
    desc: 'One system, tailored to how each person works.',
    guideCta: 'Read the full guide',
    zoom: 'Enlarge screenshot',
    close: 'Close image',
    roles: [
      {
        label: 'Guests',
        title: 'Guest requests, right from their phone',
        features: ['Request services', 'Follow progress', 'Message staff'],
        details: [
          'Request cleaning, extra amenities or report an issue on your phone without installing an app.',
          'Follow whether your request has been received or is being handled.',
          'Keep the conversation with staff alongside the request.',
        ],
        shots: ['Send a service request', 'Track request progress', 'Message staff'],
      },
      {
        label: 'Front desk',
        title: 'Coordinate work at the front desk',
        features: ['Manage stay details', 'Issue guest QR codes', 'Coordinate requests'],
        details: [
          'View current stays and open room details at the front desk.',
          'Review stay details and issue a QR code to connect guests to their room.',
          'Follow requests and coordinate with the responsible team.',
        ],
        shots: ['Stays', 'Stay details', 'Dispatch'],
      },
      {
        label: 'Staff',
        title: 'Handle tasks and collaborate on shift',
        features: ['View your shift', 'Talk with colleagues', 'Use the walkie-talkie'],
        details: [
          'View your shift and the work to handle on your phone.',
          'Coordinate with colleagues in internal channels.',
          'Speak with colleagues using the in-app walkie-talkie.',
        ],
        shots: ['Current shift', 'Channels', 'Walkie-talkie'],
      },
      {
        label: 'Owners',
        title: 'Keep your property in view',
        features: ['Monitor room status', 'Manage staff', 'Assign permissions'],
        details: [
          'See occupied, available and cleaning-needed rooms in one overview.',
          'Manage the staff working at your property.',
          'Set access permissions according to each person’s responsibilities.',
        ],
        shots: ['Room overview', 'Staff management', 'Permissions'],
      },
    ],
  },
  scenarios: {
    title: 'StayFlow through an operating day',
    desc: 'From a guest’s need to the person who handles it — see each handoff.',
    note: 'Illustrative situations and photographs',
    flowLabel: 'How StayFlow coordinates the work',
    items: [
      {
        kind: 'homestay',
        title: 'An 8-room homestay',
        situation: 'A guest needs extra towels',
        photoAlt: 'Small guesthouse with a sunny garden',
        steps: [
          {
            title: 'Guest requests',
          },
          {
            title: 'Staff handles it',
          },
          {
            title: 'Owner follows up',
          },
        ],
      },
      {
        kind: 'hotel',
        title: 'A 40-room hotel',
        situation: 'Prepare the room after checkout',
        photoAlt: 'A guest speaking with a receptionist at the front desk',
        steps: [
          {
            title: 'Reception assigns',
          },
          {
            title: 'Housekeeping cleans',
          },
          {
            title: 'Reception checks',
          },
        ],
      },
      {
        kind: 'apartment',
        title: 'Serviced apartments',
        situation: 'The owner checks rooms remotely',
        photoAlt: 'Bright apartment living room with a balcony',
        steps: [
          {
            title: 'Staff updates',
          },
          {
            title: 'StayFlow brings it together',
          },
          {
            title: 'Owner checks',
          },
        ],
      },
    ],
  },
  ctaBand: {
    title: 'Ready to run your hotel more smoothly?',
    desc: 'The StayFlow team recommends the right plan and runs a trial with you on your first few rooms.',
    primary: 'Start free trial',
    secondary: 'Chat on Zalo',
  },
  common: {
    sectionEcosystem: 'Ecosystem',
    langNames: { vi: 'Tiếng Việt', en: 'English', ko: '한국어' },
    themeToLight: 'Switch to light mode',
    themeToDark: 'Switch to dark mode',
    siteTitle: 'StayFlow — The operations platform for hotels and stays',
    siteDescription:
      'StayFlow — Operations platform for hotels and stays: guest check-in and QR codes, request dispatch with response times, a staff app for Android and iPhone, and sync with the hotel PMS you already use.',
    brochureTitle: 'StayFlow — Product brochure',
    backToTop: 'Back to top',
    zaloChat: 'Chat with StayFlow on Zalo',
    audienceTabs: 'Roles',
  },
  mockup: {
    hotelName: 'Grand Riverside Hotel',
    metrics: [
      { k: 'Guests in house', s: 'today' },
      { k: 'Requests waiting', s: 'reminder due soon' },
      { k: 'Rooms to clean', s: 'after checkout' },
      { k: 'Staff on shift', s: 'ready for tasks' },
    ],
    roomCount: '20 rooms',
    roomLegend: ['Ready', 'Occupied', 'Needs cleaning', 'Reserved', 'Maintenance'],
    receptionQueue: 'Requests to assign',
    roomPrefix: 'Room',
    pendingStatus: ['Waiting', 'Reminded', 'Sent to front desk'],
    newBadge: 'New',
    serviceLabels: ['Room cleaning', 'Extra supplies', 'Report an issue'],
    guestPortalSub: 'Service page on the phone',
    noApp: 'No app needed',
    guestSteps: ['Scan the QR code', 'Choose a service', 'Track progress'],
    assistantItems: ['Pull room statuses from your management software', 'Spot checkouts and create cleaning tasks'],
    assistantCta: 'Connect software',
  },
};
