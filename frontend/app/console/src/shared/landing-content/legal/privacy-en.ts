import type { DocumentContent } from '../document';

/* Source: "Chính sách bảo vệ dữ liệu cá nhân.docx".
   English translation aligned with the Vietnamese source text and section structure. */
export const privacyEn: DocumentContent = {
  meta: {
    title: 'Personal Data Protection Policy',
    description: 'Applies to the StayFlow product.',
  },
  contactCard: {
    title: 'Need help with privacy?',
    desc: 'Send us an email for support regarding personal data or the content of this policy.',
    cta: 'Send email',
    email: 'info@diid.vn',
  },
  ui: {
    tocHeading: 'Policy contents',
    tocMobileHeading: 'Policy table of contents',
    tocAria: 'Policy table of contents',
    anchorLabel: 'Link to section',
  },
  sections: [
    {
      id: 'gioi-thieu',
      number: '1',
      title: 'Introduction',
      blocks: [
        {
          kind: 'p',
          text: 'StayFlow is a product provided and operated by Digital Intelligence Development Co., Ltd. (Công ty TNHH Phát triển Trí tuệ số) (hereinafter referred to as “DiiD” or “We”). DiiD respects privacy and is committed to protecting the personal data of customers, users and related individuals in the course of providing and operating StayFlow.',
        },
        {
          kind: 'p',
          text: 'This Personal Data Protection Policy (hereinafter referred to as the “Policy”) is intended to help the relevant parties clearly understand how personal data is received, used, stored, shared and protected in the course of using StayFlow.',
        },
        {
          kind: 'p',
          text: 'In this Policy, “Customer” means an organization, enterprise or accommodation establishment that uses StayFlow; “User” means an individual whom the Customer has granted the right to access and use StayFlow.',
        },
        {
          kind: 'p',
          text: 'StayFlow is a platform supporting the management and operation of accommodation establishments, which may include a PMS developed by DiiD and provided within the corresponding service package. StayFlow also supports connection to a third-party PMS at the Customer’s option and with the Customer’s permission; the exchange of data is limited to the functions actually deployed.',
        },
        {
          kind: 'p',
          text: 'Where a PMS provided by DiiD is used, that PMS falls within the same scope as StayFlow; where a third-party PMS is used, the scope and the roles of the parties depend on the contract, the actual connection and the lawful instructions of the Customer.',
        },
        {
          kind: 'p',
          text: 'Where the law requires the consent of the data subject for a specific processing activity, DiiD or the Customer, depending on its respective role, will provide notice and obtain consent in accordance with applicable regulations. The publication of this Policy does not replace the consent of the data subject in cases where the law so requires.',
        },
      ],
    },
    {
      id: 'du-lieu-xu-ly',
      number: '2',
      title: 'Personal Data Processed',
      blocks: [
        {
          kind: 'p',
          text: 'In the course of providing and using StayFlow, certain personal data may be processed depending on the category of user, the scope of services and the manner in which the Customer uses the system.',
        },
        {
          kind: 'p',
          text: 'With respect to guests, StayFlow mainly processes the data necessary for operational activities during the stay, including information relating to the stay, rooms, requests for the use of services, the receipt and handling of requests, exchanged content and information that guests proactively provide in the course of using the services.',
        },
        {
          kind: 'p',
          text: 'With respect to Users belonging to the Customer, such as establishment owners, managers, receptionists and staff, StayFlow may process the information necessary to authenticate users, manage accounts, assign permissions, carry out work and record the process of using the system.',
        },
        {
          kind: 'p',
          text: 'During operation, StayFlow may also automatically record technical data, activity logs and process data in order to maintain the operation of the system, ensure security, support inspection and incident handling, and serve the analysis and evaluation of operational efficiency.',
        },
        {
          kind: 'p',
          text: 'StayFlow only receives, synchronizes, references or processes data from the PMS to the extent necessary to provide the operational functions that the Customer uses, and does not by default copy all of the data contained in the PMS.',
        },
      ],
    },
    {
      id: 'nguon-du-lieu',
      number: '3',
      title: 'Data Sources',
      blocks: [
        {
          kind: 'p',
          text: 'Data processed through StayFlow may be provided directly by the Customer or by Users authorized by the Customer; generated in the course of a guest’s stay or a User’s use of StayFlow; synchronized, received or exchanged from a PMS or another system that the Customer has permitted to connect; or automatically recorded by the system during operation.',
        },
        {
          kind: 'p',
          text: 'Data may also arise when users submit requests, exchange information, or provide images, videos or other content through the functions supported by StayFlow.',
        },
        {
          kind: 'p',
          text: 'DiiD recommends that the Customer and Users provide only the data necessary for the purpose of using the services and that they not place identity documents, sensitive data or unnecessary information in exchanged content, free-text fields or attachments where there is no need and no appropriate basis for doing so.',
        },
      ],
    },
    {
      id: 'muc-dich',
      number: '4',
      title: 'Purposes of Data Processing',
      blocks: [
        {
          kind: 'p',
          text: 'Personal data is processed for the purposes of providing, operating and maintaining StayFlow; supporting the operational activities of accommodation establishments; managing accounts and access rights; receiving and handling requests arising during the stay; supporting communication, coordination and work management; recording business operation history; analyzing and evaluating operational activities; providing technical support, maintenance and incident handling; ensuring the security of the system; and performing obligations under agreements between the parties and the provisions of law.',
        },
        {
          kind: 'p',
          text: 'Data relating to the operational process may be used to support the Customer in evaluating operational performance, measuring the handling process, identifying areas for improvement and optimizing operational processes.',
        },
      ],
    },
    {
      id: 'nguyen-tac',
      number: '5',
      title: 'Data Processing Principles',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD processes personal data for the proper purposes, to the extent necessary and in a manner consistent with its role in each processing activity.',
        },
        {
          kind: 'p',
          text: 'Data processing is carried out on the basis of the consent of the data subject where required by law, in accordance with the lawful instructions of the Customer within the scope of the services provided by DiiD, or in other cases where the law permits the processing of personal data.',
        },
        {
          kind: 'p',
          text: 'With respect to data for which the Customer determines the collection, the purposes of use and the scope of processing, the Customer is normally the Personal Data Controller and DiiD carries out the processing of data to the extent necessary to provide StayFlow in accordance with its agreement with the Customer.',
        },
        {
          kind: 'p',
          text: 'With respect to activities in which DiiD directly determines the purposes and means of data processing, DiiD performs the corresponding responsibilities in accordance with the provisions of law.',
        },
        {
          kind: 'p',
          text: 'DiiD does not unilaterally expand the scope or purposes of processing of data that DiiD processes on behalf of the Customer, except where there is an appropriate agreement or the law provides otherwise.',
        },
      ],
    },
    {
      id: 'bao-ve-du-lieu',
      number: '6',
      title: 'Protection of Personal Data',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD applies appropriate technical and organizational measures to protect personal data against the risk of unauthorized access, use, alteration, disclosure or processing.',
        },
        {
          kind: 'p',
          text: 'Protection measures are applied in a manner appropriate to the nature of the system, the scope of the data, the rights of users and the level of risk of each processing activity. DiiD manages accounts and access rights, controls the exchange of data between the components of the system, records the activities necessary for inspection and monitoring, and applies appropriate incident prevention and handling measures.',
        },
        {
          kind: 'p',
          text: 'DiiD reviews and adjusts the protection measures in line with changes in the product, technology, level of risk and legal requirements.',
        },
        {
          kind: 'p',
          text: 'The Customer and Users are also responsible for protecting the login credentials, devices and access rights within their scope of management, and for promptly giving notice upon detecting any abnormal signs that may affect data security.',
        },
        {
          kind: 'p',
          text: 'When an incident involving personal data occurs, DiiD will take the necessary measures to verify it, limit its impact and remediate the incident, and will coordinate with the Customer and relevant parties in performing obligations in accordance with the role of each party and the provisions of law.',
        },
      ],
    },
    {
      id: 'chia-se-du-lieu',
      number: '7',
      title: 'Sharing and Transfer of Data',
      blocks: [
        {
          kind: 'p',
          text: 'To the extent necessary to provide StayFlow, data may be shared or exchanged with the Customer and the Users authorized by the Customer; with a PMS or another system that the Customer has permitted to connect; with providers of infrastructure, technology or services supporting the operation of StayFlow; or with competent state authorities where the provision of data is carried out in accordance with the provisions of law.',
        },
        {
          kind: 'p',
          text: 'The sharing or exchange of data is limited to the extent necessary for the corresponding processing purposes and in a manner consistent with the role of each party.',
        },
        {
          kind: 'p',
          text: 'DiiD applies data management and personal data protection measures appropriate to the nature of the data, the processing purposes and the provisions of law. Any change relating to the data storage location or the method of processing personal data is considered, assessed and carried out in accordance with the prevailing provisions of law.',
        },
      ],
    },
    {
      id: 'luu-tru-va-xoa',
      number: '8',
      title: 'Data Retention Period and Deletion',
      blocks: [
        {
          kind: 'p',
          text: 'Personal data is retained for the period necessary to fulfil the processing purposes, provide services to the Customer, maintain the operation of the system, perform obligations under agreements between the parties or meet retention requirements under the provisions of law.',
        },
        {
          kind: 'p',
          text: 'The retention period may vary depending on the type of data, the processing purpose, the scope of services and the agreement between DiiD and the Customer.',
        },
        {
          kind: 'p',
          text: 'When the Customer ceases to use StayFlow, the retrieval, return, retention, deletion or de-identification of data is carried out in accordance with the agreement between DiiD and the Customer, the applicable data management procedures and the relevant provisions of law.',
        },
        {
          kind: 'p',
          text: 'When data is no longer necessary for the processing purposes and is not subject to continued retention, the data will be deleted, de-identified or otherwise handled by appropriate means.',
        },
      ],
    },
    {
      id: 'quyen-chu-the',
      number: '9',
      title: 'Rights of Data Subjects',
      blocks: [
        {
          kind: 'p',
          text: 'Data subjects have rights with respect to their personal data in accordance with the law on personal data protection, including the right to be informed about data processing activities; the right to consent, not to consent or to withdraw consent, where applicable; the right to access and to request correction of data; the right to request the provision or deletion of data; the right to request restriction of or to object to processing; and the rights to lodge complaints, make denunciations, initiate lawsuits or claim compensation where there are grounds under the provisions of law.',
        },
        {
          kind: 'p',
          text: 'The exercise of the rights of data subjects must comply with the conditions, procedures and exceptions prescribed by law.',
        },
        {
          kind: 'p',
          text: 'With respect to data for which the Customer determines the collection and processing, data subjects should send their requests to the Customer or the relevant accommodation establishment. DiiD will coordinate with and provide technical support to the Customer to the extent that DiiD acts in the role of Personal Data Processor.',
        },
        {
          kind: 'p',
          text: 'With respect to data processing activities for which DiiD is directly responsible, data subjects may contact DiiD to exercise their rights. DiiD may request the provision of information necessary to verify identity and the scope of the request in order to protect data against unauthorized access, alteration, provision or deletion.',
        },
      ],
    },
    {
      id: 'trach-nhiem',
      number: '10',
      title: 'Responsibilities of the Customer and DiiD',
      blocks: [
        {
          kind: 'p',
          text: 'The Customer is responsible for ensuring that the collection, provision and use of data through StayFlow are carried out for the proper purposes and in compliance with the provisions of law; for managing the accounts and access rights of Users; for providing notice to or obtaining consent from data subjects where required by law; and for coordinating with DiiD in the course of resolving requests of data subjects or handling incidents.',
        },
        {
          kind: 'p',
          text: 'Where the Customer permits StayFlow to connect to a PMS or another system, the Customer is responsible for ensuring that it has the lawful right to establish the connection, to permit the exchange of data and to provide the access rights necessary for the integration.',
        },
        {
          kind: 'p',
          text: 'DiiD only receives and processes data from a PMS or an integrated system to the extent necessary to provide StayFlow and within the scope of connection permitted by the Customer.',
        },
        {
          kind: 'p',
          text: 'The Customer and Users should not use StayFlow to enter or store data exceeding the extent necessary for the operation of the product. In particular, exchanged content, free-text fields or attachments should not be used to store identity documents or sensitive data where this is not genuinely necessary and there is no appropriate basis for doing so.',
        },
        {
          kind: 'p',
          text: 'Within the scope of its role, DiiD is responsible for processing data for the proper purposes and within the established scope; applying appropriate protection measures; controlling access rights; coordinating with the Customer in the exercise of the rights of data subjects and in incident handling; and performing other obligations in accordance with the provisions of law.',
        },
        {
          kind: 'p',
          text: 'When DiiD is the Personal Data Processor, DiiD does not unilaterally use data controlled by the Customer for an independent purpose unrelated to the provision of StayFlow, except where there is an appropriate basis and agreement or the law provides otherwise.',
        },
      ],
    },
    {
      id: 'lien-he',
      number: '11',
      title: 'Contact',
      blocks: [
        {
          kind: 'p',
          text: 'Any questions relating to this Policy or requests to exercise rights with respect to data processing activities for which DiiD is directly responsible may be sent to Digital Intelligence Development Co., Ltd. (Công ty TNHH Phát triển Trí tuệ số) via:',
        },
        {
          kind: 'contact',
          items: [
            { label: 'Email', value: 'info@diid.vn', href: 'mailto:info@diid.vn' },
            { label: 'Address', value: '188 30 Thang 4 Street, Hoa Cuong Ward, Da Nang City' },
          ],
        },
        {
          kind: 'p',
          text: 'With respect to data processed at the request of a specific accommodation establishment, data subjects should contact the relevant accommodation establishment so that the request can be received and handled by the competent party. DiiD will coordinate with the Customer to the extent necessary.',
        },
      ],
    },
    {
      id: 'thay-doi',
      number: '12',
      title: 'Changes to the Policy',
      blocks: [
        {
          kind: 'p',
          text: 'DiiD may update this Policy to reflect changes in the product, data processing activities, technology or legal requirements.',
        },
        {
          kind: 'p',
          text: 'Updated versions will be published via the website or other appropriate channels and will clearly state the effective date.',
        },
        {
          kind: 'p',
          text: 'Where an update gives rise to a new processing purpose or a processing activity for which the law requires the consent of the data subject, DiiD or the Customer, depending on its respective role, will provide appropriate notice and obtain appropriate consent before carrying out such activity.',
        },
      ],
    },
  ],
};
