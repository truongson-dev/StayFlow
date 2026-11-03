import type { DocumentContent } from '../document';

/* Source: "Điều khoản sử dung.docx".
   English translation aligned with the Vietnamese source text and section structure. */
export const termsEn: DocumentContent = {
  meta: {
    title: 'StayFlow Terms of Use',
    description:
      'These Terms of Use (the “Terms”) set out the general principles governing access to and use of StayFlow. The Terms are read together with the Service Agreement, the Personal Data Protection Policy, the DPA where applicable, and the Product Documentation officially published by DiiD. Each document is binding only within the scope of the corresponding subjects and legal relationships.',
  },
  contactCard: {
    title: 'Questions about these terms?',
    desc: 'Send us an email for support regarding the content of these terms of use.',
    cta: 'Send email',
    email: 'info@diid.vn',
  },
  ui: {
    tocHeading: 'Terms contents',
    tocMobileHeading: 'Terms table of contents',
    tocAria: 'Terms table of contents',
    anchorLabel: 'Link to section',
  },
  sections: [
    {
      id: 'pham-vi-ap-dung-va-chap-nhan-dieu-khoan',
      number: '1',
      title: 'Scope of Application and Acceptance of the Terms',
      blocks: [
        {
          kind: 'p',
          text: 'These Terms set out the principles for accessing, using and managing the use of StayFlow provided by Digital Intelligence Development Co., Ltd. (Công ty TNHH Phát triển Trí tuệ số, “DiiD”). The Terms apply according to the capacity and scope of use of the Customer, the Management Unit, Users, Guests and other validly authorized subjects.',
        },
        {
          kind: 'p',
          text: 'For the Customer, the rights and obligations in using the Service are established under the Service Agreement and the documents validly referred to therein. A person entering into or accepting on behalf of an organization must have the appropriate authority; being granted an account does not in itself give rise to a right of representation.',
        },
        {
          kind: 'p',
          text: 'For Users and Guests, DiiD or the Customer, according to their respective roles, provides an opportunity to review the Terms before that person confirms acceptance under the mechanism applicable to the function being used. Where the system provides a confirmation function, acceptance is given by an appropriate affirmative action and may be recorded according to the capabilities of the system.',
        },
        {
          kind: 'p',
          text: 'Merely opening a link, scanning a QR code, accessing an information page, logging in or continuing to use the Service is not in itself regarded as consent to every personal data processing activity. Consent to the processing of personal data, where required by law, must be notified, obtained and demonstrated separately in accordance with the applicable purposes, roles and regulations.',
        },
        {
          kind: 'p',
          text: 'A person who does not agree with the content of the Terms applicable to them should not confirm acceptance and may contact the Customer or DiiD for an explanation of their rights and obligations and of other lawful means of accessing the services, if any.',
        },
      ],
    },
    {
      id: 'dinh-nghia',
      number: '2',
      title: 'Definitions',
      blocks: [
        {
          kind: 'p',
          lead: 'DiiD/We/the Provider',
          text: 'Digital Intelligence Development Co., Ltd. (Công ty TNHH Phát triển Trí tuệ số), the entity providing the StayFlow solution.',
        },
        {
          kind: 'p',
          lead: 'StayFlow/the Software/the Service',
          text: 'The solution supporting the management and operation of accommodation establishments, including the components provided under the corresponding service package, configuration and version.',
        },
        {
          kind: 'p',
          lead: 'Customer',
          text: 'An organization, household business or other entity with appropriate legal standing that signs a Service Agreement with DiiD or whose right of use is confirmed by DiiD under a valid agreement.',
        },
        {
          kind: 'p',
          lead: 'Accommodation Establishment/Establishment',
          text: 'A hotel, resort, villa or other accommodation model managed by the Customer on StayFlow.',
        },
        {
          kind: 'p',
          lead: 'User',
          text: 'An establishment owner, manager, receptionist, staff member or other person granted an account/access rights according to their duties.',
        },
        {
          kind: 'p',
          lead: 'Guest',
          text: 'An individual who uses the guest-facing functions, including the guest page (PWA), on the basis of a stay, a request or a valid access right.',
        },
        {
          kind: 'p',
          lead: 'Management Unit',
          text: 'An organization or individual assigned to manage, to create establishments and to support the Customer within the scope of the cooperation and the rights granted.',
        },
        {
          kind: 'p',
          lead: 'System Administration',
          text: 'Administrator-level accounts to which DiiD grants permissions according to responsibilities and lawful operational purposes.',
        },
        {
          kind: 'p',
          lead: 'PMS',
          text: 'Accommodation establishment management software; this may be a PMS provided by DiiD in the full package or a third-party PMS connected within the supported scope.',
        },
        {
          kind: 'p',
          lead: 'Customer Data',
          text: 'Data provided, created or synchronized on StayFlow by the Customer, Users, Guests or systems permitted by the Customer, including business, guest, stay, staff, transaction, file and configuration information.',
        },
        {
          kind: 'p',
          lead: 'Third-Party Services',
          text: 'Independent services, systems or infrastructure integrated with or used to support StayFlow, such as an external PMS, invoicing services, email, notifications, application distribution, storage or technical infrastructure.',
        },
        {
          kind: 'p',
          lead: 'Service Agreement',
          text: 'A contract, appendix, approved quotation, purchase order or other commercial agreement in effect between DiiD and the Customer.',
        },
        {
          kind: 'p',
          lead: 'DPA',
          text: 'The personal data processing agreement established between the respective parties corresponding to their roles and the actual processing activities.',
        },
        {
          kind: 'p',
          lead: 'Product Documentation',
          text: 'Guides, functional descriptions, release notices and the technical/operational documents officially published by DiiD.',
        },
      ],
    },
    {
      id: 'tai-khoan-xac-thuc-va-bao-mat-truy-cap',
      number: '3',
      title: 'Accounts, Authentication and Access Security',
      blocks: [
        {
          kind: 'p',
          text: 'Users must use the correct account, role, establishment and scope of duties for which they are authorized. The Customer is responsible for requesting, reviewing, adjusting and revoking the rights of personnel within its scope of management; DiiD is responsible for managing the accounts and rights within DiiD’s scope of administration.',
        },
        {
          kind: 'p',
          text: 'Users are responsible for keeping passwords, verification codes, login sessions, access codes, tokens and QR codes confidential. Such information must not be shared with unauthorized persons; where a feature permits sharing with valid recipients, it must be shared only for the proper purpose and period.',
        },
        {
          kind: 'p',
          text: 'Where there are signs of risk or a change of rights, DiiD may apply reasonable security measures such as requiring re-verification, terminating sessions, restricting access or locking accounts; such measures are implemented in accordance with the Service Agreement and the applicable provisions of law.',
        },
        {
          kind: 'p',
          text: 'Users must promptly notify the Customer or DiiD through the official channels upon discovering that an account, QR code, device or authentication credential has been lost, exposed, appropriated or used abnormally.',
        },
      ],
    },
    {
      id: 'quyen-su-dung-va-pham-vi-dich-vu',
      number: '4',
      title: 'Right of Use and Scope of the Service',
      blocks: [
        {
          kind: 'p',
          text: 'For the term and within the scope established under the Service Agreement, DiiD permits the Customer to access and use StayFlow under a limited, non-exclusive right that may not be transferred or sublicensed contrary to the agreement; no ownership of the software is transferred.',
        },
        {
          kind: 'p',
          text: 'The functions available depend on the service package, the version, account permissions, configuration, devices and the connections supported. The appearance of a function item in the interface does not in itself mean that every Customer is granted the right to use that item.',
        },
        {
          kind: 'p',
          text: 'Appendix 01 provides an overview of the components and operating principles. The specific scope of commitments is determined in the Service Agreement and the product documentation applicable at the time of provision; technical guidance documents do not of themselves alter the core rights or obligations agreed upon.',
        },
        {
          kind: 'p',
          text: 'Registration for a trial, where offered, is a request for DiiD to consider granting trial rights under the conditions notified; it does not in itself create a commercial contract or an obligation to provide the Service indefinitely.',
        },
      ],
    },
    {
      id: 'trach-nhiem-cua-khach-hang-va-nguoi-dung',
      number: '5',
      title: 'Responsibilities of the Customer and Users',
      blocks: [
        {
          kind: 'p',
          text: 'The Customer organizes the operation of the accommodation establishment, assigns duties, manages internal accounts, controls declared information and determines which business operations require approval by an authorized person.',
        },
        {
          kind: 'p',
          text: 'The Customer and Users must check the accuracy, the authority and the lawful basis before confirming bookings, check-in/check-out, prices, receipts/payments, invoices, debts, inventory, tasks and guest data; and must cooperate in correcting errors when inaccurate information is discovered.',
        },
        {
          kind: 'p',
          text: 'The Customer ensures that it has lawful rights over the data, accounts, PMS and third-party components that it connects, instructs or puts into use; and must not request DiiD to carry out any activity that is unlawful or exceeds the rights established.',
        },
        {
          kind: 'p',
          text: 'Users must not place information, images of documents or files containing unnecessary personal data into note fields, conversations or free-form storage locations. Where business operations require the use of such data, the applicable purposes, permissions and data protection guidance must be complied with.',
        },
        {
          kind: 'p',
          text: 'The Customer maintains the devices, connections, operating environment and cooperation necessary for operation. DiiD is responsible for the infrastructure and the work that it directly undertakes to provide under the agreement.',
        },
      ],
    },
    {
      id: 'du-lieu-khach-hang-va-du-lieu-ca-nhan',
      number: '6',
      title: 'Customer Data and Personal Data',
      blocks: [
        {
          kind: 'p',
          text: 'The Customer retains the lawful rights and interests in the Customer Data under its management. The use of StayFlow does not transfer ownership of the data to DiiD; DiiD may only access and process data to the extent necessary to provide, operate, protect and support the Service and to perform its lawful obligations.',
        },
        {
          kind: 'p',
          text: 'With respect to guest and business data for which the Customer determines the purposes and scope of processing, the roles and obligations between the Customer and DiiD are determined according to the actual activities and the DPA where in effect. With respect to data for which DiiD itself determines the processing purposes, such as contact data, the management of provider accounts and support requests within its own scope, DiiD performs its obligations according to its corresponding legal role.',
        },
        {
          kind: 'p',
          text: 'The processing of personal data must have an appropriate basis, transparent information and the scope necessary under the law. The Customer is responsible for the basis and the accuracy of the data that it proactively collects, provides or requests DiiD to process; DiiD remains obliged to fully perform the responsibilities falling within its role and scope of work.',
        },
        {
          kind: 'p',
          text: 'Where a processing activity requires the consent of the data subject, the notification and the obtaining of consent must be clear, given for each purpose and verifiable. Accepting these Terms, logging in or scanning a QR code does not replace consent with respect to personal data in the cases required by law; silence is not regarded as consent.',
        },
        {
          kind: 'p',
          text: 'Data subjects may submit requests relating to personal data through the accommodation establishment that is managing the data or through DiiD’s contact channel in Article 17. The receiving party verifies and handles the request or cooperates in forwarding it to the responsible party, consistent with the roles, the agreements and the time limits prescribed by the applicable law.',
        },
        {
          kind: 'p',
          text: 'Retention periods and the restriction, return, deletion, destruction or de-identification of data are carried out according to the processing purposes and bases, the DPA, the relevant policies and legal requirements. Data belonging to records that the accommodation establishment is required by law to retain is not automatically deleted in full as soon as the guest checks out. Data that no longer needs to be retained must be handled in accordance with the applicable regulations.',
        },
        {
          kind: 'p',
          text: 'DiiD does not sell Customer Data and does not unilaterally use business data controlled by the Customer for independent purposes outside the lawful scope established. Detailed information on the types of data, the purposes, the recipients and the rights of data subjects is set out in the Personal Data Protection Policy, the corresponding notices and the DPA where applicable.',
        },
      ],
    },
    {
      id: 'pms-tich-hop-va-dich-vu-ben-thu-ba',
      number: '7',
      title: 'PMS, Integrations and Third-Party Services',
      blocks: [
        {
          kind: 'p',
          text: 'StayFlow includes a PMS developed by DiiD within the scope of the corresponding service package and may support connection to a third-party PMS. Other integrations, including e-invoicing, email, notifications and technical services, may only be used within the scope configured and supported.',
        },
        {
          kind: 'p',
          text: 'The types of data, the direction of synchronization, status fields, the frequency and the timing of updates depend on the partner system, the rights granted and the configuration. DiiD does not by default commit to two-way synchronization for all data, nor guarantee that data from an external system is always accurate and available.',
        },
        {
          kind: 'p',
          text: 'The Customer must have the lawful right when permitting the connection of a PMS, an account or a third-party service. DiiD is responsible for the integration within the scope committed, but does not control the independent changes of third-party providers; DiiD will cooperate in handling, or give notice of, such changes where they materially affect the Service.',
        },
        {
          kind: 'p',
          text: 'The use of infrastructure, storage, email, notification or integration services does not mean that all Customer Data is transferred to such services. The actual scope of data, the roles of the parties and any transmission or processing abroad must be determined and notified in accordance with the data protection documentation and the relevant legal requirements. It must not be asserted by default that every technical component processes data within the territory of Vietnam.',
        },
        {
          kind: 'p',
          text: 'Independent third-party services may have their own conditions of use. The Customer or the using person is informed of the corresponding conditions where actual use requires direct acceptance with the third party. DiiD does not transfer its mandatory legal responsibilities to a third party merely by means of this reference.',
        },
      ],
    },
    {
      id: 'van-hanh-dich-vu-ho-tro-va-thay-doi',
      number: '8',
      title: 'Service Operation, Support and Changes',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD applies reasonable measures to operate, protect, maintain and support StayFlow within the scope committed. The Service may be interrupted due to maintenance, system or connection incidents, other providers, force majeure events or objective causes; such cases are handled according to the actual level of responsibility and the Service Agreement.',
        },
        {
          kind: 'p',
          text: 'DiiD may update functions, interfaces, compatibility requirements and security measures. If a change materially affects the rights or obligations agreed upon, notification or approval is carried out in accordance with Article 16 and the Service Agreement.',
        },
        {
          kind: 'p',
          text: 'The Customer, Users and Guests may contact support through the functions or the official channels published. Passwords, authentication codes, tokens and unnecessary sensitive data must not be sent through support channels that are not designated for that purpose.',
        },
        {
          kind: 'p',
          text: 'Commitment levels regarding availability, response/remediation times, after-hours support, backups or compensation are determined only under the Service Agreement or another commitment in effect.',
        },
      ],
    },
    {
      id: 'phi-su-dung-stayflow-va-giao-dich-tai-co-so',
      number: '9',
      title: 'StayFlow Usage Fees and Transactions at the Establishment',
      blocks: [
        {
          kind: 'p',
          text: 'Software fees, service packages, payment methods, terms, renewal, refunds or deduction of fees between DiiD and the Customer are governed by the Service Agreement and the valid commercial documents.',
        },
        {
          kind: 'p',
          text: 'Room charges, services, goods, surcharges, deposits, debts and payments that Guests make to the accommodation establishment are transactions between the guest and the Customer, and are not by default amounts collected or provided directly by DiiD, unless otherwise agreed and actually provided.',
        },
        {
          kind: 'p',
          text: 'Where the Customer uses the goods/services sales functions on the PWA, the Customer is responsible for publishing and ensuring the accuracy of the information on the goods/services, prices, taxes, fees, booking/cancellation/exchange conditions, refunds and the policy for resolving guest requests before confirming a transaction, in accordance with the applicable regulations. DiiD is responsible for the technical functions and the obligations belonging to the portion of the services that it provides.',
        },
        {
          kind: 'p',
          text: 'Submitting a request, creating an order, issuing an internal invoice or a draft on StayFlow does not in itself mean that the transaction has been approved, that payment has been completed or that a valid e-invoice has been issued. The effective status is determined according to the operations performed, the confirmations given and the applicable provisions of law.',
        },
        {
          kind: 'p',
          text: 'The Customer is responsible for the tax, invoicing, documentation and reconciliation obligations of the accommodation establishment, except for the work that DiiD undertakes to perform under a valid agreement. E-commerce obligations, if they arise according to the actual transaction model, are performed according to the legal role of each party.',
        },
      ],
    },
    {
      id: 'quyen-so-huu-tri-tue',
      number: '10',
      title: 'Intellectual Property Rights',
      blocks: [
        {
          kind: 'p',
          text: 'The rights in the source code, architecture, design, interfaces, documentation, trademarks and other components of StayFlow belong to the respective owner or to the party holding lawful licensing rights. Nothing in these Terms transfers ownership of such assets to the Customer or to Users.',
        },
        {
          kind: 'p',
          text: 'Beyond the scope permitted by law or by agreement, the using person must not copy, distribute, sublicense, modify or unlawfully exploit the source code, or create derivative works from components owned by DiiD or its licensors.',
        },
        {
          kind: 'p',
          text: 'Data, images and content provided by the Customer or by the using person do not become the property of DiiD merely because they are processed on StayFlow. The parties must respect the intellectual property rights and the data rights of other subjects.',
        },
        {
          kind: 'p',
          text: 'DiiD may use feedback and improvement suggestions to develop the product within the scope permitted by law and by agreement; confidential data or personal data must not be disclosed for this purpose without a lawful basis.',
        },
      ],
    },
    {
      id: 'hanh-vi-bi-cam-va-su-dung-chap-nhan-duoc',
      number: '11',
      title: 'Prohibited Acts and Acceptable Use',
      blocks: [
        { kind: 'p', text: 'The using person must not carry out or facilitate the following acts:' },
        {
          kind: 'ul',
          items: [
            'Accessing accounts, data, rooms, stays, tasks, messages or files beyond the rights granted.',
            'Bypassing, disabling or unlawfully interfering with the authentication, authorization, logging, access restriction and safety mechanisms of StayFlow.',
            'Distributing malicious code, causing overload, intruding or exploiting vulnerabilities without the right or valid permission to do so.',
            'Impersonation, fraud, harassment, or infringement of the privacy, honour, intellectual property rights or other lawful rights of others.',
            'Collecting, uploading, sharing, exploiting or retaining personal data and files for which the person has no lawful basis or authority.',
            'Using automated tools, APIs or unauthorized integrations to retrieve data or to perform bulk operations that affect the system and other subjects.',
          ],
        },
        {
          kind: 'p',
          text: 'This provision does not prevent testing, assessment, vulnerability reporting or the exercise of lawful rights permitted by DiiD or by a competent subject through appropriate means.',
        },
      ],
    },
    {
      id: 'bao-mat-thong-tin',
      number: '12',
      title: 'Confidentiality of Information',
      blocks: [
        {
          kind: 'p',
          text: 'Each party is responsible for protecting the confidential information that it lawfully receives in the course of providing or using StayFlow, for limiting its use to the scope of the work and for disclosing it only to persons who need to know, who are under a confidentiality obligation or where there is an appropriate legal basis.',
        },
        {
          kind: 'p',
          text: 'Confidential information does not include information that has lawfully been made public; that the receiving party already lawfully knew; that is received from another person entitled to provide it; or that is independently developed without using the confidential information of the other party.',
        },
        {
          kind: 'p',
          text: 'Disclosure of information at the lawful request of a competent authority is carried out to the extent necessary and in accordance with the applicable procedures. The obligations of confidentiality and of personal data protection continue in effect for the period required by law, by the DPA or by the Service Agreement.',
        },
      ],
    },
    {
      id: 'tam-ngung-va-cham-dut-dich-vu',
      number: '13',
      title: 'Suspension and Termination of the Service',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD may apply appropriate measures to restrict rights or to suspend the Service where there are reasonable grounds concerning a security risk, unauthorized access, a material violation, a lawful request of a competent authority or an incident requiring the protection of the system and of other subjects.',
        },
        {
          kind: 'p',
          text: 'Where the actual circumstances permit, DiiD gives notice of the reason and the scope of impact through an appropriate channel, and provides an opportunity for the Customer to explain or remedy the violation within a reasonable period, except where immediate action is required to prevent damage or the law provides otherwise.',
        },
        {
          kind: 'p',
          text: 'Termination with respect to the Customer is carried out in accordance with the Service Agreement, the valid agreements of the parties and the provisions of law. A Guest does not become a party to the software contract merely by using the PWA or a QR code.',
        },
        {
          kind: 'p',
          text: 'Suspension or termination does not extinguish the obligations already arising in respect of payment, confidentiality, personal data protection, dispute resolution and other rights/obligations that are of a continuing nature.',
        },
      ],
    },
    {
      id: 'du-lieu-sau-khi-ngung-su-dung',
      number: '14',
      title: 'Data after Use Ceases',
      blocks: [
        {
          kind: 'p',
          text: 'When the Service Agreement terminates, the parties cooperate to determine the scope of data to be handed over, the method of handover and the time limit for implementation in accordance with the DPA, the Service Agreement, legal requirements and the technical capabilities agreed upon. The handover may be carried out by means of a supported data export function or another appropriate method approved by the parties.',
        },
        {
          kind: 'p',
          text: 'The Customer is responsible for ensuring the continued retention of the records falling within the legal obligations of the accommodation establishment, including arranging for the receipt and storage of the necessary data after use of StayFlow ceases. DiiD is not by default entitled to continue storing guest data in order to perform the Customer’s own obligations where there is no longer an appropriate basis.',
        },
        {
          kind: 'p',
          text: 'After the handover has been completed, or where there is a valid basis for deletion, DiiD deletes, destroys or de-identifies the data within its scope of management in accordance with the DPA, the applicable procedures and legal requirements; data on backup copies is managed and removed according to the backup lifecycle, the protection measures and the corresponding lawful exceptions.',
        },
        {
          kind: 'p',
          text: 'Data may continue to be retained only where there remains a legal basis, an obligation to evidence transactions, a need to protect lawful rights or a request of a competent authority; the scope, the duration and the access rights must be appropriately limited. Termination of the Service must not be construed as a basis for deleting records that the law requires the Customer to continue to retain.',
        },
        {
          kind: 'p',
          text: 'DiiD has no obligation to maintain access to StayFlow indefinitely after termination, unless the law or an agreement in effect provides otherwise. This Article does not establish a fixed deletion period independent of the DPA and of legal obligations.',
        },
      ],
    },
    {
      id: 'trach-nhiem-bao-dam-va-gioi-han-trach-nhiem',
      number: '15',
      title: 'Responsibility, Warranties and Limitation of Liability',
      blocks: [
        {
          kind: 'p',
          text: 'Each party is responsible in accordance with its own obligations, acts, fault and scope of control. The Customer is responsible for operating the accommodation establishment, for the business content and for decisions on information and internal users; DiiD is responsible for the parts of the Service and the processing activities that it undertakes to perform.',
        },
        {
          kind: 'p',
          text: 'DiiD applies the necessary and appropriate measures to provide, protect, maintain and support the Service and to remedy incidents falling within DiiD’s responsibility under the agreement and the law. Nothing in these Terms excludes or limits any liability that the law does not permit to be excluded or limited.',
        },
        {
          kind: 'p',
          text: 'To the extent permitted by law and where there is a corresponding causal link, liability for damage arising from incorrect data, operations exceeding the rights granted, compromised devices, the independent changes of a third-party service or force majeure events is determined on the basis of the fault and the actual obligations of each party; this does not automatically release DiiD from liability for fault or obligations attributable to DiiD.',
        },
        {
          kind: 'p',
          text: 'The level of compensation, the conditions for exemption/reduction and the remedial mechanisms, if any, are determined under the Service Agreement and the applicable law. StayFlow is a tool supporting operations; it does not replace the accommodation establishment’s responsibility for verifying guests, managing stays, accounting, taxes or mandatory business decisions.',
        },
      ],
    },
    {
      id: 'sua-doi-thu-tu-uu-tien-hieu-luc-tung-phan-va-chuyen-giao',
      number: '16',
      title: 'Amendments, Order of Precedence, Severability and Transfer',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD may update the Terms to reflect changes in the services, the provision model, security measures or the provisions of law. Each published version must state the version information, the date of update and the date from which it applies; the using person may access the content currently in effect through the official publication channels.',
        },
        {
          kind: 'p',
          text: 'For changes that materially affect the rights or obligations of the Customer or of Users, DiiD gives prior notice by an appropriate means. Amended content does not of itself change a contract already signed contrary to the amendment mechanism of that contract or to the regulations on consumer protection, where applicable. Where new confirmation of acceptance is required, DiiD applies an appropriate mechanism before the change takes effect.',
        },
        {
          kind: 'p',
          text: 'Where there is a difference regarding the same content, the mandatory provisions of law prevail; thereafter, the separate document validly agreed by the parties applies according to its scope of regulation. With respect to the processing of personal data between DiiD and the Customer, the DPA prevails for the content within the scope of the DPA; the Service Agreement prevails with respect to specific commercial conditions; these Terms govern the general principles of use.',
        },
        {
          kind: 'p',
          text: 'If any part of the Terms is determined to be invalid or unenforceable, the remaining parts remain in effect to the extent permitted by law, provided that severing that part does not alter the nature of the principal rights and obligations of the parties.',
        },
        {
          kind: 'p',
          text: 'The Customer may not transfer its right of use or its contractual rights/obligations to an external party contrary to the agreement or to the law. Changes of managers and of internally authorized personnel are carried out according to the Customer’s permission mechanism and valid instructions.',
        },
      ],
    },
    {
      id: 'luat-ap-dung-giai-quyet-tranh-chap-va-lien-he',
      number: '17',
      title: 'Governing Law, Dispute Resolution and Contact',
      blocks: [
        {
          kind: 'p',
          text: 'These Terms and the use of StayFlow are governed by the laws of Vietnam, except where other mandatory provisions apply to a specific subject or transaction.',
        },
        {
          kind: 'p',
          text: 'Where there is a complaint relating to the functions, the account or the software services provided by DiiD, the sender may make contact through the channel in Clause 17.4 and state the content and the information necessary for verification. DiiD receives and responds to the matter or forwards it to the responsible unit in accordance with the applicable procedures; requests relating to accommodation transactions, refunds, goods or services of the hotel are first and foremost the responsibility of the establishment providing them, except to the extent that DiiD undertakes to perform them or the law provides otherwise.',
        },
        {
          kind: 'p',
          text: 'For requests concerning personal data, DiiD cooperates with the Customer to forward or handle them according to the role of each party and the time limits prescribed by the applicable law. Disputes are to be resolved by negotiation in the first instance; if no agreement is reached, the parties are entitled to request a competent authority to resolve the matter in accordance with the law or according to the dispute resolution mechanism validly agreed upon.',
        },
        { kind: 'p', text: 'DiiD’s official contact channel:' },
        {
          kind: 'contact',
          items: [
            { label: 'Name', value: 'Digital Intelligence Development Co., Ltd. (DiiD).' },
            { label: 'Email', value: 'info@diid.vn', href: 'mailto:info@diid.vn' },
            { label: 'Contact address', value: '188 30 Thang 4 Street, Hoa Cuong Ward, Da Nang City' },
          ],
        },
        {
          kind: 'p',
          text: 'The contact information published at the time of use may be updated to reflect lawful changes; DiiD is responsible for ensuring that the using person can access a contact channel that is still valid.',
        },
      ],
    },
  ],
};
