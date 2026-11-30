import type { DocSection } from '../document';
import type { UserGuideContent } from './types';

/* Source: StayFlow_HDSD.docx, split per product. English version of vi.ts.
   Written from the reader's side: each section is one job to get done (why → steps → result → common situations).
   Shared sections (staff sign-in, shifts, time limits, support) are repeated in each product
   so readers do not have to jump between pages. On-screen labels keep the Vietnamese in brackets. */

const staffLogin = (app: string): DocSection => ({
  id: 'dang-nhap',
  title: 'Signing in',
  blocks: [
    {
      kind: 'p',
      text: 'Every staff member signs in with their own account. Besides your email and password, you also enter a 6-digit verification code that is sent to your email.',
    },
    {
      kind: 'steps',
      items: [
        `Open ${app} and choose the sign-in option for “Staff” (Nhân viên).`,
        'Enter the email and password of your active account at the right property.',
        'Open your email, find the 6-digit verification code and enter it in StayFlow.',
        'If StayFlow asks you to choose a shift, pick the right shift length and confirm.',
        'Check the property name and your account before you start work.',
      ],
    },
    {
      kind: 'p',
      text: 'Result: you land on your work screen. Operations staff may need to choose a shift first; managers currently do not.',
    },
    { kind: 'subheading', text: 'If the verification code does not arrive' },
    {
      kind: 'p',
      text: 'Look in your spam folder and double-check the email you signed in with. Wait until the timer runs out, then ask for a new code, and only use the newest one. Never share your verification code with anyone.',
    },
  ],
});

const forgotPassword: DocSection = {
  id: 'quen-mat-khau',
  title: 'Forgot your password',
  blocks: [
    {
      kind: 'p',
      text: 'If you forget your password, don’t keep guessing. Use “Forgot password?” (Quên mật khẩu) to get a verification code by email and set a new password.',
    },
    {
      kind: 'steps',
      items: [
        'On the sign-in screen, choose “Forgot password?” (Quên mật khẩu).',
        'Enter your account email and ask for a verification code.',
        'Enter the verification code from your email.',
        'Create a new password and type it once more to confirm.',
        'Sign in again with your new password.',
      ],
    },
  ],
};

const shiftStart = [
  {
    kind: 'p',
    text: 'Your shift tells your colleagues and the front desk that you are here and ready to take work. Operations staff choose a 4-hour, 8-hour or 12-hour shift right after entering the verification code.',
  },
  {
    kind: 'steps',
    items: [
      'After entering the verification code, choose the right shift length.',
      'Check the start time and the expected end time of the shift.',
      'Confirm to go to your work screen.',
    ],
  },
  { kind: 'p', text: 'Result: you are on your work screen with your shift running.' },
  { kind: 'subheading', text: 'If you reopen StayFlow during your shift' },
  { kind: 'p', text: 'If your shift is still running, choose to continue it. Don’t start a new one.' },
  {
    kind: 'callout',
    tone: 'warning',
    title: 'Important',
    text: 'Reopening the app does not make your shift longer. Once the shift is over, you can no longer do the things that need a running shift.',
  },
] satisfies DocSection['blocks'];

const shiftEndWarning = {
  kind: 'callout',
  tone: 'warning',
  title: 'Important',
  text: 'Before you end your shift, go over the tasks you are in charge of. StayFlow does not currently pass these tasks on to someone else when you end your shift.',
} satisfies DocSection['blocks'][number];

const notifications: DocSection['blocks'] = [
  { kind: 'p', text: 'Your notification inbox makes sure you don’t miss work. You can get a notification when:' },
  {
    kind: 'ul',
    items: [
      'There is a new task.',
      'A task needs a reminder.',
      'A task nobody has taken is sent to the front desk to assign.',
      'A task is assigned to you.',
      'There is a new message in a channel.',
    ],
  },
  {
    kind: 'p',
    text: 'A notification only counts as read when you tap to open it; just opening the inbox is not enough. To clear all unread counts, use “Read all” (Đọc tất cả) when it is available.',
  },
  { kind: 'p', text: 'When you tap a notification, check that you are in the right account before you carry on.' },
  { kind: 'subheading', text: 'Turning sound on or off' },
];

const slaConfig: DocSection = {
  id: 'cau-hinh-sla',
  title: 'Setting reminder times and when tasks go to the front desk',
  blocks: [
    { kind: 'p', text: 'Each property can set its own time limits for tasks. There are two:' },
    {
      kind: 'ul',
      items: [
        'Reminder time: how long before StayFlow reminds staff about a task.',
        'Front-desk handover time: how long a task can wait with nobody taking it before it goes to the front desk, so the front desk can assign it to the right person.',
      ],
    },
    { kind: 'p', text: 'Only someone who knows how the property runs day to day should change these.' },
    {
      kind: 'steps',
      items: [
        'Open Settings (Cài đặt) → Hotel configuration (Cấu hình khách sạn) → Business configuration (Cấu hình nghiệp vụ). Your account needs permission for this.',
        'Open the task time limits.',
        'Enter the reminder time and the front-desk handover time.',
        'If StayFlow asks you to verify, get the verification code from your email and enter it.',
        'Save, then check the values now in use.',
      ],
    },
    { kind: 'subheading', text: 'When entering the times' },
    {
      kind: 'ul',
      items: [
        'The reminder time must be more than 0 and less than the front-desk handover time; otherwise you will need to enter it again.',
        'If your property has not saved its own settings, StayFlow uses the current default values.',
        'Turning off reminders does not turn off the handover to the front desk. Before you save, be clear whether you are changing the reminder or the handover.',
      ],
    },
  ],
};

