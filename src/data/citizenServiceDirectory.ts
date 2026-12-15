export type ServiceDirectoryCategoryId =
  | 'aadhaar'
  | 'banking'
  | 'pan'
  | 'passport'
  | 'voter_id'
  | 'ration_card'
  | 'other';

export type AuthorityScope =
  | 'karnataka_municipal'
  | 'karnataka_state'
  | 'central_government'
  | 'banking_institution';

export interface ServiceDirectoryEntry {
  id: string;
  category: ServiceDirectoryCategoryId;
  serviceNameEn: string;
  serviceNameKn: string;
  scope: AuthorityScope;
  whereToGo: {
    officeCentreName: string;
    departmentOrOrganisation: string;
    centreType: string;
    officeAddressGuidance: string;
    contactInfo: string | null;
    centreLocatorUrl: string;
    centreLocatorLabel: string;
  };
  documents: {
    required: string[];
    optionalAlternative: string[];
    additionalIfApplicable: string[];
    originalsRequired: boolean;
    originalsNote: string;
    photocopiesRequired: boolean;
    photocopiesNote: string;
    officialVerificationStatus: 'verified_official_guideline' | 'varies_by_institution';
    verificationNote?: string;
  };
  applicationInfo: {
    onlineAvailable: 'yes' | 'partial' | 'no';
    onlineSummary: string;
    officialWebsiteUrl: string;
    officialWebsiteLabel: string;
    inPersonVisitRequired: 'yes' | 'optional' | 'no';
    inPersonSummary: string;
    instructions: string[];
  };
  sourceInfo: {
    sourceName: string;
    sourceUrl: string;
    lastVerifiedDate: string;
  };
  /** Optional keywords to link live PostgreSQL Karnataka Municipal services & offices */
  municipalServiceKeywords?: string[];
}

export interface DirectoryCategoryMeta {
  id: ServiceDirectoryCategoryId;
  labelEn: string;
  labelKn: string;
  shortDescEn: string;
}

export const SERVICE_DIRECTORY_CATEGORIES: DirectoryCategoryMeta[] = [
  {
    id: 'aadhaar',
    labelEn: 'Aadhaar Services',
    labelKn: 'ಆಧಾರ್ ಸೇವೆಗಳು',
    shortDescEn: 'UIDAI enrolment, address, name, DOB, mobile, biometric & PVC updates',
  },
  {
    id: 'banking',
    labelEn: 'Banking Services',
    labelKn: 'ಬ್ಯಾಂಕಿಂಗ್ ಸೇವೆಗಳು',
    shortDescEn: 'Accounts, KYC, debit card, passbook, loans & government DBT linking',
  },
  {
    id: 'pan',
    labelEn: 'PAN Card Services',
    labelKn: 'ಪ್ಯಾನ್ ಕಾರ್ಡ್ ಸೇವೆಗಳು',
    shortDescEn: 'New PAN, correction, duplicate reprint & application status',
  },
  {
    id: 'passport',
    labelEn: 'Passport Services',
    labelKn: 'ಪಾಸ್‌ಪೋರ್ಟ್ ಸೇವೆಗಳು',
    shortDescEn: 'New passport, renewal, address change & personal detail corrections',
  },
  {
    id: 'voter_id',
    labelEn: 'Voter ID Services',
    labelKn: 'ಮತದಾರರ ಗುರುತಿನ ಚೀಟಿ',
    shortDescEn: 'New registration, EPIC corrections, address shift & e-EPIC download',
  },
  {
    id: 'ration_card',
    labelEn: 'Ration Card Services',
    labelKn: 'ಪಡಿತರ ಚೀಟಿ ಸೇವೆಗಳು',
    shortDescEn: 'Karnataka Food & Civil Supplies Ahara applications & family updates',
  },
  {
    id: 'other',
    labelEn: 'Other Services',
    labelKn: 'ಇತರೆ ಸೇವೆಗಳು',
    shortDescEn: 'RTO, Municipal, Nadakacheri Revenue, ESCOM, Pension, Labour & Welfare',
  },
];

const LAST_VERIFIED = '2026-12-09';

const UIDAI_CENTRE = {
  officeCentreName:
    'Aadhaar Seva Kendra (ASK) / Authorised Aadhaar Enrolment or Update Centre / Selected Post Offices & Bank Branches providing Aadhaar services',
  departmentOrOrganisation: 'Unique Identification Authority of India (UIDAI)',
  centreType: 'Authorised Aadhaar Enrolment / Update Centre',
  officeAddressGuidance:
    'Locate your nearest verified Aadhaar Seva Kendra, Post Office, or Bank Aadhaar Centre using UIDAI Bhuvan / Appointment Portal before visiting.',
  contactInfo: 'UIDAI Toll-Free Helpline: 1947 · Email: help@uidai.gov.in',
  centreLocatorUrl: 'https://appointments.uidai.gov.in/easearch.aspx',
  centreLocatorLabel: 'UIDAI Official Enrolment Centre Locator',
};

const BANK_CENTRE = {
  officeCentreName:
    'Concerned Bank Branch / Bank Customer Service Centre / Official Bank Online Portal (where available)',
  departmentOrOrganisation: 'Concerned Scheduled Commercial / Public / Private / Regional Rural Bank (under RBI guidelines)',
  centreType: 'Bank Home Branch / Customer Service Point (CSP) / Official Banking Portal',
  officeAddressGuidance:
    'Visit your home branch or nearest authorised branch of your specific bank. Verify branch address and timings on your bank’s official website.',
  contactInfo: 'Check official customer care number on the reverse of your passbook/debit card or your bank’s official website.',
  centreLocatorUrl: 'https://www.rbi.org.in/',
  centreLocatorLabel: 'Reserve Bank of India (RBI) Official Portal',
};

const PAN_CENTRE = {
  officeCentreName: 'Authorised PAN Service Centre (Protean / UTIITSL) / Official PAN Application Portal',
  departmentOrOrganisation: 'Income Tax Department, Government of India (via Protean eGov & UTIITSL)',
  centreType: 'Authorised PAN Facilitation Centre / Online Portal',
  officeAddressGuidance:
    'Apply online or locate an authorised Protean (formerly NSDL) or UTIITSL PAN Facilitation Centre in your district through their official websites.',
  contactInfo: 'Income Tax / TIN Call Centre (Check official Protean or UTIITSL portal for active helpline)',
  centreLocatorUrl: 'https://www.onlineservices.nsdl.com/paam/endUserRegisterContact.html',
  centreLocatorLabel: 'Protean (NSDL) Official PAN Portal',
};

const PASSPORT_CENTRE = {
  officeCentreName: 'Passport Seva Kendra (PSK) / Post Office Passport Seva Kendra (POPSK), where available',
  departmentOrOrganisation: 'Ministry of External Affairs (MEA), Government of India – Passport Seva',
  centreType: 'Passport Seva Kendra (PSK) / POPSK',
  officeAddressGuidance:
    'Book an online appointment first and check your assigned Regional Passport Office (RPO Bengaluru for Karnataka) PSK or nearest POPSK address on the appointment receipt.',
  contactInfo: 'National Passport Seva Call Centre: 1800-258-1800',
  centreLocatorUrl: 'https://www.passportindia.gov.in/AppOnlineProject/locatePSK/locatePSK',
  centreLocatorLabel: 'Official Passport Seva Kendra Locator',
};

const VOTER_CENTRE = {
  officeCentreName:
    "Electoral Registration Officer (ERO) / Designated Voter Registration Centre (BLO) / Official Voters' Service Portal",
  departmentOrOrganisation: 'Election Commission of India (ECI) & Chief Electoral Officer (CEO), Karnataka',
  centreType: 'Electoral Registration Office / Booth Level Officer (BLO) / Online Portal',
  officeAddressGuidance:
    'Submit online via Voters’ Service Portal or contact the Electoral Registration Officer (ERO) / Assistant ERO for your Assembly Constituency in Karnataka.',
  contactInfo: 'National Voter Helpline: 1950',
  centreLocatorUrl: 'https://voters.eci.gov.in/',
  centreLocatorLabel: "ECI Official Voters' Service Portal",
};

const RATION_CENTRE = {
  officeCentreName:
    'Food and Civil Supplies Department / Designated Ration Card Service Centre (KarnatakaOne / GramaOne / BangaloreOne) / Ahara Portal',
  departmentOrOrganisation: 'Department of Food, Civil Supplies & Consumer Affairs, Government of Karnataka',
  centreType: 'Taluk Food Office / Authorised KarnatakaOne or GramaOne Centre / Ahara Portal',
  officeAddressGuidance:
    'Check active service window on Karnataka Ahara portal or visit your Taluk Food & Civil Supplies Office / authorised GramaOne or KarnatakaOne centre.',
  contactInfo: 'Karnataka Food & Civil Supplies Helpline: 1967 / 1800-425-9339',
  centreLocatorUrl: 'https://ahara.kar.nic.in/',
  centreLocatorLabel: 'Karnataka Ahara Official Portal',
};

const MUNICIPAL_CENTRE = {
  officeCentreName: 'Concerned Karnataka Municipal Corporation / City Municipal Council / Town Municipal Council Office',
  departmentOrOrganisation: 'Directorate of Municipal Administration (DMA), Government of Karnataka',
  centreType: 'Karnataka Municipal Office (Integrated with KA Municipal Queue)',
  officeAddressGuidance:
    'Select your District and Taluk above to view verified Karnataka Municipal Offices registered in this portal, or book a token directly under Book Service Token.',
  contactInfo: 'Karnataka Municipal Citizen Helpline: 1800-425-0000 (Mon–Sat, 10:00 AM – 5:30 PM IST)',
  centreLocatorUrl: 'https://www.municipaladmn.gov.in/',
  centreLocatorLabel: 'Directorate of Municipal Administration, Karnataka',
};

const NADAKACHERI_CENTRE = {
  officeCentreName: 'Nadakacheri (Atalji Janasnehi Kendra) / Tahsildar / Revenue Department Office',
  departmentOrOrganisation: 'Department of Revenue, Government of Karnataka (Atalji Janasnehi Directorate)',
  centreType: 'Nadakacheri / Hobli Revenue Office / Seva Sindhu Portal',
  officeAddressGuidance:
    'Apply online via Nadakacheri / Seva Sindhu or visit your Hobli-level Nadakacheri or Taluk Tahsildar Office in your District and Taluk.',
  contactInfo: 'Atalji Janasnehi / Nadakacheri Portal Helpdesk (Refer official portal for Hobli contacts)',
  centreLocatorUrl: 'https://nadakacheri.karnataka.gov.in/',
  centreLocatorLabel: 'Official Nadakacheri Portal, Karnataka',
};

const RTO_CENTRE = {
  officeCentreName: 'Regional Transport Office (RTO) / Assistant Regional Transport Office (ARTO) & Parivahan Portal',
  departmentOrOrganisation: 'Transport Department, Government of Karnataka & MoRTH (Parivahan Sewa)',
  centreType: 'Regional Transport Office (RTO / ARTO)',
  officeAddressGuidance:
    'Start your application on Parivahan Sewa and select the Karnataka RTO/ARTO having jurisdiction over your residential address.',
  contactInfo: 'Refer to Karnataka Transport Department / Parivahan Helpdesk on official portal',
  centreLocatorUrl: 'https://parivahan.gov.in/parivahan/',
  centreLocatorLabel: 'Official Parivahan Sewa Portal',
};