const supportTicketSteps = (openStep: string): DocSection['blocks'] => [
  {
    kind: 'p',
    text: 'If you have followed the guide and the problem is still there, send a support request right in StayFlow. It goes to DiiD or the team looking after your property, who will follow it up and reply.',
  },
  {
    kind: 'steps',
    items: [
      openStep,
      'Choose the issue category that fits.',
      'Describe clearly what you were doing, which screen you were on and what happened.',
      'Attach screenshots if they help. Remember to cover passwords, verification codes and anything that is not needed.',
      'Send the request and note down its number so it is easy to follow up later.',
    ],
  },
  { kind: 'p', text: 'The clearer your request, the fewer questions you will be asked back. It helps to include:' },
  {
    kind: 'ul',
    items: [
      'The property name.',
      'The account or role you are using.',
      'When the problem happened.',
      'The room number or task number involved.',
      'The steps you just took and what actually happened.',
      'A screenshot of the problem.',
    ],
  },
];

const roomStatusTable = {
  kind: 'table',
  head: ['Status', 'What it means'],
  rows: [
    ['Ready (Sẵn sàng)', 'The room can take guests again, following your property’s usual process.'],
    ['Occupied (Đang sử dụng)', 'The room has guests or is in use.'],
    ['Needs cleaning (Cần dọn)', 'The room must be cleaned before it goes back to “Ready”.'],
    ['Maintenance (Bảo trì)', 'The room is being repaired or is temporarily out of use.'],
  ],
} satisfies DocSection['blocks'][number];