export const CITIZEN_SERVICE_DIRECTORY: ServiceDirectoryEntry[] = [
  // =========================================================================
  // A. AADHAAR SERVICES (8)
  // =========================================================================
  {
    id: 'aadhaar-new-enrolment',
    category: 'aadhaar',
    serviceNameEn: 'New Aadhaar Enrolment',
    serviceNameKn: 'ಹೊಸ ಆಧಾರ್ ನೋಂದಣಿ',
    scope: 'central_government',
    whereToGo: UIDAI_CENTRE,
    documents: {
      required: [
        'Valid Proof of Identity (PoI) as per UIDAI supporting document list (e.g., Passport, PAN Card, Voter ID, Driving Licence)',
        'Valid Proof of Address (PoA) as per UIDAI list (e.g., Passport, Ration Card, Voter ID, recent Electricity/Water/Gas bill within 3 months)',
        'Valid Proof of Date of Birth (PoB) (e.g., Birth Certificate, SSLC/10th Marks Card, Passport)',
      ],
      optionalAlternative: [
        'Head of Family (HoF) based enrolment using Proof of Relationship (PoR) when individual PoI/PoA is unavailable',
        'Gazetted Officer / Tahsildar / MLA / MP standard UIDAI certificate (only in currently permitted categories per UIDAI list)',
      ],
      additionalIfApplicable: [
        'For children below 5 years (Baal Aadhaar): Child Birth Certificate and parent/guardian Aadhaar card',
        'Filled UIDAI Aadhaar Enrolment Form (provided at the centre or downloadable from uidai.gov.in)',
      ],
      originalsRequired: true,
      originalsNote: 'Original supporting documents are mandatory for scanning and immediate return at the centre.',
      photocopiesRequired: false,
      photocopiesNote: 'UIDAI centres scan originals directly; keep one self-attested copy only if requested for form reference.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Appointment booking is available online; enrolment & biometrics must be completed in person.',
      officialWebsiteUrl: 'https://appointments.uidai.gov.in/',
      officialWebsiteLabel: 'UIDAI Book an Appointment Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory in-person visit for photograph, fingerprint, and iris biometric capture.',
      instructions: [
        'New Aadhaar enrolment is free of cost at authorised centres.',
        'Collect the 28-digit Enrolment ID (EID) acknowledgement slip and verify spelling on screen before confirming.',
        'Do not share OTPs or pay unauthorised middlemen.',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI Official List of Supporting Documents',
      sourceUrl: 'https://uidai.gov.in/images/commdoc/List_of_Supporting_Document_for_Aadhaar_Enrolment_and_Update.pdf',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'aadhaar-address-update',
    category: 'aadhaar',
    serviceNameEn: 'Aadhaar Address Update',
    serviceNameKn: 'ಆಧಾರ್ ವಿಳಾಸ ನವೀಕರಣ',
    scope: 'central_government',
    whereToGo: UIDAI_CENTRE,
    documents: {
      required: [
        'Valid Proof of Address (PoA) bearing your name and updated address from the latest UIDAI accepted list',
        'Active Aadhaar-linked mobile number (required if updating online on myAadhaar)',
      ],
      optionalAlternative: [
        'Passport, Voter ID, Ration Card, Bank/Post Office Passbook or Statement (with photo/stamp), Electricity/Water/Gas/Landline bill (not older than 3 months)',
        'Registered Rent / Lease / Leave & Licence Agreement or Property Tax Receipt (within 1 year)',
        'Head of Family (HoF) online address update with Proof of Relationship (PoR) and HoF consent',
      ],
      additionalIfApplicable: [
        'UIDAI Aadhaar Update Form if visiting an Aadhaar Seva Kendra in person',
        'Marriage Certificate or Relationship Proof if updating address through spouse/parent (HoF)',
      ],
      originalsRequired: true,
      originalsNote: 'Carry original Proof of Address for scanning at the centre, or scan original colour copy for myAadhaar upload.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required for online update; originals are scanned and returned at Aadhaar Seva Kendra.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Available online on myAadhaar portal if your mobile number is already linked to Aadhaar.',
      officialWebsiteUrl: 'https://myaadhaar.uidai.gov.in/',
      officialWebsiteLabel: 'myAadhaar Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Online possible with linked mobile; visit Aadhaar Seva Kendra if mobile is not linked or for assisted submission.',
      instructions: [
        'Ensure the Proof of Address document is clear, legible, and matches your exact name on Aadhaar.',
        'Track your update status using the Service Request Number (SRN) on myAadhaar.',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI myAadhaar & Supporting Documents List',
      sourceUrl: 'https://myaadhaar.uidai.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'aadhaar-name-correction',
    category: 'aadhaar',
    serviceNameEn: 'Aadhaar Name Correction',
    serviceNameKn: 'ಆಧಾರ್ ಹೆಸರು ತಿದ್ದುಪಡಿ',
    scope: 'central_government',
    whereToGo: UIDAI_CENTRE,
    documents: {
      required: [
        'Valid Proof of Identity (PoI) containing your photograph and exact corrected name (per UIDAI list)',
      ],
      optionalAlternative: [
        'Passport, PAN Card, Voter ID, Driving Licence, Government Photo ID Card, or recognised Marksheet/Certificate with photo',
      ],
      additionalIfApplicable: [
        'Official Gazette Notification for complete name change',
        'Marriage Certificate (with photograph) if updating surname after marriage',
      ],
      originalsRequired: true,
      originalsNote: 'Original PoI must be presented at the Aadhaar Seva Kendra for scanning and return.',
      photocopiesRequired: false,
      photocopiesNote: 'Centres scan original documents directly.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Appointment booking is online; name updates are currently processed at authorised Aadhaar centres per UIDAI rules.',
      officialWebsiteUrl: 'https://appointments.uidai.gov.in/',
      officialWebsiteLabel: 'UIDAI Book an Appointment Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Visit an Aadhaar Seva Kendra / Authorised Update Centre with original PoI.',
      instructions: [
        'UIDAI restricts the number of lifetime name updates (typically 2 times); check spelling carefully before submission.',
        'Review the acknowledgement receipt carefully for spelling in both English and Kannada transliteration.',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI Update Guidelines',
      sourceUrl: 'https://uidai.gov.in/en/my-aadhaar/update-your-aadhaar.html',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'aadhaar-dob-correction',
    category: 'aadhaar',
    serviceNameEn: 'Aadhaar Date of Birth Correction',
    serviceNameKn: 'ಆಧಾರ್ ಜನ್ಮ ದಿನಾಂಕ ತಿದ್ದುಪಡಿ',
    scope: 'central_government',
    whereToGo: UIDAI_CENTRE,
    documents: {
      required: [
        'Valid Proof of Date of Birth (PoB) as per current UIDAI list (e.g., Birth Certificate, Passport, SSLC/10th Marks Card, Service Photo ID with DOB)',
      ],
      optionalAlternative: [
        'Marksheet issued by a recognised Government Board/University containing name and DOB',
        'Central/State Government Pension Payment Order or PSU/Government Photo ID with DOB',
      ],
      additionalIfApplicable: [
        'UIDAI DOB Exception Handling declaration & Birth Certificate if requesting beyond the standard one-time update limit',
      ],
      originalsRequired: true,
      originalsNote: 'Original Proof of Date of Birth is mandatory for scanning at the centre.',
      photocopiesRequired: false,
      photocopiesNote: 'Originals are scanned and returned immediately.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Book an appointment online; DOB correction requires in-person verification at an authorised Aadhaar centre.',
      officialWebsiteUrl: 'https://appointments.uidai.gov.in/',
      officialWebsiteLabel: 'UIDAI Appointment Booking',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory visit to an Aadhaar Seva Kendra / Authorised Update Centre.',
      instructions: [
        'UIDAI permits Date of Birth correction only once (subject to UIDAI exception process with Birth Certificate).',
        'Verify that your name on the DOB proof matches your Aadhaar name.',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI Demographic Update Policy',
      sourceUrl: 'https://uidai.gov.in/en/my-aadhaar/update-your-aadhaar.html',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'aadhaar-mobile-update',
    category: 'aadhaar',
    serviceNameEn: 'Aadhaar Mobile Number Update',
    serviceNameKn: 'ಆಧಾರ್ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನವೀಕರಣ',
    scope: 'central_government',
    whereToGo: UIDAI_CENTRE,
    documents: {
      required: [
        'No supporting PoI/PoA document is required for mobile number update alone',
        'Your existing Aadhaar details and the active mobile handset (for live verification if prompted)',
      ],
      optionalAlternative: [
        'India Post Payments Bank (IPPB) doorstep mobile-update request (where available in your pin code)',
      ],
      additionalIfApplicable: [
        'Carry your Aadhaar letter/e-Aadhaar printout for quick reference of Aadhaar/enrolment details at the counter',
      ],
      originalsRequired: false,
      originalsNote: 'Biometric authentication (fingerprint/iris) at the centre verifies your identity.',
      photocopiesRequired: false,
      photocopiesNote: 'No photocopies required for standalone mobile number update.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'You can book an appointment online; biometric authentication is mandatory so mobile update cannot be completed purely online.',
      officialWebsiteUrl: 'https://appointments.uidai.gov.in/',
      officialWebsiteLabel: 'UIDAI Book an Appointment Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory in-person biometric verification at an Aadhaar Seva Kendra, Post Office, or Bank Aadhaar Centre.',
      instructions: [
        'Pay only the official UIDAI demographic update fee and collect the printed URN receipt.',
        'Mobile number linkage typically reflects within a few days (up to 30 days).',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI Official FAQ – Mobile Update',
      sourceUrl: 'https://uidai.gov.in/en/contact-support/have-any-question/286-english-uk/faqs/aadhaar-online-services.html',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'aadhaar-biometric-update',
    category: 'aadhaar',
    serviceNameEn: 'Aadhaar Biometric Update',
    serviceNameKn: 'ಆಧಾರ್ ಬಯೋಮೆಟ್ರಿಕ್ ನವೀಕರಣ',
    scope: 'central_government',
    whereToGo: UIDAI_CENTRE,
    documents: {
      required: [
        'No separate PoI/PoA document is needed for standalone biometric (photo, fingerprint, iris) update',
        'Existing Aadhaar card / e-Aadhaar reference',
      ],
      optionalAlternative: [
        'Mandatory Biometric Update (MBU) for children at ages 5 and 15 is free of cost at Aadhaar Seva Kendras',
      ],
      additionalIfApplicable: [
        'Supporting PoI/PoA documents only if you are also updating demographic details in the same visit',
      ],
      originalsRequired: false,
      originalsNote: 'Physical presence of the Aadhaar holder is mandatory for live photograph, fingerprint, and iris capture.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required for standalone biometric update.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Book an appointment slot online via UIDAI; biometric capture must be performed in person.',
      officialWebsiteUrl: 'https://appointments.uidai.gov.in/',
      officialWebsiteLabel: 'UIDAI Appointment Booking',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory in-person visit for live photo, fingerprint, and iris scan.',
      instructions: [
        'Children turning 5 and 15 years should complete Mandatory Biometric Update (free of charge).',
        'Keep the Update Request Number (URN) slip until the update is confirmed.',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI Biometric Update Services',
      sourceUrl: 'https://uidai.gov.in/en/my-aadhaar/update-your-aadhaar.html',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'aadhaar-pvc-card',
    category: 'aadhaar',
    serviceNameEn: 'Aadhaar PVC Card',
    serviceNameKn: 'ಆಧಾರ್ ಪಿವಿಸಿ ಕಾರ್ಡ್',
    scope: 'central_government',
    whereToGo: {
      ...UIDAI_CENTRE,
      officeCentreName: 'myAadhaar Official Online Portal (Delivered by India Post Speed Post)',
      centreType: 'Online Self-Service Portal (No Centre Visit Needed)',
    },
    documents: {
      required: [
        'No physical documents required to order an Aadhaar PVC card',
        'Aadhaar number / Virtual ID (VID) and any active mobile number to receive order OTP',
      ],
      optionalAlternative: [
        'Even if your mobile number is not registered with Aadhaar, you can order a PVC card using an alternate mobile number for OTP verification on myAadhaar',
      ],
      additionalIfApplicable: [
        'Digital payment method (UPI / Net Banking / Debit or Credit Card) for the official UIDAI nominal fee',
      ],
      originalsRequired: false,
      originalsNote: 'No document verification or physical originals required.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Fully online via myAadhaar portal; official secure PVC card is dispatched by Speed Post.',
      officialWebsiteUrl: 'https://myaadhaar.uidai.gov.in/genricPVC',
      officialWebsiteLabel: 'Order Official Aadhaar PVC Card (myAadhaar)',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No centre visit needed; card is delivered to the address registered in Aadhaar.',
      instructions: [
        'Order only from myaadhaar.uidai.gov.in — local plastic printouts are not official UIDAI PVC cards.',
        'Ensure your address in Aadhaar is current before ordering because the card is posted to your registered address.',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI Order Aadhaar PVC Card',
      sourceUrl: 'https://myaadhaar.uidai.gov.in/genricPVC',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'aadhaar-document-update',
    category: 'aadhaar',
    serviceNameEn: 'Aadhaar Document Update (10-Year PoI & PoA Re-validation)',
    serviceNameKn: 'ಆಧಾರ್ ದಾಖಲೆ ನವೀಕರಣ',
    scope: 'central_government',
    whereToGo: UIDAI_CENTRE,
    documents: {
      required: [
        'Valid Proof of Identity (PoI) matching existing Aadhaar name & gender',
        'Valid Proof of Address (PoA) matching existing Aadhaar address',
      ],
      optionalAlternative: [
        'Passport, Voter ID, Driving Licence, Ration Card, or recent Utility Bill / Bank Passbook accepted under UIDAI Document Update list',
      ],
      additionalIfApplicable: [
        'If your current name or address differs from your documents, submit a demographic update instead of Document Update',
      ],
      originalsRequired: true,
      originalsNote: 'Scan original documents for myAadhaar upload or carry originals to Aadhaar Seva Kendra.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required for online upload; originals scanned at centre.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Available online on myAadhaar portal for Aadhaar holders with a linked mobile number.',
      officialWebsiteUrl: 'https://myaadhaar.uidai.gov.in/',
      officialWebsiteLabel: 'myAadhaar Document Update Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Online possible if mobile is linked; otherwise visit any Aadhaar Seva Kendra.',
      instructions: [
        'Recommended by UIDAI if your Aadhaar was issued over 10 years ago and demographic documents were not recently updated.',
        'Verify your demographic details match your PoI and PoA exactly before uploading.',
      ],
    },
    sourceInfo: {
      sourceName: 'UIDAI Document Update Portal',
      sourceUrl: 'https://myaadhaar.uidai.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },

  // =========================================================================
  // B. BANKING SERVICES (12)
  // =========================================================================
  {
    id: 'bank-open-savings',
    category: 'banking',
    serviceNameEn: 'Open Savings Account',
    serviceNameKn: 'ಉಳಿತಾಯ ಖಾತೆ ತೆರೆಯುವುದು',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Officially Valid Document (OVD) for Identity & Address Proof under RBI KYC norms (e.g., Passport, Driving Licence, Voter ID, or Aadhaar with consent)',
        'PAN Card or Form 60 (as required under Income Tax rules)',
        'Recent passport-size colour photographs (usually 2 copies for branch opening)',
      ],
      optionalAlternative: [
        'NREGA Job Card signed by State Government officer or National Population Register (NPR) letter containing name and address',
        'Video KYC (V-CIP) using Aadhaar e-KYC and original PAN on your bank’s official digital onboarding portal',
      ],
      additionalIfApplicable: [
        'Current address proof (e.g., recent utility bill within 2 months) if present address differs from OVD address',
        'Guardian KYC documents and Birth Certificate for Minor Savings Accounts',
      ],
      originalsRequired: true,
      originalsNote: 'Original KYC documents and PAN must be shown for in-person branch or live Video KYC verification.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested photocopies are typically required for branch-opened accounts.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Minimum balance rules, initial deposit, and account-opening forms vary by bank. Confirm on your chosen bank’s official website.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Most Indian banks offer online account opening with Video KYC (V-CIP), alongside branch onboarding.',
      officialWebsiteUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      officialWebsiteLabel: 'RBI Official KYC & Banking FAQs',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Optional if your bank supports online Video KYC; otherwise visit your chosen bank branch.',
      instructions: [
        'Never enter your bank account number, PIN, OTP, or password on third-party websites.',
        'Ask about Basic Savings Bank Deposit Account (BSBDA) if you require a zero-balance account.',
      ],
    },
    sourceInfo: {
      sourceName: 'Reserve Bank of India – Master Direction on KYC',
      sourceUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-open-current',
    category: 'banking',
    serviceNameEn: 'Open Current Account',
    serviceNameKn: 'ಚಾಲ್ತಿ ಖಾತೆ ತೆರೆಯುವುದು',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Personal KYC (OVD identity & address proof) and PAN of Proprietor / Partners / Directors / Authorised Signatories',
        'Business / Entity Registration Proof (e.g., GST Registration Certificate, Municipal Trade Licence, Shop & Establishment Certificate, or Udyam Registration)',
        'PAN of the Business Entity (for Partnership / LLP / Company)',
      ],
      optionalAlternative: [
        'Two acceptable business activity proofs from RBI’s sole proprietorship KYC list (where applicable)',
      ],
      additionalIfApplicable: [
        'Partnership Deed (for Partnership firms) or Certificate of Incorporation, MoA, AoA & Board Resolution (for Companies/LLPs)',
        'Business premises address proof (utility bill / lease deed) and rubber stamp of the firm',
      ],
      originalsRequired: true,
      originalsNote: 'Original entity certificates and signatory KYC documents are required for bank verification.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested / firm-stamped photocopies are required by the branch.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Exact entity documentation and minimum average balance vary by bank and constitution type (Proprietorship, Partnership, LLP, Pvt Ltd).',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Initial application can often be initiated online; branch/field verification is generally required.',
      officialWebsiteUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      officialWebsiteLabel: 'RBI Official KYC Guidelines',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Branch visit or authorised bank representative verification of signatories and business premises is usually required.',
      instructions: [
        'Confirm entity-specific checklist with your chosen bank branch before visiting.',
        'Obtain a Karnataka Municipal Trade Licence first if opening a commercial establishment account.',
      ],
    },
    sourceInfo: {
      sourceName: 'Reserve Bank of India – KYC Guidelines for Legal Entities & Proprietorships',
      sourceUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-update-kyc',
    category: 'banking',
    serviceNameEn: 'Update Bank KYC (Re-KYC)',
    serviceNameKn: 'ಬ್ಯಾಂಕ್ KYC ನವೀಕರಣ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Duly filled Bank KYC / Re-KYC Updation Form',
        'Valid Officially Valid Document (OVD) for Identity & Address (Passport, Voter ID, Driving Licence, or Aadhaar with consent)',
        'PAN Card or Form 60',
      ],
      optionalAlternative: [
        'Self-declaration through registered email/mobile banking/ATM/branch if there is no change in KYC information (permitted under RBI Re-KYC rules)',
      ],
      additionalIfApplicable: [
        'Recent passport-size photograph (if requested by the branch)',
        'Updated address proof if your residential address has changed',
      ],
      originalsRequired: true,
      originalsNote: 'Originals are needed at the branch when submitting updated OVD documents.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested photocopies of OVD and PAN for branch submission.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Online Re-KYC channels (Internet Banking, Mobile App, Video KYC) differ by bank.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Many banks support Re-KYC via official net banking, mobile app, registered email, or Video KYC.',
      officialWebsiteUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      officialWebsiteLabel: 'RBI Periodic KYC Update FAQs',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Optional if your bank provides digital Re-KYC; otherwise visit any authorised branch of your bank.',
      instructions: [
        'Never click unknown SMS links claiming your bank KYC is blocked — always use your bank’s official app or branch.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Master Direction – Periodic Updation of KYC',
      sourceUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-update-address',
    category: 'banking',
    serviceNameEn: 'Update Bank Address',
    serviceNameKn: 'ಬ್ಯಾಂಕ್ ವಿಳಾಸ ನವೀಕರಣ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Signed Bank Customer Request / KYC Address Change Form',
        'Valid Proof of New Address (OVD such as Passport, Voter ID, Driving Licence, Aadhaar with consent, or utility bill not older than 2 months)',
      ],
      optionalAlternative: [
        'Online address update via Aadhaar e-KYC / DigiLocker in your bank’s official Internet or Mobile Banking portal (where supported)',
      ],
      additionalIfApplicable: [
        'Bank Passbook / Cheque Book reference (do not share PIN/OTP)',
        'Registered Rent Agreement or Employer Certificate (subject to individual bank policy)',
      ],
      originalsRequired: true,
      originalsNote: 'Carry original new address proof for branch verification.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested photocopy of the new address proof for branch records.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Accepted address proofs for correspondence vs permanent address vary by bank.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Supported online by most major banks through Internet/Mobile Banking or Aadhaar e-KYC.',
      officialWebsiteUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      officialWebsiteLabel: 'RBI Official KYC Reference',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Visit your home branch if online update is unavailable or if updating permanent address offline.',
      instructions: [
        'Update your address before requesting a new debit card or cheque book so postal delivery reaches the right address.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Customer KYC Address Update Norms',
      sourceUrl: 'https://www.rbi.org.in/commonperson/English/Scripts/FAQs.aspx?Id=1167',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-update-mobile',
    category: 'banking',
    serviceNameEn: 'Update Bank Mobile Number',
    serviceNameKn: 'ಬ್ಯಾಂಕ್ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನವೀಕರಣ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Signed Mobile Number Change Request Form at your bank branch',
        'Valid Photo Identity Proof (OVD) matching bank records',
        'Passbook or basic account identification (never share PINs/passwords)',
      ],
      optionalAlternative: [
        'Own-bank ATM or Internet Banking mobile update (where offered by your bank using existing registered credentials/debit card)',
      ],
      additionalIfApplicable: [
        'Both old and new mobile handsets (if your bank performs dual-OTP confirmation)',
      ],
      originalsRequired: true,
      originalsNote: 'Original Photo ID must be presented at the branch to prevent unauthorised takeover.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copy of Photo ID may be retained with the request form.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Security procedures (ATM verification, OTP, or home-branch mandatory visit) differ by bank.',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Some banks allow updates via Internet Banking/ATM; most require a branch visit if the old number is inaccessible.',
      officialWebsiteUrl: 'https://www.rbi.org.in/',
      officialWebsiteLabel: 'RBI Official Consumer Information',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Home branch visit is generally required when the old mobile number is lost or inactive.',
      instructions: [
        'Never share OTPs or debit card CVV/PIN with anyone claiming to update your bank mobile number over phone.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Banking Security & Customer Service Standards',
      sourceUrl: 'https://www.rbi.org.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-debit-card',
    category: 'banking',
    serviceNameEn: 'Apply for Debit Card',
    serviceNameKn: 'ಡೆಬಿಟ್ ಕಾರ್ಡ್ ಅರ್ಜಿ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Bank Debit / ATM Card Application Form (if applying at branch)',
        'Valid Photo ID Proof and Passbook for account holder verification at branch',
      ],
      optionalAlternative: [
        'Instant online request via your bank’s official Mobile Banking or Internet Banking portal (no paper documents needed)',
      ],
      additionalIfApplicable: [
        'KYC update documents if your account KYC is currently overdue or frozen',
      ],
      originalsRequired: true,
      originalsNote: 'Original ID proof required only for in-branch requests.',
      photocopiesRequired: false,
      photocopiesNote: 'Usually not required if KYC is already active and verified.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Card variants (RuPay/Visa/Mastercard), annual fees, and dispatch timelines vary by bank.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Available online through official Internet Banking and Mobile Banking apps of most banks.',
      officialWebsiteUrl: 'https://www.rbi.org.in/',
      officialWebsiteLabel: 'RBI Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Optional; visit your branch if you do not use mobile/net banking or need an instant kit.',
      instructions: [
        'Ensure your registered postal address and mobile number are accurate before requesting a debit card.',
        'Generate your ATM PIN only via your bank’s official ATM, mobile app, or official IVR.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Debit Card Issuance Guidelines',
      sourceUrl: 'https://www.rbi.org.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-cheque-book',
    category: 'banking',
    serviceNameEn: 'Apply for Cheque Book',
    serviceNameKn: 'ಚೆಕ್ ಪುಸ್ತಕ ಅರ್ಜಿ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Signed Cheque Book Requisition Slip (from existing cheque book or branch request form)',
        'Passbook / Photo ID for branch counter verification',
      ],
      optionalAlternative: [
        'Online request via your bank’s official Mobile Banking, Net Banking, ATM, or SMS banking channel',
      ],
      additionalIfApplicable: [
        'Updated address proof if your delivery address has changed',
      ],
      originalsRequired: false,
      originalsNote: 'Carry original ID only when requesting at the branch without a requisition slip.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required for KYC-compliant accounts.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Free cheque leaf quota per financial year and dispatch charges vary by bank and account type.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Easily requested online via official Mobile Banking, Net Banking, or ATM.',
      officialWebsiteUrl: 'https://www.rbi.org.in/',
      officialWebsiteLabel: 'RBI Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Not required if using net/mobile banking; cheque book is delivered to registered address.',
      instructions: [
        'Verify your communication address with the bank before placing a cheque book request.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Customer Service & Payment Instrument Guidelines',
      sourceUrl: 'https://www.rbi.org.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-passbook-update',
    category: 'banking',
    serviceNameEn: 'Passbook Update',
    serviceNameKn: 'ಪಾಸ್‌ಬುಕ್ ನವೀಕರಣ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Original Physical Bank Passbook (with barcode sticker if using automated passbook printing kiosk)',
      ],
      optionalAlternative: [
        'Official Bank m-Passbook / Digital Passbook mobile application',
      ],
      additionalIfApplicable: [
        'Photo ID Proof and written request only if requesting a duplicate passbook for a lost/full passbook',
      ],
      originalsRequired: true,
      originalsNote: 'Original passbook is required for physical printing at branch or passbook kiosk.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Self-service passbook printing kiosk availability and duplicate passbook fees vary by bank.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Digital m-Passbook is available online; physical passbook printing is done at branch or kiosk.',
      officialWebsiteUrl: 'https://www.rbi.org.in/',
      officialWebsiteLabel: 'RBI Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Required for physical passbook printing; optional if using your bank’s official m-Passbook app.',
      instructions: [
        'Use the bank’s automated passbook kiosk (if available) to avoid counter queues.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Customer Service – Passbook & Statement Facility',
      sourceUrl: 'https://www.rbi.org.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-account-statement',
    category: 'banking',
    serviceNameEn: 'Bank Account Statement',
    serviceNameKn: 'ಬ್ಯಾಂಕ್ ಖಾತೆ ವಿವರ ಪಟ್ಟಿ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Branch written request form + Valid Photo ID Proof (if requesting a stamped physical statement at the branch)',
      ],
      optionalAlternative: [
        'Instant PDF download via your bank’s official Internet Banking, Mobile App, or registered email e-Statement',
      ],
      additionalIfApplicable: [
        'Bank seal & authorised signature at branch if required for visa, loan, or court submission',
      ],
      originalsRequired: false,
      originalsNote: 'Carry original Photo ID only when requesting printed/stamped statements at the branch.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Charges for historical/duplicate printed statements vary by bank.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Downloadable free online via official Internet/Mobile Banking or periodic email statements.',
      officialWebsiteUrl: 'https://www.rbi.org.in/',
      officialWebsiteLabel: 'RBI Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Visit branch only if you need a physically stamped statement or lack online banking access.',
      instructions: [
        'Check whether the receiving agency accepts password-protected PDF e-statements before paying for printed copies.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Customer Service Norms',
      sourceUrl: 'https://www.rbi.org.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-account-closure',
    category: 'banking',
    serviceNameEn: 'Bank Account Closure',
    serviceNameKn: 'ಬ್ಯಾಂಕ್ ಖಾತೆ ಮುಚ್ಚುವಿಕೆ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Duly filled and signed Account Closure Form (signed by all account holders for joint accounts)',
        'Valid Photo Identity Proof (OVD)',
        'Unused cheque leaves, passbook, and debit card (for surrender/cancellation at branch)',
      ],
      optionalAlternative: [
        'Destination bank details (IFSC & account reference) to transfer remaining closing balance',
      ],
      additionalIfApplicable: [
        'De-linking standing instructions, EMI auto-debits, SIPs, and government DBT mapping before closure',
      ],
      originalsRequired: true,
      originalsNote: 'Original Photo ID and physical passbook/unused cheques are generally required at the home branch.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copy of ID proof may be collected with the closure form.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Account closure fees (if closed within a specified period of opening) and process vary by bank.',
    },
    applicationInfo: {
      onlineAvailable: 'no',
      onlineSummary: 'Generally requires an in-person request at your home branch (except select digital-only accounts).',
      officialWebsiteUrl: 'https://www.rbi.org.in/',
      officialWebsiteLabel: 'RBI Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Home branch visit by account holder(s) is normally required.',
      instructions: [
        'Clear all pending dues/charges and delink auto-debits or DBT subsidies before closing the account.',
        'Collect a written account closure acknowledgement receipt from the branch.',
      ],
    },
    sourceInfo: {
      sourceName: 'RBI Banking Operations & Customer Protection Guidelines',
      sourceUrl: 'https://www.rbi.org.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-loan-enquiry',
    category: 'banking',
    serviceNameEn: 'Loan Enquiry (Personal, Education, MSME, Home, Agriculture)',
    serviceNameKn: 'ಸಾಲ ವಿಚಾರಣೆ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'KYC Identity & Address Proof (OVD) and PAN Card',
        'Income Proof (recent salary slips / Form 16 / Income Tax Returns / audited financials, as applicable)',
        'Bank Account Statements (typically last 6–12 months)',
      ],
      optionalAlternative: [
        'JanSamarth National Portal for Government Credit-Linked Schemes (Education, Agri, MSME, Livelihood loans)',
      ],
      additionalIfApplicable: [
        'Property title deeds & approved building plan (for Home/Mortgage Loan)',
        'Admission letter & fee structure (for Education Loan) or Project Report & Udyam/GST proof (for Business/MSME Loan)',
        'Land RTC / Pahani & crop details (for Kisan Credit Card / Agricultural Loan)',
      ],
      originalsRequired: true,
      originalsNote: 'Original KYC and collateral/property documents are verified during loan sanction.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies of income, KYC, and scheme-specific documents are needed.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Loan eligibility, interest rates, collateral norms, and exact document checklists vary significantly across banks and loan products.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Initial eligibility check and application are available online on bank portals and JanSamarth (for govt-linked loans).',
      officialWebsiteUrl: 'https://www.jansamarth.in/',
      officialWebsiteLabel: 'JanSamarth National Credit-Linked Schemes Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Branch discussion, document verification, and agreement signing are generally required before disbursement.',
      instructions: [
        'Request the Key Fact Statement (KFS) showing all interest rates, processing fees, and APR as mandated by RBI.',
      ],
    },
    sourceInfo: {
      sourceName: 'JanSamarth Portal (Govt. of India) & RBI Key Fact Statement Norms',
      sourceUrl: 'https://www.jansamarth.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'bank-dbt-linking',
    category: 'banking',
    serviceNameEn: 'Government DBT & Aadhaar-Bank Account Seeding Assistance',
    serviceNameKn: 'ಸರ್ಕಾರಿ DBT ಮತ್ತು ಬ್ಯಾಂಕ್ ಖಾತೆ ಜೋಡಣೆ',
    scope: 'banking_institution',
    whereToGo: BANK_CENTRE,
    documents: {
      required: [
        'Signed Bank Aadhaar Seeding & NPCI DBT Mapping Consent Form (provided at bank branch)',
        'Original Aadhaar Card / e-Aadhaar (with explicit written consent for DBT seeding)',
        'Bank Passbook for verifying the account where DBT is to be received',
      ],
      optionalAlternative: [
        'Online Aadhaar Seeding / DBT status check via your bank’s official Internet Banking or myAadhaar Bank Seeding Status',
      ],
      additionalIfApplicable: [
        'Re-KYC documents if your bank account is dormant or KYC is pending',
      ],
      originalsRequired: true,
      originalsNote: 'Original Aadhaar and passbook are verified at your bank branch.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copy of Aadhaar (with signed DBT consent) is submitted to the bank branch.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'DBT seeding requires NPCI Mapper activation by your bank. Only one bank account can be active on the NPCI DBT mapper at a time.',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'You can check Bank Seeding Status online on myAadhaar; seeding request is submitted at your bank branch or bank portal.',
      officialWebsiteUrl: 'https://myaadhaar.uidai.gov.in/',
      officialWebsiteLabel: 'Check Bank Seeding Status on myAadhaar',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Visit your bank branch to submit the NPCI DBT consent form if your bank does not offer online seeding.',
      instructions: [
        'Verify your account is Active and NPCI-mapped to receive Karnataka & Central DBT benefits (Gruha Lakshmi, scholarships, pensions, PM-KISAN).',
        'Do not store or enter your full Aadhaar or bank account number inside this guidance directory.',
      ],
    },
    sourceInfo: {
      sourceName: 'NPCI Aadhaar Mapper & DBT Bharat Guidelines',
      sourceUrl: 'https://www.npci.org.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },

  // =========================================================================
  // C. PAN CARD SERVICES (4)
  // =========================================================================
  {
    id: 'pan-new-application',
    category: 'pan',
    serviceNameEn: 'New PAN Application',
    serviceNameKn: 'ಹೊಸ ಪ್ಯಾನ್ ಕಾರ್ಡ್ ಅರ್ಜಿ',
    scope: 'central_government',
    whereToGo: PAN_CENTRE,
    documents: {
      required: [
        'Proof of Identity (PoI) (e.g., Aadhaar Card, Passport, Voter ID, Driving Licence)',
        'Proof of Address (PoA) (e.g., Aadhaar Card, Passport, Voter ID, recent Utility Bill / Bank Statement within 3 months)',
        'Proof of Date of Birth (PoB) (e.g., Aadhaar Card, Birth Certificate, Matriculation/10th Certificate, Passport)',
        'Two recent passport-size colour photographs (for physical/scan-based application)',
      ],
      optionalAlternative: [
        'Instant e-PAN via Income Tax e-Filing portal using Aadhaar OTP e-KYC (free of cost, digital PDF; requires Aadhaar linked to mobile with complete DOB)',
      ],
      additionalIfApplicable: [
        'Representative Assessee (Parent/Guardian) KYC documents for Minor PAN applications',
        'Entity registration & partnership/incorporation deed for Non-Individual PAN (Form 49A / 49AA)',
      ],
      originalsRequired: true,
      originalsNote: 'Originals must be shown for verification at an authorised PAN centre; e-KYC online uses Aadhaar OTP.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested photocopies are attached when submitting paper Form 49A at a PAN facilitation centre.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Fully online via Protean (NSDL), UTIITSL, or Income Tax Instant e-PAN portal.',
      officialWebsiteUrl: 'https://www.onlineservices.nsdl.com/paam/endUserRegisterContact.html',
      officialWebsiteLabel: 'Official Protean (NSDL) PAN Portal',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'Not required for online e-KYC / e-Sign applications; optional visit to an authorised PAN centre for assisted filing.',
      instructions: [
        'Use only official portals: Protean (onlineservices.nsdl.com), UTIITSL (pan.utiitsl.com), or Income Tax e-Filing (incometax.gov.in).',
        'Ensure your name and Date of Birth match Aadhaar to avoid future PAN-Aadhaar linking mismatches.',
      ],
    },
    sourceInfo: {
      sourceName: 'Income Tax Department – Protean / UTIITSL PAN Guidelines',
      sourceUrl: 'https://www.incometax.gov.in/iec/foportal/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'pan-correction',
    category: 'pan',
    serviceNameEn: 'PAN Correction / Update',
    serviceNameKn: 'ಪ್ಯಾನ್ ಕಾರ್ಡ್ ತಿದ್ದುಪಡಿ',
    scope: 'central_government',
    whereToGo: PAN_CENTRE,
    documents: {
      required: [
        'Existing PAN details (copy of existing PAN card / PAN allotment letter)',
        'Supporting documentary proof strictly for the specific field being corrected (Name, Father’s Name, Date of Birth, Address, or Photo/Signature)',
      ],
      optionalAlternative: [
        'Aadhaar e-KYC based correction online (where Aadhaar already contains the updated details)',
      ],
      additionalIfApplicable: [
        'Marriage Certificate / Gazette Publication / Passport showing spouse name (for name change after marriage or major name change)',
        'Two passport-size photographs if updating photograph/signature via scan-based submission',
      ],
      originalsRequired: true,
      originalsNote: 'Originals verified at PAN centre; colour scans uploaded for online correction.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies required for physical/centre submission.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Available online via Protean (NSDL) or UTIITSL under "Changes or Correction in existing PAN Data".',
      officialWebsiteUrl: 'https://www.onlineservices.nsdl.com/paam/endUserRegisterContact.html',
      officialWebsiteLabel: 'Protean Official PAN Correction Portal',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'Online submission available; authorised PAN centre visit is optional.',
      instructions: [
        'Save the 15-digit Acknowledgement Number generated after submission to track processing and dispatch.',
      ],
    },
    sourceInfo: {
      sourceName: 'Income Tax Department / Protean PAN Correction Rules',
      sourceUrl: 'https://www.onlineservices.nsdl.com/paam/endUserRegisterContact.html',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'pan-duplicate',
    category: 'pan',
    serviceNameEn: 'Duplicate PAN / Reprint PAN Card',
    serviceNameKn: 'ನಕಲು ಪ್ಯಾನ್ ಕಾರ್ಡ್ / ಮರುಮುದ್ರಣ',
    scope: 'central_government',
    whereToGo: PAN_CENTRE,
    documents: {
      required: [
        'Existing PAN number and Date of Birth (plus Aadhaar details as per portal validation)',
        'No physical supporting documents needed if requesting a Reprint with no data changes',
      ],
      optionalAlternative: [
        'Download digital e-PAN PDF immediately from Protean / UTIITSL / Income Tax portal',
      ],
      additionalIfApplicable: [
        'Address proof via PAN Correction workflow if your communication address has changed since last issuance',
      ],
      originalsRequired: false,
      originalsNote: 'Not required for online PAN reprint without changes.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required for online reprint.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Fully online via Protean (NSDL) or UTIITSL Reprint of PAN Card facility.',
      officialWebsiteUrl: 'https://www.onlineservices.nsdl.com/paam/ReprintEPan.html',
      officialWebsiteLabel: 'Official Protean PAN Reprint Portal',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No office visit required; physical card is dispatched to your registered address.',
      instructions: [
        'Check whether your original PAN was issued via Protean (NSDL) or UTIITSL and use the corresponding official reprint link.',
      ],
    },
    sourceInfo: {
      sourceName: 'Protean / UTIITSL Official Reprint PAN Facility',
      sourceUrl: 'https://www.onlineservices.nsdl.com/paam/ReprintEPan.html',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'pan-status-enquiry',
    category: 'pan',
    serviceNameEn: 'PAN Status Enquiry',
    serviceNameKn: 'ಪ್ಯಾನ್ ಅರ್ಜಿ ಸ್ಥಿತಿ ವಿಚಾರಣೆ',
    scope: 'central_government',
    whereToGo: {
      ...PAN_CENTRE,
      officeCentreName: 'Official Protean (NSDL) / UTIITSL / Income Tax e-Filing Portal',
      centreType: 'Online Tracking Portal',
    },
    documents: {
      required: [
        '15-digit Acknowledgement Number (Protean) or Application Coupon Number (UTIITSL)',
      ],
      optionalAlternative: [
        'Verify active PAN status on Income Tax e-Filing portal ("Verify Your PAN")',
      ],
      additionalIfApplicable: [],
      originalsRequired: false,
      originalsNote: 'No physical documents needed.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Real-time online tracking available 24x7 without visiting any centre.',
      officialWebsiteUrl: 'https://tin.tin.nsdl.com/pantan/StatusTrack.html',
      officialWebsiteLabel: 'Track PAN Application Status (Official)',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No in-person visit required.',
      instructions: [
        'Use the exact portal (Protean, UTIITSL, or Income Tax e-Filing) where you originally submitted the PAN request.',
      ],
    },
    sourceInfo: {
      sourceName: 'TIN-NSDL / Income Tax Department Status Tracking',
      sourceUrl: 'https://tin.tin.nsdl.com/pantan/StatusTrack.html',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },

  // =========================================================================
  // D. PASSPORT SERVICES (4)
  // =========================================================================
  {
    id: 'passport-new',
    category: 'passport',
    serviceNameEn: 'New Passport Application',
    serviceNameKn: 'ಹೊಸ ಪಾಸ್‌ಪೋರ್ಟ್ ಅರ್ಜಿ',
    scope: 'central_government',
    whereToGo: PASSPORT_CENTRE,
    documents: {
      required: [
        'Proof of Present Address (e.g., Water/Electricity/Gas bill, Bank/Post Office Passbook photo page, Aadhaar Card, Voter ID, Registered Rent Agreement)',
        'Proof of Date of Birth (e.g., Birth Certificate issued by Municipal Authority/Registrar, SSLC/10th Transfer or Leaving Certificate, PAN Card, Aadhaar Card, Driving Licence)',
        'Online Application Receipt / Appointment Confirmation SMS from Passport Seva',
      ],
      optionalAlternative: [
        'DigiLocker-verified documents fetched during online Passport Seva submission',
      ],
      additionalIfApplicable: [
        'Documentary proof for Non-ECR category (e.g., 10th pass certificate or higher qualification, Income Tax Assessment Order)',
        'Annexure D & parent passports for Minor applicants; NOC / Identity Certificate for Government employees',
      ],
      originalsRequired: true,
      originalsNote: 'Original documents MUST be carried to the Passport Seva Kendra (PSK/POPSK) for counter verification.',
      photocopiesRequired: true,
      photocopiesNote: 'Carry 1 set of self-attested photocopies of all supporting documents.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Application submission, fee payment, and PSK/POPSK appointment booking are completed online.',
      officialWebsiteUrl: 'https://www.passportindia.gov.in/',
      officialWebsiteLabel: 'Official Passport Seva Portal (MEA)',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory visit to your booked PSK or POPSK for live photo, biometrics, and document verification (followed by Police Verification).',
      instructions: [
        'Use the official Document Advisor on passportindia.gov.in to confirm your exact case-specific checklist.',
        'Beware of fake lookalike websites; official Passport Seva runs only on passportindia.gov.in.',
      ],
    },
    sourceInfo: {
      sourceName: 'Ministry of External Affairs – Passport Seva Document Advisor',
      sourceUrl: 'https://www.passportindia.gov.in/AppOnlineProject/docAdvisor/attachmentAdvisorInp',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'passport-renewal',
    category: 'passport',
    serviceNameEn: 'Passport Renewal (Re-issue)',
    serviceNameKn: 'ಪಾಸ್‌ಪೋರ್ಟ್ ನವೀಕರಣ',
    scope: 'central_government',
    whereToGo: PASSPORT_CENTRE,
    documents: {
      required: [
        'Original old Passport',
        'Self-attested photocopy of first two and last two pages of the old passport (including ECR/Non-ECR page and observation page, if any)',
        'Proof of Present Address (if different from address printed on old passport)',
      ],
      optionalAlternative: [
        'Valid Aadhaar / Voter ID / Utility Bill / Bank Passbook when updating residential address during re-issue',
      ],
      additionalIfApplicable: [
        'Police FIR / Lost Report & Annexure F if re-issuing a lost or damaged passport',
        'Proof of Non-ECR eligibility (if upgrading from ECR to Non-ECR)',
      ],
      originalsRequired: true,
      originalsNote: 'Original old passport and any new supporting documents are mandatory at PSK/POPSK.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies of old passport pages and changed-detail proofs.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Submit Re-issue application and schedule appointment online on Passport Seva.',
      officialWebsiteUrl: 'https://www.passportindia.gov.in/',
      officialWebsiteLabel: 'Passport Seva Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory visit to booked PSK / POPSK for biometric capture and old passport cancellation.',
      instructions: [
        'You may apply for re-issue up to 1 year before passport expiry or within 3 years after expiry.',
        'Your cancelled old passport is returned to you along with the new passport.',
      ],
    },
    sourceInfo: {
      sourceName: 'Passport Seva – Re-issue of Passport Checklist',
      sourceUrl: 'https://www.passportindia.gov.in/AppOnlineProject/docAdvisor/attachmentAdvisorInp',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'passport-address-change',
    category: 'passport',
    serviceNameEn: 'Passport Address Change',
    serviceNameKn: 'ಪಾಸ್‌ಪೋರ್ಟ್ ವಿಳಾಸ ಬದಲಾವಣೆ',
    scope: 'central_government',
    whereToGo: PASSPORT_CENTRE,
    documents: {
      required: [
        'Original current Passport + self-attested copies of first two & last two pages',
        'Valid Proof of New Present Address (e.g., Aadhaar Card, Voter ID, Water/Electricity/Gas bill, Bank/Post Office Passbook, Registered Rent Agreement)',
      ],
      optionalAlternative: [
        'Spouse’s Passport copy (if applicant’s present address matches spouse’s passport address)',
      ],
      additionalIfApplicable: [
        'Proof of stay durations if you have lived at multiple addresses in the past 1 year',
      ],
      originalsRequired: true,
      originalsNote: 'Original passport and original new address proof must be presented at PSK/POPSK.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested photocopies required.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Apply online under "Re-issue of Passport → Change in Existing Personal Particulars → Address".',
      officialWebsiteUrl: 'https://www.passportindia.gov.in/',
      officialWebsiteLabel: 'Passport Seva Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory PSK / POPSK appointment visit and Police Verification at the new address.',
      instructions: [
        'Ensure your new address proof clearly shows your full name and complete PIN code.',
      ],
    },
    sourceInfo: {
      sourceName: 'MEA Passport Seva – Change of Address',
      sourceUrl: 'https://www.passportindia.gov.in/AppOnlineProject/docAdvisor/attachmentAdvisorInp',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'passport-correction',
    category: 'passport',
    serviceNameEn: 'Passport Personal Details Correction',
    serviceNameKn: 'ಪಾಸ್‌ಪೋರ್ಟ್ ವಿವರಗಳ ತಿದ್ದುಪಡಿ',
    scope: 'central_government',
    whereToGo: PASSPORT_CENTRE,
    documents: {
      required: [
        'Original existing Passport + self-attested copies of first two & last two pages',
        'Valid official documentary proof supporting the requested correction (e.g., Birth Certificate for DOB, Marriage Certificate / Gazette for Name)',
      ],
      optionalAlternative: [
        'Two public/school/government documents carrying the corrected name plus newspaper advertisements (for major name change per MEA rules)',
      ],
      additionalIfApplicable: [
        'Marriage Certificate / Divorce Decree / Death Certificate of spouse (for spouse name addition/deletion)',
        'Court Order or Gazette Notification where mandated by Passport Seva Document Advisor',
      ],
      originalsRequired: true,
      originalsNote: 'All original supporting documents and existing passport must be shown at PSK/POPSK.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested photocopies of all proofs required.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Apply online under "Re-issue of Passport → Change in Existing Personal Particulars".',
      officialWebsiteUrl: 'https://www.passportindia.gov.in/',
      officialWebsiteLabel: 'Passport Seva Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory PSK / POPSK visit for document scrutiny and re-issue.',
      instructions: [
        'Verify your exact correction category in the MEA Document Advisor before booking your appointment.',
      ],
    },
    sourceInfo: {
      sourceName: 'MEA Passport Seva – Change in Personal Particulars',
      sourceUrl: 'https://www.passportindia.gov.in/AppOnlineProject/docAdvisor/attachmentAdvisorInp',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },

  // =========================================================================
  // E. VOTER ID SERVICES (4)
  // =========================================================================
  {
    id: 'voter-new-registration',
    category: 'voter_id',
    serviceNameEn: 'New Voter Registration (Form 6)',
    serviceNameKn: 'ಹೊಸ ಮತದಾರರ ನೋಂದಣಿ (ಫಾರ್ಮ್ 6)',
    scope: 'central_government',
    whereToGo: VOTER_CENTRE,
    documents: {
      required: [
        'Recent passport-size colour photograph',
        'Proof of Age / Date of Birth (e.g., Birth Certificate, Aadhaar Card, PAN Card, Driving Licence, SSLC/10th or 12th Certificate, Indian Passport)',
        'Proof of Ordinary Residence / Address (e.g., Water/Electricity/Gas bill for at least 1 year, Aadhaar Card, Bank/Post Office Passbook, Passport, Revenue Land Record, Registered Rent Agreement)',
      ],
      optionalAlternative: [
        'Self-attested copy of EPIC/Aadhaar of parent/guardian if residing with family (verified by BLO during field verification)',
      ],
      additionalIfApplicable: [
        'Age Declaration (in Form 6) if applicant is above 21 years and applying for the first time without standard age proof',
      ],
      originalsRequired: false,
      originalsNote: 'Scanned copies are uploaded online; Booth Level Officer (BLO) may inspect originals during field verification.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies required if submitting physical Form 6 to ERO/BLO.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Fully online via ECI Voters’ Service Portal or official Voter Helpline Mobile App (Form 6).',
      officialWebsiteUrl: 'https://voters.eci.gov.in/',
      officialWebsiteLabel: "ECI Voters' Service Portal (Form 6)",
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No office visit required for online filing; BLO conducts routine address verification.',
      instructions: [
        'Any Indian citizen attaining 18 years of age on the qualifying dates (Jan 1, Apr 1, Jul 1, Oct 1) can apply.',
        'Save the Reference ID to track approval and download e-EPIC.',
      ],
    },
    sourceInfo: {
      sourceName: 'Election Commission of India – Form 6 Guidelines',
      sourceUrl: 'https://voters.eci.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'voter-correction',
    category: 'voter_id',
    serviceNameEn: 'Voter ID Correction (Form 8)',
    serviceNameKn: 'ಮತದಾರರ ಗುರುತಿನ ಚೀಟಿ ತಿದ್ದುಪಡಿ (ಫಾರ್ಮ್ 8)',
    scope: 'central_government',
    whereToGo: VOTER_CENTRE,
    documents: {
      required: [
        'Existing EPIC (Voter ID) Number',
        'Valid documentary proof matching the specific correction requested (Name, Gender, DOB/Age, Relation Name, or Photograph)',
      ],
      optionalAlternative: [
        'Passport, Aadhaar Card, PAN Card, Driving Licence, or Birth/10th Certificate as applicable to the corrected field',
      ],
      additionalIfApplicable: [
        'Recent passport-size photograph if updating your photo on the Voter ID card',
      ],
      originalsRequired: false,
      originalsNote: 'Keep originals handy in case the ERO/BLO requests verification.',
      photocopiesRequired: true,
      photocopiesNote: 'Required only for offline Form 8 submission at ERO office.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Fully online via Form 8 on Voters’ Service Portal or Voter Helpline App.',
      officialWebsiteUrl: 'https://voters.eci.gov.in/',
      officialWebsiteLabel: "Submit Form 8 on Voters' Service Portal",
      inPersonVisitRequired: 'no',
      inPersonSummary: 'Online submission available; ERO office visit is optional.',
      instructions: [
        'Select "Correction of Entries in Existing Electoral Roll" inside Form 8.',
      ],
    },
    sourceInfo: {
      sourceName: 'Election Commission of India – Form 8 Instructions',
      sourceUrl: 'https://voters.eci.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'voter-address-change',
    category: 'voter_id',
    serviceNameEn: 'Voter ID Address Change / Shifting of Residence (Form 8)',
    serviceNameKn: 'ಮತದಾರರ ವಿಳಾಸ ಬದಲಾವಣೆ (ಫಾರ್ಮ್ 8)',
    scope: 'central_government',
    whereToGo: VOTER_CENTRE,
    documents: {
      required: [
        'Existing EPIC (Voter ID) Number',
        'Proof of New Residence Address (e.g., Utility Bill, Aadhaar Card, Bank/Post Office Passbook, Indian Passport, Registered Rent/Sale Deed)',
      ],
      optionalAlternative: [
        'Official Government Quarter Allotment Letter or Property Tax receipt bearing applicant’s name',
      ],
      additionalIfApplicable: [
        'Select "Within Constituency" or "Outside Constituency" accurately inside Form 8',
      ],
      originalsRequired: false,
      originalsNote: 'BLO may verify the new address proof during home verification.',
      photocopiesRequired: true,
      photocopiesNote: 'Needed only if filing paper Form 8 at the ERO office.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Fully online via Form 8 ("Shifting of Residence") on Voters’ Service Portal.',
      officialWebsiteUrl: 'https://voters.eci.gov.in/',
      officialWebsiteLabel: "ECI Voters' Service Portal",
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No office visit needed for online submission.',
      instructions: [
        'Do not submit a duplicate Form 6 when shifting residence — always use Form 8 to transfer your existing EPIC cleanly.',
      ],
    },
    sourceInfo: {
      sourceName: 'Election Commission of India – Shifting of Residence',
      sourceUrl: 'https://voters.eci.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'voter-id-download',
    category: 'voter_id',
    serviceNameEn: 'Voter ID (e-EPIC) Download',
    serviceNameKn: 'ಮತದಾರರ ಗುರುತಿನ ಚೀಟಿ (e-EPIC) ಡೌನ್‌ಲೋಡ್',
    scope: 'central_government',
    whereToGo: {
      ...VOTER_CENTRE,
      officeCentreName: "Official ECI Voters' Service Portal / Voter Helpline App",
      centreType: 'Online Self-Service Portal',
    },
    documents: {
      required: [
        'EPIC Number or Form Reference Number',
        'Unique mobile number registered against your EPIC entry (for OTP verification)',
      ],
      optionalAlternative: [
        'If mobile number is not yet linked to your EPIC, link it first using Form 8 online before downloading e-EPIC',
      ],
      additionalIfApplicable: [],
      originalsRequired: false,
      originalsNote: 'No physical documents required.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Instant free PDF download online on Voters’ Service Portal.',
      officialWebsiteUrl: 'https://voters.eci.gov.in/download-epic',
      officialWebsiteLabel: 'Download Official e-EPIC (ECI)',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No visit required; digital e-EPIC is equally valid for voting.',
      instructions: [
        'Log in with your registered mobile number on voters.eci.gov.in and choose "e-EPIC Download".',
      ],
    },
    sourceInfo: {
      sourceName: 'Election Commission of India – e-EPIC Programme',
      sourceUrl: 'https://voters.eci.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },

  // =========================================================================
  // F. RATION CARD SERVICES (5)
  // =========================================================================
  {
    id: 'ration-new-card',
    category: 'ration_card',
    serviceNameEn: 'New Ration Card Application (Karnataka)',
    serviceNameKn: 'ಹೊಸ ಪಡಿತರ ಚೀಟಿ ಅರ್ಜಿ',
    scope: 'karnataka_state',
    whereToGo: RATION_CENTRE,
    documents: {
      required: [
        'Aadhaar details & e-KYC verification of all family members (as per Karnataka Food & Civil Supplies norms)',
        'Proof of Karnataka Residence Address (e.g., Electricity/Water bill, Voter ID, Rent Agreement, or Property Tax receipt)',
        'Family Income Certificate (issued by Karnataka Revenue Department / Nadakacheri) for Priority Household (BPL/PHH) eligibility',
        'Active mobile number for OTP verification',
      ],
      optionalAlternative: [
        'Non-Priority Household (APL) card applications can be submitted online directly on the Ahara portal without BPL income certificate',
      ],
      additionalIfApplicable: [
        'Birth Certificate for children below 5 years',
        'Surrender / Deletion Certificate if any member was previously listed on another ration card',
      ],
      originalsRequired: true,
      originalsNote: 'Originals are required for e-KYC/verification at GramaOne, KarnatakaOne, BangaloreOne, or Taluk Food Office.',
      photocopiesRequired: true,
      photocopiesNote: 'Keep 1 set of photocopies when applying through authorised citizen service centres.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'New BPL (PHH) ration card application windows in Karnataka are periodically opened by the Food & Civil Supplies Department. Check ahara.kar.nic.in for active windows.',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'APL applications are available on Ahara portal; BPL/PHH applications open during notified departmental windows via GramaOne/KarnatakaOne/Ahara.',
      officialWebsiteUrl: 'https://ahara.kar.nic.in/',
      officialWebsiteLabel: 'Karnataka Ahara Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Biometric e-KYC of family members is generally completed at authorised GramaOne / KarnatakaOne / Taluk Food centres.',
      instructions: [
        'Verify active application window and BPL/APL eligibility criteria on ahara.kar.nic.in before applying.',
      ],
    },
    sourceInfo: {
      sourceName: 'Dept. of Food, Civil Supplies & Consumer Affairs, Govt. of Karnataka (Ahara)',
      sourceUrl: 'https://ahara.kar.nic.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'ration-add-member',
    category: 'ration_card',
    serviceNameEn: 'Add Family Member to Ration Card',
    serviceNameKn: 'ಪಡಿತರ ಚೀಟಿಗೆ ಕುಟುಂಬ ಸದಸ್ಯರ ಸೇರ್ಪಡೆ',
    scope: 'karnataka_state',
    whereToGo: RATION_CENTRE,
    documents: {
      required: [
        'Existing Karnataka Ration Card (RC Number)',
        'Aadhaar & biometric e-KYC of the member being added and Head of Family',
        'Proof of Relationship with the family',
      ],
      optionalAlternative: [
        'Birth Certificate (for newly added child)',
        'Marriage Certificate + Deletion Certificate from previous ration card (for newly married spouse)',
      ],
      additionalIfApplicable: [
        'Updated Income Certificate if requested by the Food Inspector for PHH/BPL verification',
      ],
      originalsRequired: true,
      originalsNote: 'Original supporting certificates and physical presence for biometric e-KYC at GramaOne / KarnatakaOne / Taluk Food Office.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies of birth/marriage certificate and deletion proof (if applicable).',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Member addition window availability is controlled by Karnataka Food & Civil Supplies notifications on ahara.kar.nic.in.',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Processed during active Ahara amendment windows via GramaOne / KarnatakaOne / BangaloreOne centres and Ahara portal.',
      officialWebsiteUrl: 'https://ahara.kar.nic.in/',
      officialWebsiteLabel: 'Karnataka Ahara Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'In-person biometric e-KYC is generally required at an authorised centre.',
      instructions: [
        'Ensure the new member is not already listed on another active ration card before requesting addition.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka Food & Civil Supplies – Ration Card Amendment',
      sourceUrl: 'https://ahara.kar.nic.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'ration-remove-member',
    category: 'ration_card',
    serviceNameEn: 'Remove Family Member from Ration Card',
    serviceNameKn: 'ಪಡಿತರ ಚೀಟಿಯಿಂದ ಸದಸ್ಯರ ತೆಗೆದುಹಾಕುವಿಕೆ',
    scope: 'karnataka_state',
    whereToGo: RATION_CENTRE,
    documents: {
      required: [
        'Existing Karnataka Ration Card (RC Number)',
        'Head of Family / Applicant biometric authentication or OTP verification',
        'Reason & supporting proof for removal (e.g., Death Certificate or Marriage Certificate / migration request)',
      ],
      optionalAlternative: [
        'Self-declaration signed by Head of Family when removing a member moving to a separate household',
      ],
      additionalIfApplicable: [
        'Official Municipal Death Certificate if removing a deceased family member',
      ],
      originalsRequired: true,
      originalsNote: 'Carry original Death/Marriage Certificate if applying at GramaOne / KarnatakaOne / Taluk Food Office.',
      photocopiesRequired: true,
      photocopiesNote: '1 copy of supporting certificate.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Available through KarnatakaOne / GramaOne / BangaloreOne centres and Ahara portal during amendment cycles.',
      officialWebsiteUrl: 'https://ahara.kar.nic.in/',
      officialWebsiteLabel: 'Karnataka Ahara Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Visit GramaOne / KarnatakaOne / Taluk Food Office for biometric authentication.',
      instructions: [
        'Retain the official Deletion Acknowledgement Slip — it is required if the removed member joins another ration card.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka Ahara – Member Deletion Service',
      sourceUrl: 'https://ahara.kar.nic.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'ration-address-correction',
    category: 'ration_card',
    serviceNameEn: 'Ration Card Address Correction',
    serviceNameKn: 'ಪಡಿತರ ಚೀಟಿ ವಿಳಾಸ ತಿದ್ದುಪಡಿ',
    scope: 'karnataka_state',
    whereToGo: RATION_CENTRE,
    documents: {
      required: [
        'Existing Karnataka Ration Card (RC Number)',
        'Valid Proof of New Karnataka Address (e.g., updated Aadhaar, Electricity/Water bill, Voter ID, Property Tax receipt, or Rent Agreement)',
        'Head of Family biometric e-KYC / OTP authentication',
      ],
      optionalAlternative: [
        'Gram Panchayat / Municipal residential proof if standard utility bills are in landlord’s name',
      ],
      additionalIfApplicable: [
        'Fair Price Shop (FPS) transfer selection if shifting to a new ward or taluk',
      ],
      originalsRequired: true,
      originalsNote: 'Carry original new address proof for scanning at GramaOne / KarnatakaOne / Taluk Food Office.',
      photocopiesRequired: true,
      photocopiesNote: '1 self-attested photocopy of new address proof.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Address modification is enabled during notified amendment windows on ahara.kar.nic.in.',
    },
    applicationInfo: {
      onlineAvailable: 'partial',
      onlineSummary: 'Initiated at authorised KarnatakaOne / GramaOne centres or Ahara portal when modification window is active.',
      officialWebsiteUrl: 'https://ahara.kar.nic.in/',
      officialWebsiteLabel: 'Karnataka Ahara Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Visit an authorised service centre or Taluk Food Office for e-KYC verification.',
      instructions: [
        'Update your Aadhaar address first so e-KYC matches your new address smoothly.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka Food & Civil Supplies – Ahara Portal',
      sourceUrl: 'https://ahara.kar.nic.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'ration-card-download',
    category: 'ration_card',
    serviceNameEn: 'Ration Card Download / Status Verification',
    serviceNameKn: 'ಪಡಿತರ ಚೀಟಿ ಡೌನ್‌ಲೋಡ್',
    scope: 'karnataka_state',
    whereToGo: {
      ...RATION_CENTRE,
      officeCentreName: 'Karnataka Ahara Online Portal / DigiLocker / GramaOne & KarnatakaOne Centres',
      centreType: 'Online Portal & Authorised Service Centres',
    },
    documents: {
      required: [
        'Karnataka Ration Card (RC) Number',
        'Aadhaar-linked mobile number for OTP verification (on Ahara / DigiLocker)',
      ],
      optionalAlternative: [
        'Fetch official digital Ration Card directly inside DigiLocker (digilocker.gov.in)',
      ],
      additionalIfApplicable: [],
      originalsRequired: false,
      originalsNote: 'No physical documents needed for online status/download.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Check RC status and download digital copy online via Ahara portal or DigiLocker.',
      officialWebsiteUrl: 'https://ahara.kar.nic.in/Home/EServices',
      officialWebsiteLabel: 'Karnataka Ahara e-Services',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No visit needed unless you want a printed copy from GramaOne / KarnatakaOne.',
      instructions: [
        'Navigate to e-Services → e-Ration Card / Status of Ration Card on ahara.kar.nic.in.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka Ahara e-Services Portal',
      sourceUrl: 'https://ahara.kar.nic.in/Home/EServices',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },

  // =========================================================================
  // G. OTHER SERVICES (19)
  // =========================================================================
  {
    id: 'other-driving-licence',
    category: 'other',
    serviceNameEn: "Driving Licence & Learner's Licence (RTO)",
    serviceNameKn: 'ಚಾಲನಾ ಪರವಾನಗಿ ಮತ್ತು ಕಲಿಕಾ ಪರವಾನಗಿ (RTO)',
    scope: 'karnataka_state',
    whereToGo: RTO_CENTRE,
    documents: {
      required: [
        'Proof of Age / Date of Birth (e.g., Birth Certificate, SSLC/10th Marks Card, Passport, PAN Card)',
        'Proof of Present Address (e.g., Aadhaar Card, Voter ID, Passport, Utility Bill, Life Insurance Policy)',
        'Recent passport-size colour photographs and signature scan',
        'Form 1 (Self-declaration of physical fitness)',
      ],
      optionalAlternative: [
        'Aadhaar-based contactless Learner’s Licence test online via Sarathi Parivahan (where enabled for Karnataka)',
      ],
      additionalIfApplicable: [
        'Form 1A (Medical Fitness Certificate from a registered medical practitioner) for applicants aged 40+ or Transport/Commercial Licence',
        'Valid Learner’s Licence (held for at least 30 days) and driving school certificate (Form 5) for Permanent / Transport DL',
      ],
      originalsRequired: true,
      originalsNote: 'Carry original documents and vehicle RC/Insurance/PUC to the RTO driving test track.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies along with printed Sarathi application & slot receipt.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Application, fee payment, slot booking, and contactless Learner’s Licence test are online on Sarathi Parivahan.',
      officialWebsiteUrl: 'https://sarathi.parivahan.gov.in/',
      officialWebsiteLabel: 'Sarathi Parivahan Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Mandatory in-person driving skill test at the assigned Karnataka RTO/ARTO for Permanent Driving Licence.',
      instructions: [
        'Select "Karnataka" on sarathi.parivahan.gov.in and book your test slot online.',
      ],
    },
    sourceInfo: {
      sourceName: 'MoRTH Sarathi Parivahan & Karnataka Transport Department',
      sourceUrl: 'https://sarathi.parivahan.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-vehicle-registration',
    category: 'other',
    serviceNameEn: 'Vehicle Registration (RC) – RTO',
    serviceNameKn: 'ವಾಹನ ನೋಂದಣಿ (RTO)',
    scope: 'karnataka_state',
    whereToGo: RTO_CENTRE,
    documents: {
      required: [
        'Form 20 (Application for Registration of a Motor Vehicle)',
        'Form 21 (Sale Certificate from dealer) & Form 22 (Road-Worthiness Certificate from manufacturer)',
        'Valid Vehicle Insurance Certificate & valid PUC (if applicable)',
        'Owner’s Proof of Address & Identity (OVD) and PAN Card / Form 60',
        'Purchase Invoice & Karnataka Road Tax receipt',
      ],
      optionalAlternative: [
        'Dealer-point online registration through Vahan 4.0 for brand-new vehicles purchased in Karnataka',
      ],
      additionalIfApplicable: [
        'Form 29 & Form 30 (for Ownership Transfer) or NOC Form 28 (for inter-state vehicle re-registration into Karnataka)',
        'Form 34 / Hypothecation agreement if the vehicle is financed by a bank/NBFC',
      ],
      originalsRequired: true,
      originalsNote: 'Original vehicle documents and physical vehicle inspection at RTO (for re-registration/transfers).',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies of owner KYC, insurance, and tax receipts.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Applications, fee/tax payments, and RC services are handled via Vahan Parivahan.',
      officialWebsiteUrl: 'https://vahan.parivahan.gov.in/',
      officialWebsiteLabel: 'Vahan Parivahan Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Dealer handles new-vehicle filings; RTO inspection is required for transfers, fitness, or inter-state re-registration.',
      instructions: [
        'Download official digital RC inside DigiLocker or mParivahan after RTO approval.',
      ],
    },
    sourceInfo: {
      sourceName: 'MoRTH Vahan Parivahan & Karnataka Transport Department',
      sourceUrl: 'https://vahan.parivahan.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-birth-certificate',
    category: 'other',
    serviceNameEn: 'Birth Certificate',
    serviceNameKn: 'ಜನನ ಪ್ರಮಾಣಪತ್ರ',
    scope: 'karnataka_municipal',
    whereToGo: {
      ...MUNICIPAL_CENTRE,
      officeCentreName: 'Municipal Corporation / City or Town Municipal Council (Registrar of Births & Deaths)',
      departmentOrOrganisation: 'Health & Registration Department – Karnataka Municipal Office (e-JanMa)',
    },
    documents: {
      required: [
        'Hospital Birth Report / Discharge Summary (issued by the hospital where birth occurred)',
        'Parents’ Identity & Address Proof (Aadhaar / Voter ID / Passport)',
        'Parents’ Marriage Certificate or Joint Affidavit (as applicable)',
      ],
      optionalAlternative: [
        'e-JanMa Karnataka online birth certificate download if the hospital has already registered the birth electronically',
      ],
      additionalIfApplicable: [
        'Magistrate Order / Non-Availability Certificate (NAC) & Affidavit for delayed registration beyond 1 year',
      ],
      originalsRequired: true,
      originalsNote: 'Original hospital report and parents’ ID proofs required at the Municipal Registrar counter.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested photocopies (or upload clear PDFs when booking a token in KA Municipal Queue).',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Book a verified municipal token right here in KA Municipal Queue, or download registered certificates on Karnataka e-JanMa.',
      officialWebsiteUrl: 'https://ejanma.karnataka.gov.in/',
      officialWebsiteLabel: 'Karnataka e-JanMa Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Counter verification in your Municipal Office may be required for name addition or delayed registration.',
      instructions: [
        'Births should be reported within 21 days for free statutory registration.',
        'You can book a Birth Certificate queue token directly inside this portal using "Book Service Token".',
      ],
    },
    sourceInfo: {
      sourceName: 'Directorate of Economics & Statistics (e-JanMa) & Karnataka DMA',
      sourceUrl: 'https://ejanma.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
    municipalServiceKeywords: ['birth', 'certificate'],
  },
  {
    id: 'other-death-certificate',
    category: 'other',
    serviceNameEn: 'Death Certificate',
    serviceNameKn: 'ಮರಣ ಪ್ರಮಾಣಪತ್ರ',
    scope: 'karnataka_municipal',
    whereToGo: {
      ...MUNICIPAL_CENTRE,
      officeCentreName: 'Municipal Corporation / City or Town Municipal Council (Registrar of Births & Deaths)',
      departmentOrOrganisation: 'Health & Registration Department – Karnataka Municipal Office (e-JanMa)',
    },
    documents: {
      required: [
        'Medical Certification of Cause of Death (Form 4 / Hospital Death Summary) or Cremation/Burial Ground Receipt',
        'Identity & Address Proof of the Deceased (e.g., Aadhaar / Voter ID / Ration Card)',
        'Identity Proof of the Applicant / Informant',
      ],
      optionalAlternative: [
        'Online certified copy download via Karnataka e-JanMa once registered by the hospital/registrar',
      ],
      additionalIfApplicable: [
        'Police Panchanama / Post-Mortem Report in case of unnatural or medico-legal death',
        'Magistrate Order for delayed registration beyond 1 year',
      ],
      originalsRequired: true,
      originalsNote: 'Original hospital death report / burial receipt and informant ID are verified at the Municipal Registrar desk.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Book a Municipal counter token in KA Municipal Queue or check registered certificates on Karnataka e-JanMa.',
      officialWebsiteUrl: 'https://ejanma.karnataka.gov.in/',
      officialWebsiteLabel: 'Karnataka e-JanMa Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Counter visit needed for offline registration, corrections, or delayed entries.',
      instructions: [
        'Deaths should be reported within 21 days to the local Municipal Registrar of Births & Deaths.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka e-JanMa & Directorate of Municipal Administration',
      sourceUrl: 'https://ejanma.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
    municipalServiceKeywords: ['death', 'certificate'],
  },
  {
    id: 'other-income-certificate',
    category: 'other',
    serviceNameEn: 'Income Certificate',
    serviceNameKn: 'ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ',
    scope: 'karnataka_state',
    whereToGo: NADAKACHERI_CENTRE,
    documents: {
      required: [
        'Applicant Identity & Address Proof (Aadhaar / Voter ID / Ration Card)',
        'Ration Card / Family details for household income verification',
        'Income Proof / Salary Slip / Form 16 / Self-Declaration Affidavit of annual family income',
      ],
      optionalAlternative: [
        'Apply online via Nadakacheri (Atalji Janasnehi Kendra) or Seva Sindhu portal',
      ],
      additionalIfApplicable: [
        'School / College ID or Transfer Certificate for student scholarship income certificates',
        'RTC / Pahani details if family derives agricultural income',
      ],
      originalsRequired: true,
      originalsNote: 'Carry originals if applying through Nadakacheri / GramaOne / KarnatakaOne centre.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies or scanned PDF uploads for online filing.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Online application and digitally signed certificate download available via Nadakacheri & Seva Sindhu.',
      officialWebsiteUrl: 'https://nadakacheri.karnataka.gov.in/',
      officialWebsiteLabel: 'Nadakacheri Official Portal (Karnataka)',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Online filing available; Revenue Inspector / Village Accountant conducts local enquiry before Tahsildar approval.',
      instructions: [
        'Keep the RD Number generated after approval — it is required for Karnataka scholarships, admissions, and welfare schemes.',
      ],
    },
    sourceInfo: {
      sourceName: 'Atalji Janasnehi Directorate (Nadakacheri), Revenue Dept., Govt. of Karnataka',
      sourceUrl: 'https://nadakacheri.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-caste-certificate',
    category: 'other',
    serviceNameEn: 'Caste Certificate',
    serviceNameKn: 'ಜಾತಿ ಪ್ರಮಾಣಪತ್ರ',
    scope: 'karnataka_state',
    whereToGo: NADAKACHERI_CENTRE,
    documents: {
      required: [
        'Applicant Identity & Address Proof (Aadhaar / Voter ID / Ration Card)',
        'School Transfer Certificate (TC) / Marks Card or Parent’s Caste Certificate showing caste category',
        'Self-declaration / Affidavit of caste & family genealogy (where required)',
      ],
      optionalAlternative: [
        'Online submission via Nadakacheri or Seva Sindhu using RD-verified parent records',
      ],
      additionalIfApplicable: [
        'Income proof if applying for combined Caste & Income Certificate (OBC / Category-2A, 2B, 3A, 3B)',
      ],
      originalsRequired: true,
      originalsNote: 'Originals verified at Nadakacheri / GramaOne / KarnatakaOne or during Revenue Inspector enquiry.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies or PDF scans.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Apply online via Nadakacheri / Seva Sindhu and download digitally signed certificate with RD Number.',
      officialWebsiteUrl: 'https://nadakacheri.karnataka.gov.in/',
      officialWebsiteLabel: 'Nadakacheri Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Online filing supported; Revenue field verification is conducted before issuance.',
      instructions: [
        'Verify exact spelling of applicant name, parent name, and caste category before final submission.',
      ],
    },
    sourceInfo: {
      sourceName: 'Nadakacheri – Revenue Department, Government of Karnataka',
      sourceUrl: 'https://nadakacheri.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-residence-certificate',
    category: 'other',
    serviceNameEn: 'Residence / Domicile Certificate',
    serviceNameKn: 'ವಾಸಸ್ಥಳ ಪ್ರಮಾಣಪತ್ರ',
    scope: 'karnataka_state',
    whereToGo: NADAKACHERI_CENTRE,
    documents: {
      required: [
        'Identity Proof (Aadhaar / Voter ID / Passport)',
        'Continuous Residence Proof in Karnataka (e.g., Ration Card, Voter ID, Electricity/Water bills, Property Tax receipt, or School Study Certificate)',
        'Self-declaration of duration of stay in the taluk/district',
      ],
      optionalAlternative: [
        'Registered Rent Agreement along with landlord utility bill (subject to Revenue Officer verification)',
      ],
      additionalIfApplicable: [
        'Study Certificate from Karnataka school/college (for students applying under domicile quota)',
      ],
      originalsRequired: true,
      originalsNote: 'Carry originals when applying at Nadakacheri or authorised KarnatakaOne / GramaOne centre.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies or clear scanned PDFs.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Available online on Nadakacheri and Seva Sindhu portals.',
      officialWebsiteUrl: 'https://nadakacheri.karnataka.gov.in/',
      officialWebsiteLabel: 'Nadakacheri Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Online filing supported; Revenue field officer verifies residential continuity.',
      instructions: [
        'Track application status using the Nadakacheri acknowledgement number.',
      ],
    },
    sourceInfo: {
      sourceName: 'Revenue Department, Government of Karnataka (Nadakacheri)',
      sourceUrl: 'https://nadakacheri.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-rtc-pahani',
    category: 'other',
    serviceNameEn: 'RTC / Pahani (Record of Rights, Tenancy & Crops)',
    serviceNameKn: 'ಆರ್‌ಟಿಸಿ / ಪಹಣಿ (ಭೂಮಿ ದಾಖಲೆ)',
    scope: 'karnataka_state',
    whereToGo: {
      officeCentreName: 'Bhoomi Online Portal / Taluk Bhoomi Kiosk / Nadakacheri / GramaOne Centre',
      departmentOrOrganisation: 'Department of Revenue (Bhoomi Monitoring Cell), Government of Karnataka',
      centreType: 'Revenue Land-Record Portal & Bhoomi Kiosk',
      officeAddressGuidance:
        'Fetch i-RTC online from Bhoomi Land Records portal or obtain a signed copy from your Taluk Bhoomi Kiosk / GramaOne / KarnatakaOne centre.',
      contactInfo: 'Bhoomi Helpdesk: Refer official landrecords.karnataka.gov.in portal',
      centreLocatorUrl: 'https://landrecords.karnataka.gov.in/',
      centreLocatorLabel: 'Karnataka Bhoomi Official Land Records Portal',
    },
    documents: {
      required: [
        'District, Taluk, Hobli, Village name and Land Survey Number (with Hissa/Surnoc if applicable)',
        'Applicant mobile number (for online i-RTC download & fee payment)',
      ],
      optionalAlternative: [
        'Owner name search on Bhoomi portal if Survey Number is unknown',
      ],
      additionalIfApplicable: [
        'Registered Sale Deed / Inheritance Proof & Identity Proof if applying for Mutation (MR) changes rather than a copy of RTC',
      ],
      originalsRequired: false,
      originalsNote: 'No physical documents needed to download an i-RTC copy; originals are required only for Mutation/Khata corrections.',
      photocopiesRequired: false,
      photocopiesNote: 'Not required for i-RTC download.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Instant signed i-RTC is available online on Karnataka Bhoomi portal for a nominal statutory fee.',
      officialWebsiteUrl: 'https://landrecords.karnataka.gov.in/Service2/',
      officialWebsiteLabel: 'Karnataka Bhoomi i-RTC Portal',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'No visit needed for i-RTC; visit Taluk Bhoomi Kiosk / GramaOne if you prefer assisted printing.',
      instructions: [
        'Verify the QR code on downloaded i-RTC for statutory validity.',
      ],
    },
    sourceInfo: {
      sourceName: 'Bhoomi Online – Revenue Department, Government of Karnataka',
      sourceUrl: 'https://landrecords.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-property-tax',
    category: 'other',
    serviceNameEn: 'Property Tax Assessment & Payment',
    serviceNameKn: 'ಆಸ್ತಿ ತೆರಿಗೆ ಪಾವತಿ ಮತ್ತು ಮೌಲ್ಯಮಾಪನ',
    scope: 'karnataka_municipal',
    whereToGo: {
      ...MUNICIPAL_CENTRE,
      officeCentreName: 'Revenue Department – Concerned Karnataka Municipal Corporation / ULB Office',
      departmentOrOrganisation: 'Municipal Revenue Department – Directorate of Municipal Administration, Karnataka',
    },
    documents: {
      required: [
        'Property Identification Number (PID) / e-Aasthi Property ID / Previous Property Tax Receipt',
        'Property Owner Identity Proof',
      ],
      optionalAlternative: [
        'Online Property Tax payment via Karnataka Municipal Reforms Cell (MRC) / e-Aasthi portal (where enabled for your ULB)',
      ],
      additionalIfApplicable: [
        'Registered Sale Deed, Khata Extract, and Built-up Area measurements (for new property tax assessment or reassessment)',
      ],
      originalsRequired: true,
      originalsNote: 'Original Sale Deed / Khata needed only for first-time assessment or tax correction at the Municipal Office.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies for new assessment or revision.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Book a Municipal Revenue counter token inside KA Municipal Queue or pay online on your ULB/MRC portal.',
      officialWebsiteUrl: 'https://www.mrc.gov.in/',
      officialWebsiteLabel: 'Karnataka Municipal Reforms Cell (MRC)',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Optional for routine payments; visit Municipal Revenue counter for new assessments or arrear revisions.',
      instructions: [
        'Book a verified token directly in this portal under "Book Service Token → Revenue Department".',
      ],
    },
    sourceInfo: {
      sourceName: 'Directorate of Municipal Administration & MRC, Karnataka',
      sourceUrl: 'https://www.mrc.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
    municipalServiceKeywords: ['property tax', 'tax'],
  },
  {
    id: 'other-khata-services',
    category: 'other',
    serviceNameEn: 'Khata Services (e-Khata Extract, Transfer & Amalgamation)',
    serviceNameKn: 'ಇ-ಖಾತಾ ಸೇವೆಗಳು (ಖಾತಾ ವರ್ಗಾವಣೆ ಮತ್ತು ನಕಲು)',
    scope: 'karnataka_municipal',
    whereToGo: {
      ...MUNICIPAL_CENTRE,
      officeCentreName: 'Revenue / e-Aasthi Wing – Concerned Karnataka Municipal Office',
      departmentOrOrganisation: 'Municipal Revenue Department (e-Aasthi / e-Swathu), Government of Karnataka',
    },
    documents: {
      required: [
        'Registered Sale Deed / Partition Deed / Gift Deed / Will (as applicable)',
        'Latest Encumbrance Certificate (EC) from Kaveri Portal',
        'Up-to-date Property Tax Paid Receipts',
        'Owner Identity Proof & Passport-size Photograph',
      ],
      optionalAlternative: [
        'Online e-Khata status & application via Karnataka e-Aasthi / Sakala portal (for urban local bodies)',
      ],
      additionalIfApplicable: [
        'Death Certificate & Family Tree (Vamshavruksha) for Khata transfer by inheritance/succession',
        'Approved Layout Plan / Conversion Order (DC Conversion) for newly formed sites',
      ],
      originalsRequired: true,
      originalsNote: 'Original registered title deeds and EC must be presented for verification at the Municipal Revenue counter.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies (and PDF scans for online booking in KA Municipal Queue).',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Book a Khata service token in KA Municipal Queue and track e-Khata via Karnataka e-Aasthi.',
      officialWebsiteUrl: 'https://eaasthi.karnataka.gov.in/',
      officialWebsiteLabel: 'Karnataka e-Aasthi Official Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Counter verification of original registered deeds is required by the Municipal Revenue Officer.',
      instructions: [
        'Ensure zero property tax arrears before submitting a Khata Transfer application.',
        'Use "Book Service Token" in this dashboard to upload documents and avoid counter waiting.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka e-Aasthi & Directorate of Municipal Administration',
      sourceUrl: 'https://eaasthi.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
    municipalServiceKeywords: ['khata', 'e-khata'],
  },
  {
    id: 'other-trade-licence',
    category: 'other',
    serviceNameEn: 'Trade Licence (New & Renewal)',
    serviceNameKn: 'ವ್ಯಾಪಾರ ಪರವಾನಗಿ (ಹೊಸದು ಮತ್ತು ನವೀಕರಣ)',
    scope: 'karnataka_municipal',
    whereToGo: {
      ...MUNICIPAL_CENTRE,
      officeCentreName: 'Health & Trade Licensing Wing – Concerned Karnataka Municipal Office',
      departmentOrOrganisation: 'Municipal Health & Licensing Department – DMA, Government of Karnataka',
    },
    documents: {
      required: [
        'Applicant Identity & Address Proof (Aadhaar / PAN / Voter ID)',
        'Premises Proof: Latest Property Tax Receipt + Khata Extract (if owned) OR Registered Lease/Rent Agreement + Owner NOC (if rented)',
        'Commercial Premises Photograph showing frontage & signboard',
      ],
      optionalAlternative: [
        'Online Trade Licence filing via Karnataka MRC / Seva Sindhu (for supported municipal corporations)',
      ],
      additionalIfApplicable: [
        'FSSAI Registration/Licence (for food, hotel, bakery, or restaurant businesses)',
        'Fire Safety NOC / Pollution Control consent (for industrial, hazardous, or large commercial trades)',
        'Previous Trade Licence copy (for renewal)',
      ],
      originalsRequired: true,
      originalsNote: 'Original lease/ownership and regulatory NOCs verified during municipal inspection.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies (or upload directly in KA Municipal Queue).',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Book your Trade Licence token directly in KA Municipal Queue or apply online via your ULB portal.',
      officialWebsiteUrl: 'https://www.mrc.gov.in/',
      officialWebsiteLabel: 'Karnataka Municipal Reforms Cell',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Counter verification and site inspection by Municipal Health Inspector may apply for new commercial trades.',
      instructions: [
        'Renew Trade Licences before the annual financial-year deadline to avoid late penalties.',
      ],
    },
    sourceInfo: {
      sourceName: 'Directorate of Municipal Administration, Government of Karnataka',
      sourceUrl: 'https://www.mrc.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
    municipalServiceKeywords: ['trade', 'licence', 'license'],
  },
  {
    id: 'other-building-permission',
    category: 'other',
    serviceNameEn: 'Building Plan Sanction & Construction Permission',
    serviceNameKn: 'ಕಟ್ಟಡ ನಕ್ಷೆ ಮಂಜೂರಾತಿ ಮತ್ತು ಅನುಮತಿ',
    scope: 'karnataka_municipal',
    whereToGo: {
      ...MUNICIPAL_CENTRE,
      officeCentreName: 'Town Planning / Engineering Department – Concerned Karnataka Municipal Office',
      departmentOrOrganisation: 'Municipal Town Planning & Engineering Department – DMA, Karnataka',
    },
    documents: {
      required: [
        'e-Khata Certificate & Khata Extract',
        'Registered Sale Deed & Latest Encumbrance Certificate (EC)',
        'Up-to-date Property Tax Paid Receipt',
        'Architectural Building Plan Drawings prepared & signed by a licensed Engineer/Architect',
        'Site Location Sketch & Owner Identity Proof',
      ],
      optionalAlternative: [
        'Online Building Plan Approval System (OBPAS / Nirman) via Karnataka DMA where enabled for your ULB',
      ],
      additionalIfApplicable: [
        'Land Conversion Order (DC Conversion) & Approved Layout Plan',
        'Structural Stability Certificate / Fire / Airport / Heritage NOC for multi-storey or special-zone buildings',
      ],
      originalsRequired: true,
      originalsNote: 'Original ownership documents and signed blueprints are verified by Municipal Town Planning Engineers.',
      photocopiesRequired: true,
      photocopiesNote: 'Submit required blueprint copies & self-attested title deed copies.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Book a Building Plan Sanction appointment right here in KA Municipal Queue or submit via Karnataka OBPAS.',
      officialWebsiteUrl: 'https://www.mrc.gov.in/',
      officialWebsiteLabel: 'Karnataka Municipal Town Planning / MRC Portal',
      inPersonVisitRequired: 'yes',
      inPersonSummary: 'Technical scrutiny by Municipal Engineering/Town Planning Officer and site inspection are required.',
      instructions: [
        'Use "Book Service Token → Town Planning" in this dashboard to upload your checklist documents before your visit.',
      ],
    },
    sourceInfo: {
      sourceName: 'Directorate of Municipal Administration (Karnataka Municipal Building Bye-Laws)',
      sourceUrl: 'https://www.mrc.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
    municipalServiceKeywords: ['building', 'plan', 'sanction'],
  },
  {
    id: 'other-water-connection',
    category: 'other',
    serviceNameEn: 'Municipal Water Supply Connection',
    serviceNameKn: 'ನಗರ ಪಾಲಿಕೆ ನೀರು ಸರಬರಾಜು ಸಂಪರ್ಕ',
    scope: 'karnataka_municipal',
    whereToGo: {
      ...MUNICIPAL_CENTRE,
      officeCentreName: 'Municipal Water Supply & Sanitary Engineering Wing (or BWSSB for Bengaluru)',
      departmentOrOrganisation: 'Relevant Municipal Water Supply Department / KUWSDB / BWSSB',
    },
    documents: {
      required: [
        'Property Ownership Proof (Khata Extract / Sale Deed / Latest Property Tax Receipt)',
        'Applicant Identity & Address Proof (Aadhaar / Voter ID)',
        'Approved Building Plan or Occupancy / Tax Assessment Proof',
        'Site Sketch showing proximity to nearest municipal water main line',
      ],
      optionalAlternative: [
        'Tenant application with Registered Lease Agreement & Owner’s written No-Objection Certificate (NOC)',
      ],
      additionalIfApplicable: [
        'Licensed Plumber application endorsement / road-cutting permission (where applicable)',
      ],
      originalsRequired: true,
      originalsNote: 'Originals verified at the Municipal Water Supply counter or during site feasibility inspection.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies.',
      officialVerificationStatus: 'verified_official_guideline',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Book a Water Supply token in KA Municipal Queue (or apply on BWSSB/KUWSDB portal if in Bengaluru/board jurisdiction).',
      officialWebsiteUrl: 'https://www.mrc.gov.in/',
      officialWebsiteLabel: 'Karnataka Municipal Water Supply / MRC',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Engineer site inspection is conducted to estimate connection feasibility and statutory charges.',
      instructions: [
        'For Bengaluru city limits, water connections are handled by BWSSB (bwssb.karnataka.gov.in); for other Karnataka cities, book through your Municipal Corporation.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka DMA & KUWSDB Water Supply Guidelines',
      sourceUrl: 'https://www.mrc.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
    municipalServiceKeywords: ['water', 'tap', 'connection'],
  },
  {
    id: 'other-electricity-connection',
    category: 'other',
    serviceNameEn: 'Electricity Connection (New / Load Change / Name Transfer)',
    serviceNameKn: 'ವಿದ್ಯುತ್ ಸಂಪರ್ಕ (BESCOM / BESCOM / HESCOM / MESCOM / GESCOM / CESC)',
    scope: 'karnataka_state',
    whereToGo: {
      officeCentreName: 'Concerned Karnataka Electricity Supply Company Sub-Division Office (BESCOM / MESCOM / HESCOM / GESCOM / CESC)',
      departmentOrOrganisation: 'Energy Department, Government of Karnataka (Regional ESCOM)',
      centreType: 'ESCOM Sub-Division Office / Online Portal',
      officeAddressGuidance:
        'Apply online on your regional ESCOM portal (BESCOM, MESCOM, HESCOM, GESCOM, or CESC Mysuru depending on your Karnataka district) or visit the local Sub-Division Office.',
      contactInfo: 'Karnataka 24x7 Electricity Helpline: 1912',
      centreLocatorUrl: 'https://bescom.karnataka.gov.in/',
      centreLocatorLabel: 'BESCOM / Karnataka Energy Portal',
    },
    documents: {
      required: [
        'Applicant Photo Identity Proof (Aadhaar / Voter ID / PAN / Passport)',
        'Proof of Property Ownership or Legal Occupancy (Sale Deed / Khata Extract / Tax Paid Receipt / Rent Agreement with Owner NOC)',
        'Wiring Completion & Test Report from a Licensed Electrical Contractor (for new connections)',
      ],
      optionalAlternative: [
        'Online application through your regional ESCOM consumer portal (e.g., BESCOM Mithra / HESCOM / MESCOM / GESCOM / CESC)',
      ],
      additionalIfApplicable: [
        'Latest paid electricity bill & Death/Sale Deed for Name Transfer (RR Number transfer)',
        'Indemnity Bond / Approved Building Plan / Transformer sanction for high-load or multi-storey connections',
      ],
      originalsRequired: true,
      originalsNote: 'Originals verified during ESCOM sub-division scrutiny and site inspection.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies or PDF uploads on ESCOM portal.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Portal URLs and sanction checklists vary across Karnataka’s 5 ESCOMs (BESCOM, MESCOM, HESCOM, GESCOM, CESC). Verify on your district’s ESCOM portal.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Available online on your district’s regional Karnataka ESCOM portal.',
      officialWebsiteUrl: 'https://bescom.karnataka.gov.in/',
      officialWebsiteLabel: 'Karnataka ESCOM Online Services (BESCOM Reference)',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Field inspection by ESCOM Assistant Engineer is required before meter installation.',
      instructions: [
        'Check which ESCOM serves your district (e.g., BESCOM for Bengaluru/Davangere/Tumakuru, MESCOM for Mangaluru/Udupi/Shivamogga, HESCOM for Hubballi-Dharwad/Belagavi, GESCOM for Kalaburagi/Ballari, CESC for Mysuru).',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka Energy Department / ESCOM Consumer Guidelines (Helpline 1912)',
      sourceUrl: 'https://bescom.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-pension-application',
    category: 'other',
    serviceNameEn: 'Social Security Pension Application (Old Age / Widow / Disability)',
    serviceNameKn: 'ಸಾಮಾಜಿಕ ಭದ್ರತಾ ಪಿಂಚಣಿ ಅರ್ಜಿ (ಸಂಧ್ಯಾ ಸುರಕ್ಷಾ / ವಿಧವಾ / ಅಂಗವಿಕಲ)',
    scope: 'karnataka_state',
    whereToGo: {
      officeCentreName: 'Directorate of Social Security & Pensions (Nadakacheri / Seva Sindhu / GramaOne / KarnatakaOne)',
      departmentOrOrganisation: 'Revenue / Social Welfare & Pensions Department, Government of Karnataka',
      centreType: 'Nadakacheri / Taluk Tahsildar Office / Seva Sindhu Portal',
      officeAddressGuidance:
        'Apply online via Seva Sindhu / Nadakacheri or visit your Hobli Nadakacheri, GramaOne, or KarnatakaOne centre.',
      contactInfo: 'Karnataka Social Security & Pensions Helpline: Refer Seva Sindhu / Nadakacheri portal',
      centreLocatorUrl: 'https://sevasindhu.karnataka.gov.in/',
      centreLocatorLabel: 'Karnataka Seva Sindhu Official Portal',
    },
    documents: {
      required: [
        'Applicant Identity & Age Proof (Aadhaar / Voter ID / Birth or Age Certificate)',
        'Residence Proof in Karnataka & Income Certificate (within scheme threshold)',
        'Aadhaar-seeded Bank / Post Office Account details (passbook front page) for DBT pension credit',
        'Passport-size colour photograph',
      ],
      optionalAlternative: [
        'Sandhya Suraksha / Indira Gandhi National Old Age Pension / Manaswini / Mythri depending on beneficiary eligibility',
      ],
      additionalIfApplicable: [
        'Spouse’s Death Certificate (for Widow Pension)',
        'UDID / Government Medical Board Disability Certificate (for Physically Challenged / Disability Pension)',
      ],
      originalsRequired: true,
      originalsNote: 'Originals verified at Nadakacheri / GramaOne / KarnatakaOne or during Revenue verification.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Age, income ceiling, and scheme-specific documents vary across Karnataka pension schemes. Verify exact eligibility on Seva Sindhu before applying.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Online submission available on Karnataka Seva Sindhu and Nadakacheri portals.',
      officialWebsiteUrl: 'https://sevasindhu.karnataka.gov.in/',
      officialWebsiteLabel: 'Apply via Seva Sindhu Karnataka',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Online filing available; Revenue Inspector verifies eligibility before sanction.',
      instructions: [
        'Ensure your bank account is active and NPCI DBT-seeded to receive monthly pension without failure.',
      ],
    },
    sourceInfo: {
      sourceName: 'Directorate of Social Security & Pensions / Seva Sindhu, Karnataka',
      sourceUrl: 'https://sevasindhu.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-labour-card',
    category: 'other',
    serviceNameEn: 'Labour Card Registration (Construction / Unorganised Workers)',
    serviceNameKn: 'ಕಾರ್ಮಿಕ ಕಾರ್ಡ್ ನೋಂದಣಿ',
    scope: 'karnataka_state',
    whereToGo: {
      officeCentreName: 'Karnataka Building & Other Construction Workers Welfare Board (KBOCWWB) / Labour Department Office / Seva Sindhu / e-Shram',
      departmentOrOrganisation: 'Department of Labour, Government of Karnataka & Ministry of Labour (e-Shram)',
      centreType: 'District Labour Office / Seva Sindhu / GramaOne / KarnatakaOne',
      officeAddressGuidance:
        'Apply online via Karnataka Labour / Seva Sindhu portal (for KBOCWWB Construction Worker Card) or e-Shram portal (for Unorganised Workers), or visit your District Labour Office.',
      contactInfo: 'Karnataka Labour Helpline: 155214 (verify active helpline on karmika.karnataka.gov.in)',
      centreLocatorUrl: 'https://karbwwb.karnataka.gov.in/',
      centreLocatorLabel: 'Karnataka Construction Workers Welfare Board Portal',
    },
    documents: {
      required: [
        'Identity & Age Proof (Aadhaar / Voter ID / Ration Card — age typically 18–60 years)',
        'Active Bank Account Passbook (Aadhaar-seeded for welfare DBT)',
        'Recent passport-size photograph & active mobile number',
      ],
      optionalAlternative: [
        'National e-Shram Card registration online at eshram.gov.in for unorganised sector workers',
      ],
      additionalIfApplicable: [
        '90-Day Employment / Work Certificate from Employer, Contractor, or Authorised Labour Inspector (mandatory for KBOCWWB Construction Worker Card)',
        'Ration Card / Family details for adding nominees/dependents',
      ],
      originalsRequired: true,
      originalsNote: 'Originals verified by Labour Inspector for KBOCWWB registration.',
      photocopiesRequired: true,
      photocopiesNote: 'Self-attested copies or scanned uploads via Seva Sindhu.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'KBOCWWB Construction Labour Card and Central e-Shram Card have separate eligibility and employment verification rules.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Available online via Seva Sindhu / KBOCWWB portal (Karnataka) and e-Shram portal (National).',
      officialWebsiteUrl: 'https://sevasindhu.karnataka.gov.in/',
      officialWebsiteLabel: 'Seva Sindhu / Karnataka Labour Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Field/office verification by Labour Inspector applies to KBOCWWB construction worker cards.',
      instructions: [
        'Keep your Labour Card renewed annually to remain eligible for maternity, medical, and education assistance.',
      ],
    },
    sourceInfo: {
      sourceName: 'Karnataka Labour Department (KBOCWWB) & e-Shram Portal',
      sourceUrl: 'https://karbwwb.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-health-insurance',
    category: 'other',
    serviceNameEn: 'Government Health Insurance Scheme Assistance (AB-ArK / Ayushman Bharat)',
    serviceNameKn: 'ಆಯುಷ್ಮಾನ್ ಭಾರತ್ – ಆರೋಗ್ಯ ಕರ್ನಾಟಕ (AB-ArK) ಕಾರ್ಡ್',
    scope: 'karnataka_state',
    whereToGo: {
      officeCentreName: 'Arogya Mitra Helpdesk (Government / Empanelled Hospital) / GramaOne / KarnatakaOne / BangaloreOne / AB-ArK Portal',
      departmentOrOrganisation: 'Suvarna Arogya Suraksha Trust (SAST), Health & Family Welfare Department, Karnataka & NHA',
      centreType: 'Arogya Mitra Kiosk / Authorised Health Scheme Centre',
      officeAddressGuidance:
        'Visit the Arogya Mitra desk at any Government Hospital or empanelled hospital, or authorised GramaOne / KarnatakaOne centre, or check eligibility on the official NHA Beneficiary Portal.',
      contactInfo: 'Arogya Sahayavani (Karnataka Health Helpline): 104 · National PM-JAY Helpline: 14555',
      centreLocatorUrl: 'https://arogya.karnataka.gov.in/',
      centreLocatorLabel: 'Suvarna Arogya Suraksha Trust (AB-ArK), Karnataka',
    },
    documents: {
      required: [
        'Aadhaar Card (for e-KYC verification)',
        'Karnataka Ration Card (BPL / APL) for family & entitlement verification',
        'Active mobile number for OTP authentication',
      ],
      optionalAlternative: [
        'Check eligibility & generate Ayushman Card online on beneficiary.nha.gov.in',
      ],
      additionalIfApplicable: [
        'Referral slip from Government Hospital for secondary/tertiary treatment at private empanelled hospitals under AB-ArK norms',
      ],
      originalsRequired: true,
      originalsNote: 'Original Aadhaar and Ration Card are required for biometric/OTP e-KYC at Arogya Mitra or GramaOne.',
      photocopiesRequired: false,
      photocopiesNote: 'Verification is digital e-KYC based; keep 1 copy for hospital admission records if requested.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Coverage benefits differ between BPL (cashless up to scheme limit) and APL (co-payment share) categories. Confirm latest rules on arogya.karnataka.gov.in.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Eligibility check and e-KYC card download available on NHA Beneficiary Portal and AB-ArK centres.',
      officialWebsiteUrl: 'https://beneficiary.nha.gov.in/',
      officialWebsiteLabel: 'NHA Official Ayushman Beneficiary Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Available online via OTP/face auth, or in person at Arogya Mitra / GramaOne / KarnatakaOne desks.',
      instructions: [
        'Never pay unauthorised charges for Ayushman / AB-ArK verification beyond notified nominal card-printing fees at citizen centres.',
      ],
    },
    sourceInfo: {
      sourceName: 'Suvarna Arogya Suraksha Trust (Karnataka) & National Health Authority',
      sourceUrl: 'https://arogya.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-agriculture-scheme',
    category: 'other',
    serviceNameEn: 'Agricultural Scheme Assistance (FRUITS ID / PM-KISAN / Subsidies)',
    serviceNameKn: 'ಕೃಷಿ ಯೋಜನೆ ಸಹಾಯ (FRUITS ಐಡಿ / PM-KISAN / ಸಬ್ಸಿಡಿ)',
    scope: 'karnataka_state',
    whereToGo: {
      officeCentreName: 'Raitha Samparka Kendra (RSK) / Hobli Agriculture Office / Karnataka FRUITS Portal',
      departmentOrOrganisation: 'Department of Agriculture, Government of Karnataka & Ministry of Agriculture (PM-KISAN)',
      centreType: 'Raitha Samparka Kendra (RSK) / Online Farmer Portal',
      officeAddressGuidance:
        'Visit your Hobli-level Raitha Samparka Kendra (RSK) or Assistant Director of Agriculture office in your Taluk, or register/check status on Karnataka FRUITS / Raitha Mitra portal.',
      contactInfo: 'Kisan Call Centre: 1800-180-1551 · Refer raitamitra.karnataka.gov.in for local RSK contacts',
      centreLocatorUrl: 'https://fruits.karnataka.gov.in/',
      centreLocatorLabel: 'Karnataka FRUITS Farmer Registration Portal',
    },
    documents: {
      required: [
        'Farmer Identity Proof (Aadhaar Card for e-KYC)',
        'Latest Land Record – RTC / Pahani (Record of Rights) in farmer’s name',
        'Aadhaar-seeded Bank Passbook (for DBT subsidy/PM-KISAN transfer)',
        'Passport-size photograph & mobile number',
      ],
      optionalAlternative: [
        'Existing Karnataka FRUITS FID (Farmer ID) can be reused across state agriculture, horticulture, and crop insurance schemes',
      ],
      additionalIfApplicable: [
        'Caste Certificate (RD Number) for SC/ST special subsidy categories',
        'Crop Survey / Pahani details & premium receipt for Fasal Bima (Crop Insurance)',
      ],
      originalsRequired: true,
      originalsNote: 'Originals verified at Raitha Samparka Kendra (RSK) during FRUITS registration.',
      photocopiesRequired: true,
      photocopiesNote: '1 set of self-attested copies of RTC, passbook front page, and ID.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Subsidy rates, deadlines, and required enclosures differ by scheme (PM-KISAN, Krishi Bhagya, Farm Mechanisation, Crop Insurance).',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'FRUITS Farmer ID registration and PM-KISAN status/e-KYC are available online and at RSK centres.',
      officialWebsiteUrl: 'https://fruits.karnataka.gov.in/',
      officialWebsiteLabel: 'Karnataka FRUITS Official Portal',
      inPersonVisitRequired: 'optional',
      inPersonSummary: 'Visit your Hobli Raitha Samparka Kendra (RSK) for scheme-specific subsidy approvals and seed/equipment distribution.',
      instructions: [
        'Obtain your Karnataka FRUITS FID first — it streamlines applications for state agricultural schemes and MSP procurement.',
      ],
    },
    sourceInfo: {
      sourceName: 'Department of Agriculture, Govt. of Karnataka (FRUITS & Raitha Mitra)',
      sourceUrl: 'https://raitamitra.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
  {
    id: 'other-scholarship-application',
    category: 'other',
    serviceNameEn: 'Scholarship Application (Karnataka SSP / National Scholarship Portal)',
    serviceNameKn: 'ವಿದ್ಯಾರ್ಥಿವೇತನ ಅರ್ಜಿ (ಕರ್ನಾಟಕ SSP / NSP)',
    scope: 'karnataka_state',
    whereToGo: {
      officeCentreName: 'Karnataka State Scholarship Portal (SSP) / National Scholarship Portal (NSP) / College Nodal Officer & Welfare Office',
      departmentOrOrganisation: 'Education / Social Welfare / Backward Classes / Minority / Tribal Welfare Departments, Karnataka',
      centreType: 'Online Scholarship Portal & Institution Nodal Desk',
      officeAddressGuidance:
        'Apply online via Karnataka State Scholarship Portal (SSP) or National Scholarship Portal (NSP), then verify e-Attestation/institutional approval with your school/college Nodal Officer.',
      contactInfo: 'Karnataka SSP Helpdesk: Refer ssp.postmatric.karnataka.gov.in for active helpline & department emails',
      centreLocatorUrl: 'https://ssp.postmatric.karnataka.gov.in/',
      centreLocatorLabel: 'Karnataka State Scholarship Portal (SSP)',
    },
    documents: {
      required: [
        'Student Identity Proof (Aadhaar for e-KYC) & SATS ID / College Registration Number',
        'Valid Caste & Income Certificate (with Karnataka Nadakacheri RD Number, as applicable)',
        'Previous Year Marks Card / Promotion Certificate & Current Year Fee Receipt',
        'Aadhaar-seeded Bank Account (NPCI DBT mapped) in student’s name',
      ],
      optionalAlternative: [
        'National Scholarship Portal (scholarships.gov.in) for Central Government merit/means scholarships',
      ],
      additionalIfApplicable: [
        'Hostel admission proof (for hosteller scholarship rates) or Karnataka e-Attestation document ID',
        'Disability Certificate (UDID) or Parent’s Labour Card (for specialised scholarships)',
      ],
      originalsRequired: true,
      originalsNote: 'Originals may be inspected by your school/college Nodal Officer or Taluk Welfare Officer for e-Attestation.',
      photocopiesRequired: true,
      photocopiesNote: 'Submit printed acknowledgement & copies only if requested by your educational institution.',
      officialVerificationStatus: 'varies_by_institution',
      verificationNote: 'Eligibility, income limits, deadlines, and e-Attestation requirements differ across Pre-Matric, Post-Matric, Central, and Department scholarships.',
    },
    applicationInfo: {
      onlineAvailable: 'yes',
      onlineSummary: 'Fully online via Karnataka SSP (Pre-Matric & Post-Matric) or National Scholarship Portal (NSP).',
      officialWebsiteUrl: 'https://ssp.postmatric.karnataka.gov.in/',
      officialWebsiteLabel: 'Karnataka State Scholarship Portal (SSP)',
      inPersonVisitRequired: 'no',
      inPersonSummary: 'Online filing; institution verification is completed digitally by your school/college Nodal Officer.',
      instructions: [
        'Ensure your RD Number (Caste/Income) and Aadhaar-NPCI Bank Seeding are active before submitting on SSP.',
        'Check official application deadlines for your specific department and academic year.',
      ],
    },
    sourceInfo: {
      sourceName: 'State Scholarship Portal (SSP), Government of Karnataka',
      sourceUrl: 'https://ssp.postmatric.karnataka.gov.in/',
      lastVerifiedDate: LAST_VERIFIED,
    },
  },
];