export const userGuideEn: UserGuideContent = {
  hub: {
    meta: {
      eyebrow: 'Help center',
      title: 'StayFlow user guide',
      description:
        'StayFlow helps your hotel keep track of rooms, record guest stays, give guests a QR code, receive service requests and pass work between the front desk and staff. Depending on your job, you will use the admin site on the web, the front-desk tool on the front-desk computer or the staff app on an Android phone. Guests use the guest service page, which they open by scanning a QR code.',
    },
    intro:
      'You don’t need to read this whole guide. Start with the job you need to do, then open related sections as you need them.',
    rolesTitle: 'What do you need to do?',
    roles: {
      head: ['You are', 'You usually use', 'Read first'],
      rows: [
        [
          'Property owner / Manager',
          'The admin site, the staff app',
          'Signing in, staff, permissions, rooms, settings, support',
        ],
        [
          'Receptionist',
          'The front-desk tool, the staff app',
          'Shifts, checking guests in, QR codes, assigning tasks, connecting your hotel management software',
        ],
        [
          'Housekeeping / operations staff',
          'The staff app',
          'Shifts, taking tasks, messaging, proof photos, finishing tasks',
        ],
        ['Guest', 'The guest service page', 'Scanning the QR code, sending requests, following them and messaging'],
        ['Agency managing several properties', 'The admin site', 'Managing clients, properties and support requests'],
      ],
    },
    note: {
      kind: 'callout',
      tone: 'note',
      title: 'Note',
      text: 'The screens and buttons you see depend on your role, the permissions you have been given and the StayFlow version at your property. If the guide mentions something you can’t see, check your account’s permissions before assuming StayFlow is broken.',
    },
    topicsTitle: 'Which tool are you using?',
    glossaryTitle: 'Common terms',
    glossary: [
      {
        term: 'Stay',
        desc: 'Which room a guest is in, and from when to when. The front desk creates a stay when the guest checks in.',
      },
      {
        term: 'Guest QR code',
        desc: 'The code the front desk gives a guest for each stay. The guest scans it to open the guest service page on their phone, with nothing to install.',
      },
      {
        term: 'Shift',
        desc: 'A 4, 8 or 12-hour period staff choose after signing in, showing who is here and ready to take work.',
      },
      {
        term: 'Assigning tasks',
        desc: 'The front desk gives a task to the right staff member, for example when a task has waited too long with nobody taking it.',
      },
      {
        term: 'Time limits',
        desc: 'Two times each property sets itself: when StayFlow reminds staff, and when a task nobody has taken goes to the front desk to be assigned.',
      },
      { term: 'Room status', desc: 'The current state of a room: Ready, Occupied, Needs cleaning or Maintenance.' },
      {
        term: 'Walkie-talkie',
        desc: 'A feature in the staff app: press and hold the microphone button to talk to everyone in the same channel, just like a handheld walkie-talkie.',
      },
      {
        term: 'Verification code',
        desc: 'A 6-digit code StayFlow emails you when you sign in, reset your password or change permissions and settings.',
      },
      {
        term: 'Support request',
        desc: 'A request you send right in StayFlow when something goes wrong, so DiiD or the team looking after your property can follow it up and reply.',
      },
      {
        term: 'Hotel management software (PMS)',
        desc: 'The software your property already uses, such as KiotViet or KhachSanSo. The front-desk tool can connect to it to pull in rooms and room statuses automatically.',
      },
      {
        term: 'Role',
        desc: 'Your job on the account, such as receptionist or housekeeper, which decides what you can see and do. Individual permissions can still be given or taken away one by one.',
      },
      {
        term: 'Property',
        desc: 'The hotel or place to stay you work at or manage. If you manage several, you switch between them on the admin site.',
      },
    ],
  },
  ui: {
    tocHeading: 'In this article',
    tocMobileHeading: 'Article contents',
    tocAria: 'Guide table of contents',
    anchorLabel: 'Link to section',
    topicNavAria: 'StayFlow tools',
    hubLabel: 'Overview',
    audienceLabel: 'For',
    openTopic: 'View guide',
    nextTopic: 'Next guide',
  },
  topics: {
    console: {
      label: 'Admin site',
      audience: 'Property owners, agencies managing several properties and admin accounts',
      summary: 'The website where property owners manage rooms, staff, permissions and support requests.',
      meta: {
        eyebrow: 'Admin site · On the web',
        title: 'Using the admin site',
        description:
          'The admin site is the StayFlow website for property owners. This article shows how to sign in, choose a property, manage staff and permissions, manage rooms and send a support request.',
      },
      sections: [
        {
          id: 'dang-nhap',
          title: 'Signing in as a property owner',
          blocks: [
            {
              kind: 'p',
              text: 'Property owners sign in to the admin site with the account DiiD or your administrator created for you.',
            },
            {
              kind: 'steps',
              items: [
                'Open the StayFlow sign-in page for “Property owner” (Chủ cơ sở).',
                'Enter your email and password.',
                'Choose “Sign in” (Đăng nhập). If you are on your own computer and don’t want to sign in every time, turn on “Keep me signed in” (Ghi nhớ đăng nhập) when it is available.',
                'Check that you are in the right property before you change anything.',
              ],
            },
            { kind: 'p', text: 'Result: depending on your account’s permissions, you will see sections such as:' },
            {
              kind: 'ul',
              items: [
                '“Rooms” (Phòng)',
                '“Members” (Thành viên)',
                '“Hotel configuration” (Cấu hình khách sạn)',
                '“Support tickets” (Ticket hỗ trợ), where you send support requests',
              ],
            },
          ],
        },
        forgotPassword,
        {
          id: 'dang-xuat',
          title: 'Signing out',
          blocks: [
            {
              kind: 'p',
              text: 'On a shared computer or the front-desk computer, sign out when you are done. Just closing the window may not sign you out.',
            },
          ],
        },
        {
          id: 'chon-co-so',
          title: 'Choosing the right property before you start',
          blocks: [
            {
              kind: 'p',
              text: 'If you manage several properties, you can switch between the ones you are allowed to manage. Everything you see and change belongs to the property you have selected:',
            },
            { kind: 'ul', items: ['The room list.', 'Staff.', 'Settings.', 'Support requests.'] },
            {
              kind: 'callout',
              tone: 'tip',
              title: 'Tip',
              text: 'Make it a habit to check the property name at the top of the screen before adding rooms, editing staff or changing settings, especially right after switching properties.',
            },
          ],
        },
        {
          id: 'thanh-vien',
          title: 'Viewing and managing staff',
          blocks: [
            {
              kind: 'p',
              text: 'The “Members” (Thành viên) section lets you see your staff list, find someone, open their profile and update their details. Depending on your permissions, some of this can also be done in the staff app (on an Android phone).',
            },
            {
              kind: 'steps',
              items: [
                'Open “Members” (Thành viên).',
                'Find the staff member and open their profile.',
                'Change the details you need, such as name, email or phone number (if you have permission).',
                'Save, then open the profile again to check.',
              ],
            },
            { kind: 'subheading', text: 'When a staff member is taking a break from work' },
            { kind: 'p', text: 'Deactivate their account. When you turn it back on, they will need to sign in again.' },
            { kind: 'subheading', text: 'When a staff member can’t sign in' },
            {
              kind: 'p',
              text: 'Check that the account is still active, belongs to the right property, uses the right email and that their access has not been taken away.',
            },
          ],
        },
        {
          id: 'phan-quyen',
          title: 'Giving or taking away permissions',
          blocks: [
            {
              kind: 'p',
              text: 'Every staff member has a role, such as receptionist or housekeeper. The role decides what they can see and do, but it does not automatically come with every related permission: each permission is still given or taken away on its own.',
            },
            {
              kind: 'steps',
              items: [
                'Open the staff member’s profile and go to their permissions.',
                'Choose the permission to give or take away.',
                'If StayFlow asks you to verify, get the verification code from your email and enter it.',
                'Save your changes.',
              ],
            },
            {
              kind: 'p',
              text: 'Result: the staff member’s permissions are updated. If their screen doesn’t show the change yet, ask them to reload the page or sign in again.',
            },
            { kind: 'subheading', text: 'When you have just removed a permission but the button is still there' },
            {
              kind: 'p',
              text: 'Ask the staff member to reload the page and try again. Even if the button still shows on an old screen, they can no longer use a permission that has been taken away.',
            },
          ],
        },
        {
          id: 'phong',
          title: 'Viewing and updating rooms',
          blocks: [
            {
              kind: 'p',
              text: 'You manage your property’s rooms in the “Rooms” (Phòng) section. Use room codes that match how your property already names its rooms.',
            },
            {
              kind: 'steps',
              items: [
                'Open “Rooms” (Phòng).',
                'Choose a room to view, or choose to add a new room (if this option is available).',
                'Enter or change the room code, name, floor, room type and status from the lists available.',
                'Save and check the room in the room list.',
              ],
            },
            { kind: 'subheading', text: 'If your property uses hotel management software (PMS)' },
            {
              kind: 'p',
              text: 'Room codes and names need to be clear enough for that software and StayFlow to recognise them as the same room.',
            },
            { kind: 'subheading', text: 'If you can’t find where to add floors, room types or statuses' },
            {
              kind: 'p',
              text: 'These lists depend on how StayFlow was set up for your property. Contact DiiD instead of creating your own workaround data.',
            },
          ],
        },
        {
          id: 'trang-thai-phong',
          title: 'Room statuses',
          blocks: [{ kind: 'p', text: 'StayFlow uses four statuses to show where each room stands:' }, roomStatusTable],
        },
        {
          id: 'ho-tro',
          title: 'Sending a support request',
          blocks: supportTicketSteps(
            'Open “Support tickets” (Ticket hỗ trợ), where you send support requests, on the admin site.',
          ),
        },
      ],
    },
    extension: {
      label: 'Front-desk tool',
      audience: 'Receptionists and operations staff at the front desk',
      summary:
        'A Chrome add-on on the front-desk computer that helps receptionists check guests in, give out QR codes, assign tasks to staff and connect to the hotel management software you already use.',
      meta: {
        eyebrow: 'Front-desk tool · On the front-desk computer',
        title: 'Using the front-desk tool',
        description:
          'The front-desk tool is a Chrome add-on on the front-desk computer. This article covers signing in and shifts, checking guests in and giving out QR codes, assigning tasks to staff, notifications, time limits and connecting your hotel management software (PMS).',
      },
      sections: [
        staffLogin('the front-desk tool'),
        forgotPassword,
        {
          id: 'ca-lam-viec',
          title: 'Starting and ending your shift',
          blocks: [
            ...shiftStart,
            { kind: 'subheading', text: 'When your shift ends' },
            {
              kind: 'p',
              text: 'In the front-desk tool, choosing “Sign out” (Đăng xuất) during a shift also ends the shift. So:',
            },
            {
              kind: 'ul',
              items: [
                'Once you sign out, that shift can’t be used again; to keep working, sign in again.',
                'If you only want to go to another screen, don’t choose “Sign out”.',
                'On the shared front-desk computer, sign out when you are done. Just closing the window may not sign you out.',
              ],
            },
            shiftEndWarning,
          ],
        },
        {
          id: 'luu-tru',
          title: 'Checking a guest in: creating a stay',
          blocks: [
            {
              kind: 'p',
              text: 'When a guest checks in, you record which room they are in and from when to when. Do this before giving out the QR code, because the guest’s QR code only works during this stay.',
            },
            {
              kind: 'steps',
              items: [
                'Open the “Stays” (Lưu trú) section in the front-desk tool.',
                'Choose the guest’s room.',
                'Enter the actual check-in and check-out times.',
                'Double-check the room and the times.',
                'Confirm to create the stay.',
              ],
            },
            { kind: 'p', text: 'Result: the stay is created and you can give the guest their QR code.' },
            { kind: 'subheading', text: 'When creating a stay ahead of time for a guest who is arriving soon' },
            {
              kind: 'p',
              text: 'Two stays in the same room can’t overlap. If the room already has another stay in that time, you need to choose different times. Stays can run back to back, as long as the first one ends exactly when the next one begins.',
            },
            { kind: 'subheading', text: 'When a guest changes their check-out time' },
            {
              kind: 'p',
              text: 'Open the current stay and change the check-out time. The new time must be valid and must not overlap another stay in that room; otherwise, you need to choose a different time.',
            },
          ],
        },
        {
          id: 'ma-qr',
          title: 'Giving the guest their QR code',
          blocks: [
            {
              kind: 'p',
              text: 'Once the stay is created, give the guest their QR code. By scanning it, the guest opens the guest service page on their phone to ask for cleaning, extra items or report a problem during their stay, with no app to install.',
            },
            {
              kind: 'steps',
              items: [
                'Open the guest’s stay in the “Stays” (Lưu trú) section.',
                'Choose the QR code option.',
                'Check the room and the times the code works.',
                'Let the guest scan it straight from the screen, or print or download the QR code if needed.',
                'Ask the guest to scan it right away, so you know it works before they leave the desk.',
              ],
            },
            { kind: 'p', text: 'Result: the guest can open the guest service page on their own phone.' },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Important',
              text: 'Each QR code is only for the guest of that stay. Don’t post it publicly or send it to anyone else.',
            },
            { kind: 'subheading', text: 'When a guest loses the code or someone else has seen it' },
            {
              kind: 'p',
              text: 'Issue a new QR code from the stay and give it to the guest. The old code may no longer open the guest service page.',
            },
            { kind: 'subheading', text: 'When the guest can’t scan the code' },
            {
              kind: 'ul',
              items: [
                'Show the QR code large enough, without covering the white border around it.',
                'Turn up the screen brightness if the guest scans straight from the screen.',
                'If you are looking at a small preview, open the PDF or zoom in on the code and try again.',
                'Check that the code’s start time has come and that it has not expired.',
                'If a new code has been issued, use the newest one.',
              ],
            },
          ],
        },
        {
          id: 'dieu-phoi',
          title: 'Assigning tasks to staff',
          blocks: [
            {
              kind: 'p',
              text: 'Besides requests from guests, the front desk can create its own tasks for staff, such as checking equipment, restocking supplies or fixing something noticed in a room. You do this in the “Dispatch” (Điều phối) section of the front-desk tool, where tasks are assigned.',
            },
            {
              kind: 'steps',
              items: [
                'Open “Dispatch” (Điều phối).',
                'Choose to create an internal task.',
                'Choose the task category, write what needs doing and pick the room (if needed).',
                'Attach a photo or video if it helps staff understand the situation.',
                'Choose send.',
              ],
            },
            { kind: 'p', text: 'Result: the new task appears in the waiting list for staff to take.' },
            { kind: 'subheading', text: 'When a photo or video didn’t upload' },
            {
              kind: 'p',
              text: 'If the task was created but the attachment failed, upload the file again on that same task. Don’t create a new task just to resend the photo, or you will end up with two identical tasks.',
            },
            { kind: 'subheading', text: 'When a task has waited a long time with nobody taking it' },
            {
              kind: 'p',
              text: 'If a task waits longer than the allowed time with nobody taking it, it goes to the front desk. Someone with permission then chooses the right staff member to assign it to. You can only choose staff who have the right shift, role and permissions at that moment.',
            },
          ],
        },
        {
          id: 'thong-bao',
          title: 'Notifications and sound',
          blocks: [
            ...notifications,
            {
              kind: 'p',
              text: 'In the front-desk tool, you can turn notification sound on or off in Settings (Cài đặt), if available. Turning the sound off does not remove notifications from your inbox.',
            },
          ],
        },
        slaConfig,
        {
          id: 'pms',
          title: 'Connecting your hotel management software',
          blocks: [
            {
              kind: 'p',
              text: 'If your property uses hotel management software that StayFlow supports, such as KiotViet or KhachSanSo (depending on your setup), the front-desk tool can connect to it to:',
            },
            {
              kind: 'ul',
              items: [
                'Bring your starting information from that software into StayFlow.',
                'Keep room statuses up to date with that software.',
              ],
            },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Important',
              text: 'Before connecting, sign in to the right account in your hotel management software, open the right property and give the front-desk tool the access it needs. Don’t do the first-time setup with a trial account unless that account holds your property’s own data.',
            },
            { kind: 'subheading', text: 'First-time setup' },
            {
              kind: 'p',
              text: 'This step brings your hotel details, room types and rooms from your hotel management software into StayFlow.',
            },
            {
              kind: 'steps',
              items: [
                'In the front-desk tool, open “PMS sync” (Đồng bộ PMS), choose the “First-time setup” (Thiết lập lần đầu) tab and pick the software you use.',
                'Check that you are signed in to that software and that the front-desk tool has the access it needs.',
                'Start the first-time setup.',
                'Look at how many items were added, updated or left unchanged.',
                'Open a few rooms in StayFlow to make sure names, codes and floors came through correctly.',
              ],
            },
            { kind: 'subheading', text: 'If the setup fails partway through' },
            {
              kind: 'p',
              text: 'The setup runs in several small steps. If a later step fails, don’t assume that everything brought in before it has been undone.',
            },
            { kind: 'subheading', text: 'Keeping room statuses up to date automatically' },
            {
              kind: 'p',
              text: 'While the “Room status” (Trạng thái phòng) tab in “PMS sync” (Đồng bộ PMS) is running, room status changes in your hotel management software can be carried over to StayFlow like this:',
            },
            {
              kind: 'table',
              head: ['In your hotel management software', 'In StayFlow'],
              rows: [
                ['ready', 'Ready (Sẵn sàng)'],
                ['in-house', 'Occupied (Đang sử dụng)'],
                ['preparing', 'Needs cleaning (Cần dọn)'],
                ['deactivated / Maintenance (Bảo trì)', 'Maintenance (Bảo trì)'],
              ],
            },
            {
              kind: 'p',
              text: 'Only rooms that are active and match on both sides are updated. If the two sides don’t recognise a room as the same room, its status may stay as it is.',
            },
            { kind: 'subheading', text: 'When the two sides show different things' },
            {
              kind: 'ul',
              items: [
                'Check that the “Room status” (Trạng thái phòng) tab in “PMS sync” (Đồng bộ PMS) is still running.',
                'Check that you are still signed in to your hotel management software and that the front-desk tool still has access.',
                'Compare the room codes and names on both sides.',
                'Refresh StayFlow and look again.',
                'If only one room is wrong, note the room number, the status on each side and when it happened.',
                'If many rooms are wrong, don’t fix them all by hand. Send a support request instead, because fixing by hand makes it even harder to compare the two sides.',
              ],
            },
          ],
        },
        {
          id: 'ho-tro',
          title: 'Sending a support request',
          blocks: supportTicketSteps(
            'Open Settings (Cài đặt) → Support requests (Yêu cầu hỗ trợ) in the front-desk tool.',
          ),
        },
      ],
    },
    mobile: {
      label: 'Staff app',
      audience: 'Housekeeping, operations staff, receptionists and managers',
      summary:
        'The Android phone app that helps staff take and finish tasks, send messages, see notifications and use the walkie-talkie.',
      meta: {
        eyebrow: 'Staff app · On Android phones',
        title: 'Using the staff app',
        description:
          'The staff app is the StayFlow app for Android phones. This article covers signing in and shifts, taking tasks, messaging, sending proof photos and finishing tasks, notifications and the walkie-talkie.',
      },
      sections: [
        staffLogin('the staff app'),
        forgotPassword,
        {
          id: 'ca-lam-viec',
          title: 'Starting and ending your shift',
          blocks: [
            ...shiftStart,
            { kind: 'subheading', text: 'When your shift ends' },
            {
              kind: 'p',
              text: 'At the end of your shift, go to Settings (Cài đặt) and choose “End shift” (Kết thúc ca).',
            },
            {
              kind: 'p',
              text: 'If you sign out during your shift, the shift may end too and can’t be used again. If you only want to go to another screen, don’t choose “Sign out” (Đăng xuất).',
            },
            shiftEndWarning,
          ],
        },
        {
          id: 'nhan-viec',
          title: 'Taking a task',
          blocks: [
            {
              kind: 'p',
              text: 'During your shift, you see the tasks that match your role and permissions and take the ones you will do. Once you take a task, you are the only person in charge of it.',
            },
            {
              kind: 'steps',
              items: [
                'Open “Tasks” (Công việc).',
                'Choose the “Waiting” (Chờ nhận) list.',
                'Open the task and read the details, the room and any attachments carefully.',
                'Choose to take the task.',
              ],
            },
            { kind: 'p', text: 'Result: the task moves to your list of tasks in progress.' },
            { kind: 'subheading', text: 'When you can’t take a task' },
            {
              kind: 'ul',
              items: [
                'Check that your shift is still running.',
                'Check that you have the right role and permissions.',
                'Someone else may have already taken the task.',
                'The task may have gone to the front desk, so they can assign it to the right person themselves.',
              ],
            },
          ],
        },
        {
          id: 'trao-doi',
          title: 'Messaging a guest about a task',
          blocks: [
            {
              kind: 'p',
              text: 'For a guest’s request, the person in charge can message the guest directly in “Messages” (Trao đổi). Only the people allowed on that task can read and send messages.',
            },
            {
              kind: 'p',
              text: 'Once the task is finished or cancelled, the conversation can still be read, but no more messages can be sent.',
            },
          ],
        },
        {
          id: 'hoan-thanh',
          title: 'Sending proof photos and finishing a task',
          blocks: [
            {
              kind: 'p',
              text: 'When you are done, mark the task as finished right in the app. If your property asks for it, attach a photo or video that shows the real result, such as the room after cleaning or the equipment after it was fixed.',
            },
            {
              kind: 'steps',
              items: [
                'Open the task you are in charge of.',
                'Go over the details and make sure the job is really done.',
                'Add proof photos or videos (if needed).',
                'Wait for the files to finish uploading.',
                'Choose to finish the task.',
              ],
            },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Important',
              text: 'Finishing a cleaning task does not set the room to “Ready” (Sẵn sàng) by itself. Changing the room status is a separate step, following your property’s process or the hotel management software (PMS) your property uses.',
            },
            { kind: 'subheading', text: 'When you can’t finish a task' },
            {
              kind: 'ul',
              items: [
                'Check that you are the person in charge of the task.',
                'Check that your shift is still running.',
                'Wait for any proof photos or videos to finish uploading.',
              ],
            },
          ],
        },
        {
          id: 'thong-bao',
          title: 'Notifications and sound',
          blocks: [
            ...notifications,
            {
              kind: 'p',
              text: 'On an Android phone, sound also depends on the phone’s own notification settings. Turning the sound off does not remove notifications from your inbox.',
            },
          ],
        },
        {
          id: 'bo-dam',
          title: 'Using the walkie-talkie',
          blocks: [
            {
              kind: 'p',
              text: 'The walkie-talkie lets you talk quickly to everyone in the same channel: press and hold to speak, just like a handheld walkie-talkie. It is not a normal phone call. You need an account with the right permission and an open internal channel.',
            },
            {
              kind: 'steps',
              items: [
                'Open an internal channel that has a walkie-talkie.',
                'Allow microphone access when your phone asks.',
                'Join the walkie-talkie.',
                'Press and hold the microphone button while you speak, and let go when you are done.',
                'Check the list of participants to see who is in the channel with you.',
              ],
            },
            { kind: 'subheading', text: 'When you can’t hear or be heard' },
            {
              kind: 'ul',
              items: [
                'Check that the app is allowed to use the microphone.',
                'Check that you and your colleagues are in the same channel.',
                'Check the walkie-talkie connection and your network.',
                'If the connection drops, leave the channel and join again.',
              ],
            },
          ],
        },
        slaConfig,
        {
          id: 'ho-tro',
          title: 'Sending a support request',
          blocks: supportTicketSteps('Open Settings (Cài đặt) → Support requests (Yêu cầu hỗ trợ) in the staff app.'),
        },
      ],
    },
    guest: {
      label: 'Guests',
      audience: 'Guests staying at a property who have been given a QR code',
      summary:
        'The guest service page opens when you scan a QR code, with nothing to install, so you can send requests, follow them and message staff.',
      meta: {
        eyebrow: 'Guest service page',
        title: 'Guide for hotel guests',
        description:
          'How to scan the QR code to open the guest service page, send requests, follow them and message hotel staff.',
      },
      sections: [
        {
          id: 'quet-qr',
          title: 'Scan the QR code to get started',
          blocks: [
            {
              kind: 'p',
              text: 'You don’t need an account or an app. Just scan the QR code the hotel gave you, and the guest service page opens right on your phone.',
            },
            {
              kind: 'steps',
              items: [
                'Open your phone’s camera, and allow camera access if asked.',
                'Point the camera at the QR code.',
                'Open the StayFlow link that appears on the screen.',
                'Check that the hotel and room are yours before sending a request.',
              ],
            },
            { kind: 'subheading', text: 'If you reload the page' },
            {
              kind: 'p',
              text: 'The guest service page doesn’t keep you signed in the way staff accounts do. If you reload the page, you may sometimes need to scan the QR code again to carry on.',
            },
          ],
        },
        {
          id: 'gui-yeu-cau',
          title: 'Sending a service request',
          blocks: [
            {
              kind: 'p',
              text: 'Choose the type of service, write what you need and send it straight to the team in charge.',
            },
            {
              kind: 'steps',
              items: [
                'Open “Services” (Dịch vụ).',
                'Choose the request category that fits.',
                'Write a short note that tells staff clearly what you need.',
                'Attach a photo or video if the screen allows it and it really helps.',
                'Choose send.',
              ],
            },
            { kind: 'p', text: 'Result: you can follow the request you just sent in “Requests” (Yêu cầu).' },
            {
              kind: 'callout',
              tone: 'tip',
              title: 'Tip',
              text: '“Room 204 needs 2 more bath towels” is much clearer than “Need help”. A clear request helps staff act quickly without having to ask you again.',
            },
          ],
        },
        {
          id: 'theo-doi',
          title: 'Following, messaging about and cancelling a request',
          blocks: [
            { kind: 'p', text: 'In “Requests” (Yêu cầu), open any request to see how it is going.' },
            { kind: 'subheading', text: 'If you want to message staff' },
            {
              kind: 'p',
              text: 'Once a staff member has taken your request, you can message the person in charge in “Messages” (Trao đổi).',
            },
            { kind: 'subheading', text: 'If you want to cancel a request' },
            {
              kind: 'p',
              text: 'You can cancel while the request is still waiting and nobody has taken it (if the screen shows a cancel button). Once someone has taken it or it is done, it can no longer be cancelled.',
            },
            {
              kind: 'callout',
              tone: 'note',
              title: 'Note',
              text: 'You can only see the requests from your own stay. Proof photos staff take when finishing a task are the hotel’s internal records and are not shown to guests.',
            },
          ],
        },
        {
          id: 'khong-vao-duoc',
          title: 'If the QR code doesn’t get you in',
          blocks: [
            { kind: 'p', text: 'If you scan the code and can’t get in, check that:' },
            {
              kind: 'ul',
              items: [
                'The QR code is the one the hotel gave you for this stay.',
                'The code’s start time has come and it has not expired.',
                'The code has not been replaced. If the hotel has given you a new one, use the newest code.',
                'You try opening the QR code at a larger size and scan again.',
              ],
            },
          ],
        },
      ],
    },
    support: {
      label: 'Troubleshooting',
      audience: 'Everyone who uses StayFlow',
      summary: 'Quick fixes for common situations, and how to send a support request when you need more help.',
      meta: {
        eyebrow: 'Support',
        title: 'Quick fixes for common situations',
        description:
          'What to check yourself before sending a support request, and what to include so you get an answer faster.',
      },
      sections: [
        {
          id: 'khong-nhan-otp',
          title: 'The verification code doesn’t arrive',
          blocks: [
            { kind: 'p', text: 'The 6-digit verification code is sent by email. If it hasn’t arrived:' },
            {
              kind: 'ul',
              items: [
                'Check that you signed in with the right email.',
                'Look in your spam folder.',
                'Check your internet connection.',
                'Wait until the timer runs out, then ask for a new code, and only use the newest one.',
              ],
            },
            {
              kind: 'p',
              text: 'If you enter the wrong code too many times, it may be locked and you will need to start again.',
            },
          ],
        },
        {
          id: 'khong-thay-chuc-nang',
          title: 'You can sign in but can’t see a feature',
          blocks: [
            {
              kind: 'p',
              text: 'What you see depends on the property you have selected and your account’s role (your job, which decides what you can see and do). Check:',
            },
            {
              kind: 'ul',
              items: [
                'That you have selected the right property.',
                'Your account’s role and permissions.',
                'If your permissions were just changed, reload the page.',
              ],
            },
          ],
        },
        {
          id: 'khong-thay-cong-viec',
          title: 'A staff member can’t see any tasks to take',
          blocks: [
            { kind: 'p', text: 'Check that:' },
            {
              kind: 'ul',
              items: [
                'The staff member is still on shift.',
                'They are in the right team and role.',
                'They have permission to take tasks.',
                'Nobody is in charge of the task yet.',
              ],
            },
          ],
        },
        {
          id: 'khach-khong-vao-qr',
          title: 'A guest can’t get in with the QR code',
          blocks: [
            { kind: 'p', text: 'If a guest scans the code but the guest service page doesn’t open, check that:' },
            {
              kind: 'ul',
              items: [
                'The QR code belongs to the guest’s stay.',
                'The code’s start time has come and it has not expired.',
                'The code has not been replaced by a new one.',
                'You try opening the QR code at a larger size.',
              ],
            },
          ],
        },
        {
          id: 'pms-lech-trang-thai',
          title: 'The room is clean but StayFlow still says “Needs cleaning”',
          blocks: [
            {
              kind: 'p',
              text: 'If your hotel management software (PMS) already shows the room as clean but StayFlow hasn’t changed, check that:',
            },
            {
              kind: 'ul',
              items: [
                'The “Room status” (Trạng thái phòng) tab in “PMS sync” (Đồng bộ PMS) on the front-desk tool is running.',
                'You are still signed in to your hotel management software.',
                'The room is matched correctly between that software and StayFlow.',
                'If it still doesn’t work, note the room number and when it happened.',
              ],
            },
          ],
        },
        {
          id: 'khong-co-am-thanh',
          title: 'Notifications make no sound',
          blocks: [
            {
              kind: 'p',
              text: 'Check the sound settings in StayFlow (in the front-desk tool or the staff app) and your Android phone’s notification permissions. Even with the sound off, notifications still arrive in your inbox as usual.',
            },
          ],
        },
        {
          id: 'khong-hoan-thanh',
          title: 'You can’t finish a task',
          blocks: [
            { kind: 'p', text: 'Check that:' },
            {
              kind: 'ul',
              items: [
                'You are the person in charge of the task.',
                'Your shift is still running.',
                'Any proof photos or videos have finished uploading.',
              ],
            },
          ],
        },
        {
          id: 'bo-dam',
          title: 'You can’t hear or be heard on the walkie-talkie',
          blocks: [
            {
              kind: 'p',
              text: 'The walkie-talkie in the staff app lets you press and hold to talk to the whole team. If you can’t hear or be heard, check that:',
            },
            {
              kind: 'ul',
              items: [
                'The app is allowed to use the microphone.',
                'You and your colleagues are in the same channel.',
                'The walkie-talkie connection and your network are working.',
                'If the connection drops, leave the channel and join again.',
              ],
            },
          ],
        },
        {
          id: 'them-tro-giup',
          title: 'When you need more help',
          blocks: [
            {
              kind: 'p',
              text: 'If you have followed the guide and the problem is still there, send a support request right in StayFlow:',
            },
            {
              kind: 'ul',
              items: [
                'On the admin site: open “Support tickets” (Ticket hỗ trợ), where you send support requests.',
                'In the front-desk tool or the staff app: open Settings (Cài đặt) → Support requests (Yêu cầu hỗ trợ).',
              ],
            },
            { kind: 'p', text: 'To help the support team understand quickly, include:' },
            {
              kind: 'ul',
              items: [
                'The property name.',
                'The account or role you are using.',
                'When it happened.',
                'The room number or task number involved.',
                'A screenshot, with sensitive details covered.',
              ],
            },
            {
              kind: 'callout',
              tone: 'warning',
              title: 'Important',
              text: 'If the problem involves your hotel management software or room statuses, don’t fix many rooms by hand before it has been confirmed. Doing so makes the two sides harder to compare.',
            },
          ],
        },
      ],
    },
  },
};
