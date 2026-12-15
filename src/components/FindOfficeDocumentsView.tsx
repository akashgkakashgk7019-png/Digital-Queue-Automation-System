import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CalendarCheck2,
  CalendarPlus,
  Car,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FileText,
  Fingerprint,
  Globe,
  HeartHandshake,
  Home,
  Info,
  Landmark,
  MapPin,
  Navigation,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Square,
  UserCheck,
  Users,
  Vote,
  X,
  Zap,
} from 'lucide-react';
import {
  CITIZEN_SERVICE_DIRECTORY,
  type AuthorityScope,
  type ServiceDirectoryEntry,
} from '../data/citizenServiceDirectory.ts';
import { localizedName, tr } from '../i18n/translations.ts';
import { useDraftState } from '../lib/useNavigationHistory.ts';
import type { AuthUser, LangCode, MunicipalOffice, MunicipalService, ReferenceData } from '../types/index.ts';
import {
  SearchableLocationSelect,
  buildLocationSearchText,
} from './SearchableLocationSelect.tsx';

interface FindOfficeDocumentsViewProps {
  lang: LangCode;
  user: AuthUser | null;
  referenceData: ReferenceData | null;
  onBookMunicipalService: (serviceId?: number, office?: MunicipalOffice) => void;
  onViewMunicipalOfficeOnMap: (office: MunicipalOffice) => void;
  stepBackRef?: React.MutableRefObject<(() => boolean) | null>;
  onSubStepChange?: (label: string | null) => void;
}

type ViewMode = 'centres' | 'centre_detail' | 'service_detail';

type CentreGroupId =
  | 'aadhaar_kendra'
  | 'banking_services'
  | 'pan_services'
  | 'passport_kendra'
  | 'voter_office'
  | 'ration_services'
  | 'municipal_office'
  | 'nadakacheri_revenue'
  | 'rto_services'
  | 'escom_office'
  | 'welfare_centres';

interface CentreGroupDefinition {
  id: CentreGroupId;
  nameEn: string;
  nameKn: string;
  authorityLabelEn: string;
  authorityLabelKn: string;
  summaryEn: string;
  summaryKn: string;
  centreAvailabilityNoteEn: string;
  centreAvailabilityNoteKn: string;
  scope: AuthorityScope;
  serviceIds: string[];
  icon: React.ReactNode;
}

const CHECKLIST_STORAGE_KEY = 'ka_citizen_doc_checklist_v1';
const PREVISIT_STORAGE_KEY = 'ka_citizen_previsit_checks_v1';

/**
 * STRICT ONE CENTRE = ONE OPTION MAPPING
 * Every one of the 56 services in CITIZEN_SERVICE_DIRECTORY belongs to exactly ONE common service centre group.
 */
const CENTRE_GROUP_DEFINITIONS: CentreGroupDefinition[] = [
  {
    id: 'aadhaar_kendra',
    nameEn: 'Aadhaar Seva Kendra',
    nameKn: 'ಆಧಾರ್ ಸೇವಾ ಕೇಂದ್ರ',
    authorityLabelEn: 'UIDAI · Central Government',
    authorityLabelKn: 'UIDAI · ಕೇಂದ್ರ ಸರ್ಕಾರ',
    summaryEn: 'New enrolment, address, name, date of birth, mobile, biometric, PVC card & document update.',
    summaryKn: 'ಹೊಸ ನೋಂದಣಿ, ವಿಳಾಸ, ಹೆಸರು, ಜನ್ಮ ದಿನಾಂಕ, ಮೊಬೈಲ್, ಬಯೋಮೆಟ್ರಿಕ್, PVC ಕಾರ್ಡ್ ಮತ್ತು ದಾಖಲೆ ನವೀಕರಣ.',
    centreAvailabilityNoteEn:
      'Note: Some Aadhaar services can be completed online on myAadhaar, while new enrolment, biometric, and mobile updates require visiting an Aadhaar Seva Kendra or selected authorised Post Office / Bank Aadhaar Centres. Check each service below for exact centre availability.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಕೆಲವು ಆಧಾರ್ ಸೇವೆಗಳನ್ನು myAadhaar ನಲ್ಲಿ ಆನ್‌ಲೈನ್ ಮಾಡಬಹುದು, ಆದರೆ ಹೊಸ ನೋಂದಣಿ, ಬಯೋಮೆಟ್ರಿಕ್ ಮತ್ತು ಮೊಬೈಲ್ ನವೀಕರಣಕ್ಕೆ ಅಧಿಕೃತ ಆಧಾರ್ ಸೇವಾ ಕೇಂದ್ರ, ಆಯ್ದ ಅಂಚೆ ಕಚೇರಿ ಅಥವಾ ಬ್ಯಾಂಕ್ ಕೇಂದ್ರಕ್ಕೆ ಭೇಟಿ ನೀಡಬೇಕು.',
    scope: 'central_government',
    serviceIds: [
      'aadhaar-new-enrolment',
      'aadhaar-address-update',
      'aadhaar-name-correction',
      'aadhaar-dob-correction',
      'aadhaar-mobile-update',
      'aadhaar-biometric-update',
      'aadhaar-pvc-card',
      'aadhaar-document-update',
    ],
    icon: <Fingerprint className="w-6 h-6" />,
  },
  {
    id: 'banking_services',
    nameEn: 'Banking Services',
    nameKn: 'ಬ್ಯಾಂಕಿಂಗ್ ಸೇವೆಗಳು',
    authorityLabelEn: 'Concerned Bank Branch · RBI Guidelines',
    authorityLabelKn: 'ಸಂಬಂಧಿತ ಬ್ಯಾಂಕ್ ಶಾಖೆ · RBI ಮಾರ್ಗಸೂಚಿ',
    summaryEn: 'Savings/current accounts, KYC, address & mobile updates, debit card, passbook, loans & DBT seeding.',
    summaryKn: 'ಉಳಿತಾಯ/ಚಾಲ್ತಿ ಖಾತೆ, KYC, ವಿಳಾಸ/ಮೊಬೈಲ್ ನವೀಕರಣ, ಡೆಬಿಟ್ ಕಾರ್ಡ್, ಪಾಸ್‌ಬುಕ್, ಸಾಲ ಮತ್ತು DBT ಜೋಡಣೆ.',
    centreAvailabilityNoteEn:
      'Note: Banking services are handled by your specific bank’s home branch, authorised branch, or official net/mobile banking app — not all services are available at non-home branches or Customer Service Points (CSPs). Check each service for branch vs online availability.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಬ್ಯಾಂಕಿಂಗ್ ಸೇವೆಗಳನ್ನು ನಿಮ್ಮ ಬ್ಯಾಂಕಿನ ಹೋಮ್ ಶಾಖೆ ಅಥವಾ ಅಧಿಕೃತ ಆನ್‌ಲೈನ್ ಪೋರ್ಟಲ್ ನಿರ್ವಹಿಸುತ್ತದೆ. ಎಲ್ಲಾ ಸೇವೆಗಳು ಪ್ರತಿ ಶಾಖೆಯಲ್ಲಿ ಲಭ್ಯವಿರುವುದಿಲ್ಲ.',
    scope: 'banking_institution',
    serviceIds: [
      'bank-open-savings',
      'bank-open-current',
      'bank-update-kyc',
      'bank-update-address',
      'bank-update-mobile',
      'bank-debit-card',
      'bank-cheque-book',
      'bank-passbook-update',
      'bank-account-statement',
      'bank-account-closure',
      'bank-loan-enquiry',
      'bank-dbt-linking',
    ],
    icon: <Landmark className="w-6 h-6" />,
  },
  {
    id: 'pan_services',
    nameEn: 'PAN Card Services',
    nameKn: 'ಪ್ಯಾನ್ ಕಾರ್ಡ್ ಸೇವೆಗಳು',
    authorityLabelEn: 'Income Tax Department · Protean / UTIITSL',
    authorityLabelKn: 'ಆದಾಯ ತೆರಿಗೆ ಇಲಾಖೆ · Protean / UTIITSL',
    summaryEn: 'New PAN application, corrections/updates, duplicate reprint & PAN status enquiry.',
    summaryKn: 'ಹೊಸ ಪ್ಯಾನ್ ಅರ್ಜಿ, ತಿದ್ದುಪಡಿ/ನವೀಕರಣ, ನಕಲು ಪ್ಯಾನ್ ಮರುಮುದ್ರಣ ಮತ್ತು ಸ್ಥಿತಿ ಪರಿಶೀಲನೆ.',
    centreAvailabilityNoteEn:
      'Note: PAN services are available online via Protean (NSDL), UTIITSL, and Income Tax e-Filing portals, or in person at authorised PAN Facilitation Centres.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಪ್ಯಾನ್ ಸೇವೆಗಳು Protean, UTIITSL ಮತ್ತು ಆದಾಯ ತೆರಿಗೆ ಪೋರ್ಟಲ್‌ಗಳಲ್ಲಿ ಆನ್‌ಲೈನ್ ಅಥವಾ ಅಧಿಕೃತ ಪ್ಯಾನ್ ಸೇವಾ ಕೇಂದ್ರಗಳಲ್ಲಿ ಲಭ್ಯವಿವೆ.',
    scope: 'central_government',
    serviceIds: ['pan-new-application', 'pan-correction', 'pan-duplicate', 'pan-status-enquiry'],
    icon: <CreditCard className="w-6 h-6" />,
  },
  {
    id: 'passport_kendra',
    nameEn: 'Passport Seva Kendra',
    nameKn: 'ಪಾಸ್‌ಪೋರ್ಟ್ ಸೇವಾ ಕೇಂದ್ರ',
    authorityLabelEn: 'Ministry of External Affairs · Passport Seva',
    authorityLabelKn: 'ವಿದೇಶಾಂಗ ಸಚಿವಾಲಯ · ಪಾಸ್‌ಪೋರ್ಟ್ ಸೇವಾ',
    summaryEn: 'New passport, renewal/re-issue, address change & personal detail corrections.',
    summaryKn: 'ಹೊಸ ಪಾಸ್‌ಪೋರ್ಟ್, ನವೀಕರಣ, ವಿಳಾಸ ಬದಲಾವಣೆ ಮತ್ತು ವೈಯಕ್ತಿಕ ವಿವರಗಳ ತಿದ್ದುಪಡಿ.',
    centreAvailabilityNoteEn:
      'Note: All Passport applications start online at Passport Seva, followed by a booked appointment at a Passport Seva Kendra (PSK) or Post Office Passport Seva Kendra (POPSK) where that service is offered.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಎಲ್ಲಾ ಪಾಸ್‌ಪೋರ್ಟ್ ಅರ್ಜಿಗಳನ್ನು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಸಲ್ಲಿಸಿ, ನಂತರ ನಿಗದಿತ ಪಾಸ್‌ಪೋರ್ಟ್ ಸೇವಾ ಕೇಂದ್ರ (PSK) ಅಥವಾ POPSK ಗೆ ಭೇಟಿ ನೀಡಬೇಕು.',
    scope: 'central_government',
    serviceIds: ['passport-new', 'passport-renewal', 'passport-address-change', 'passport-correction'],
    icon: <BookOpen className="w-6 h-6" />,
  },
  {
    id: 'ration_services',
    nameEn: 'Ration Card Services',
    nameKn: 'ಪಡಿತರ ಚೀಟಿ ಸೇವೆಗಳು',
    authorityLabelEn: 'Karnataka Food & Civil Supplies (Ahara)',
    authorityLabelKn: 'ಕರ್ನಾಟಕ ಆಹಾರ ಮತ್ತು ನಾಗರಿಕ ಸರಬರಾಜು ಇಲಾಖೆ (ಆಹಾರ)',
    summaryEn: 'New ration card, add/remove family member, address correction & ration card download.',
    summaryKn: 'ಹೊಸ ಪಡಿತರ ಚೀಟಿ, ಕುಟುಂಬ ಸದಸ್ಯರ ಸೇರ್ಪಡೆ/ತೆಗೆದುಹಾಕುವಿಕೆ, ವಿಳಾಸ ತಿದ್ದುಪಡಿ ಮತ್ತು ಡೌನ್‌ಲೋಡ್.',
    centreAvailabilityNoteEn:
      'Note: Services are provided via the Karnataka Ahara Portal, Taluk Food Office, and authorised Grama One / Karnataka One / Bangalore One centres (subject to active department application windows).',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಸೇವೆಗಳು ಕರ್ನಾಟಕ ಆಹಾರ ಪೋರ್ಟಲ್, ತಾಲೂಕು ಆಹಾರ ಕಚೇರಿ ಹಾಗೂ ಅಧಿಕೃತ ಗ್ರಾಮ ಒನ್ / ಕರ್ನಾಟಕ ಒನ್ / ಬೆಂಗಳೂರು ಒನ್ ಕೇಂದ್ರಗಳಲ್ಲಿ ಲಭ್ಯವಿವೆ.',
    scope: 'karnataka_state',
    serviceIds: [
      'ration-new-card',
      'ration-add-member',
      'ration-remove-member',
      'ration-address-correction',
      'ration-card-download',
    ],
    icon: <Users className="w-6 h-6" />,
  },
  {
    id: 'voter_office',
    nameEn: 'Voter ID / Election Office',
    nameKn: 'ಮತದಾರರ ಗುರುತಿನ ಚೀಟಿ / ಚುನಾವಣಾ ಕಚೇರಿ',
    authorityLabelEn: 'Election Commission of India · CEO Karnataka',
    authorityLabelKn: 'ಭಾರತ ಚುನಾವಣಾ ಆಯೋಗ · CEO ಕರ್ನಾಟಕ',
    summaryEn: 'New voter registration (Form 6), Voter ID correction, address shift & e-EPIC download.',
    summaryKn: 'ಹೊಸ ಮತದಾರರ ನೋಂದಣಿ (ಫಾರ್ಮ್ 6), ತಿದ್ದುಪಡಿ, ವಿಳಾಸ ಬದಲಾವಣೆ ಮತ್ತು e-EPIC ಡೌನ್‌ಲೋಡ್.',
    centreAvailabilityNoteEn:
      'Note: Most Voter ID services can be completed online via Voters’ Service Portal / Voter Helpline App, or assisted by your Booth Level Officer (BLO) / Electoral Registration Officer (ERO).',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಹೆಚ್ಚಿನ ಮತದಾರರ ಸೇವೆಗಳನ್ನು ಆನ್‌ಲೈನ್ ಪೋರ್ಟಲ್ ಅಥವಾ ನಿಮ್ಮ BLO / ERO ಕಚೇರಿ ಮೂಲಕ ಪಡೆಯಬಹುದು.',
    scope: 'central_government',
    serviceIds: [
      'voter-new-registration',
      'voter-correction',
      'voter-address-change',
      'voter-id-download',
    ],
    icon: <Vote className="w-6 h-6" />,
  },
  {
    id: 'municipal_office',
    nameEn: 'Municipal Office Services',
    nameKn: 'ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ ಸೇವೆಗಳು',
    authorityLabelEn: 'Karnataka Municipal Corporations · DMA',
    authorityLabelKn: 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆಗಳು · ಪೌರಾಡಳಿತ ನಿರ್ದೇಶನಾಲಯ',
    summaryEn: 'Birth & death certificates, property tax, e-Khata, trade licence, building permission & water connection.',
    summaryKn: 'ಜನನ ಮತ್ತು ಮರಣ ಪ್ರಮಾಣಪತ್ರ, ಆಸ್ತಿ ತೆರಿಗೆ, ಇ-ಖಾತಾ, ವ್ಯಾಪಾರ ಪರವಾನಗಿ, ಕಟ್ಟಡ ಅನುಮತಿ ಮತ್ತು ನೀರಿನ ಸಂಪರ್ಕ.',
    centreAvailabilityNoteEn:
      'Note: Handled by your local Karnataka Municipal Corporation / CMC / TMC / Town Panchayat (Urban Local Body). You can view verified Municipal Offices, get Google Maps directions, and book a Queue Token directly in this portal.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ನಿಮ್ಮ ಸ್ಥಳೀಯ ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ / ನಗರಸಭೆ / ಪುರಸಭೆ ಕಚೇರಿಯಿಂದ ನಿರ್ವಹಿಸಲಾಗುತ್ತದೆ. ಈ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ನೇರವಾಗಿ ಟೋಕನ್ ಕಾಯ್ದಿರಿಸಬಹುದು.',
    scope: 'karnataka_municipal',
    serviceIds: [
      'other-birth-certificate',
      'other-death-certificate',
      'other-property-tax',
      'other-khata-services',
      'other-trade-licence',
      'other-building-permission',
      'other-water-connection',
    ],
    icon: <Building2 className="w-6 h-6" />,
  },
  {
    id: 'nadakacheri_revenue',
    nameEn: 'Nadakacheri / Revenue Services',
    nameKn: 'ನಾಡಕಚೇರಿ / ಕಂದಾಯ ಇಲಾಖೆ ಸೇವೆಗಳು',
    authorityLabelEn: 'Karnataka Revenue Department · Atalji Janasnehi Kendra',
    authorityLabelKn: 'ಕರ್ನಾಟಕ ಕಂದಾಯ ಇಲಾಖೆ · ಅಟಲ್‌ಜಿ ಜನಸ್ನೇಹಿ ಕೇಂದ್ರ',
    summaryEn: 'Income certificate, caste certificate, residence/domicile certificate & RTC / Pahani land records.',
    summaryKn: 'ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ, ಜಾತಿ ಪ್ರಮಾಣಪತ್ರ, ವಾಸಸ್ಥಳ ಪ್ರಮಾಣಪತ್ರ ಮತ್ತು RTC / ಪಹಣಿ ಭೂ ದಾಖಲೆಗಳು.',
    centreAvailabilityNoteEn:
      'Note: Certificates are processed through Nadakacheri / Atalji Janasnehi Kendra (and online via Nadakacheri / Grama One / Bangalore One), while RTC/Pahani is issued through Bhoomi / Taluk Bhoomi Kiosk.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಪ್ರಮಾಣಪತ್ರಗಳನ್ನು ನಾಡಕಚೇರಿ / ಅಟಲ್‌ಜಿ ಜನಸ್ನೇಹಿ ಕೇಂದ್ರದ ಮೂಲಕ ಹಾಗೂ RTC/ಪಹಣಿಯನ್ನು ಭೂಮಿ ಪೋರ್ಟಲ್ / ತಾಲೂಕು ಭೂಮಿ ಕೇಂದ್ರದ ಮೂಲಕ ಪಡೆಯಬಹುದು.',
    scope: 'karnataka_state',
    serviceIds: [
      'other-income-certificate',
      'other-caste-certificate',
      'other-residence-certificate',
      'other-rtc-pahani',
    ],
    icon: <FileText className="w-6 h-6" />,
  },
  {
    id: 'rto_services',
    nameEn: 'RTO Services',
    nameKn: 'ಆರ್‌ಟಿಒ (ಸಾರಿಗೆ ಇಲಾಖೆ) ಸೇವೆಗಳು',
    authorityLabelEn: 'Karnataka Transport Department · Parivahan',
    authorityLabelKn: 'ಕರ್ನಾಟಕ ಸಾರಿಗೆ ಇಲಾಖೆ · ಪರಿವಾಹನ್',
    summaryEn: 'Driving licence, learner’s licence & vehicle registration (RC) services.',
    summaryKn: 'ಚಾಲನಾ ಪರವಾನಗಿ (DL), ಕಲಿಕಾ ಪರವಾನಗಿ (LL) ಮತ್ತು ವಾಹನ ನೋಂದಣಿ (RC) ಸೇವೆಗಳು.',
    centreAvailabilityNoteEn:
      'Note: Start online via Sarathi / Vahan Parivahan portals. Driving tests and physical vehicle inspections require visiting your jurisdictional RTO / ARTO office.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಸಾರಥಿ / ವಾಹನ ಪರಿವಾಹನ್ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಆನ್‌ಲೈನ್ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ, ಪರೀಕ್ಷೆ ಅಥವಾ ವಾಹನ ಪರಿಶೀಲನೆಗೆ ಸಂಬಂಧಿತ RTO / ARTO ಕಚೇರಿಗೆ ಭೇಟಿ ನೀಡಿ.',
    scope: 'karnataka_state',
    serviceIds: ['other-driving-licence', 'other-vehicle-registration'],
    icon: <Car className="w-6 h-6" />,
  },
  {
    id: 'escom_office',
    nameEn: 'Electricity / ESCOM Office',
    nameKn: 'ವಿದ್ಯುತ್ / ಎಸ್ಕಾಂ (ESCOM) ಕಚೇರಿ',
    authorityLabelEn: 'BESCOM / MESCOM / HESCOM / GESCOM / CESC',
    authorityLabelKn: 'ಬೆಸ್ಕಾಂ / ಮೆಸ್ಕಾಂ / ಹೆಸ್ಕಾಂ / ಜೆಸ್ಕಾಂ / ಸೆಸ್ಕ್',
    summaryEn: 'New electricity connection, load change & meter name transfer via your regional ESCOM.',
    summaryKn: 'ಹೊಸ ವಿದ್ಯುತ್ ಸಂಪರ್ಕ, ಲೋಡ್ ಬದಲಾವಣೆ ಮತ್ತು ಮೀಟರ್ ಹೆಸರು ವರ್ಗಾವಣೆ.',
    centreAvailabilityNoteEn:
      'Note: Apply through the specific ESCOM serving your district (BESCOM, MESCOM, HESCOM, GESCOM, or CESC) online portal or jurisdictional Subdivision Office.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ನಿಮ್ಮ ಜಿಲ್ಲೆಗೆ ಅನ್ವಯಿಸುವ ESCOM ಪೋರ್ಟಲ್ ಅಥವಾ ಉಪವಿಭಾಗ ಕಚೇರಿಯಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ.',
    scope: 'karnataka_state',
    serviceIds: ['other-electricity-connection'],
    icon: <Zap className="w-6 h-6" />,
  },
  {
    id: 'welfare_centres',
    nameEn: 'Welfare, Labour, Health, Agriculture & Scholarship Centres',
    nameKn: 'ಸಮಾಜ ಕಲ್ಯಾಣ, ಕಾರ್ಮಿಕ, ಆರೋಗ್ಯ, ಕೃಷಿ ಮತ್ತು ವಿದ್ಯಾರ್ಥಿವೇತನ ಕೇಂದ್ರಗಳು',
    authorityLabelEn: 'Karnataka State Welfare & Line Departments',
    authorityLabelKn: 'ಕರ್ನಾಟಕ ರಾಜ್ಯ ಕಲ್ಯಾಣ ಮತ್ತು ಸಂಬಂಧಿತ ಇಲಾಖೆಗಳು',
    summaryEn: 'Social security pension, labour card, AB-ArK health card, agriculture schemes & SSP scholarships.',
    summaryKn: 'ಸಾಮಾಜಿಕ ಭದ್ರತಾ ಪಿಂಚಣಿ, ಕಾರ್ಮಿಕ ಕಾರ್ಡ್, ಆರೋಗ್ಯ ಕಾರ್ಡ್, ಕೃಷಿ ಯೋಜನೆಗಳು ಮತ್ತು SSP ವಿದ್ಯಾರ್ಥಿವೇತನ.',
    centreAvailabilityNoteEn:
      'Note: Each welfare scheme is handled by its own Karnataka State Department (Social Security/Nadakacheri, Labour Dept, Health/SAST, Agriculture/Raitha Samparka Kendra, or SSP Education/Welfare). Select a specific service below to see its exact office and portal.',
    centreAvailabilityNoteKn:
      'ಸೂಚನೆ: ಪ್ರತಿಯೊಂದು ಯೋಜನೆಯನ್ನು ಆಯಾ ಕರ್ನಾಟಕ ರಾಜ್ಯ ಇಲಾಖೆ ನಿರ್ವಹಿಸುತ್ತದೆ. ನಿಖರ ಕಚೇರಿ ಮತ್ತು ಪೋರ್ಟಲ್ ತಿಳಿಯಲು ಕೆಳಗಿನ ನಿರ್ದಿಷ್ಟ ಸೇವೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
    scope: 'karnataka_state',
    serviceIds: [
      'other-pension-application',
      'other-labour-card',
      'other-health-insurance',
      'other-agriculture-scheme',
      'other-scholarship-application',
    ],
    icon: <HeartHandshake className="w-6 h-6" />,
  },
];

function loadSavedBooleanMap(storageKey: string): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const safe: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'boolean') safe[k] = v;
      }
      return safe;
    }
    return {};
  } catch {
    return {};
  }
}

function getScopeInfo(scope: AuthorityScope, lang: LangCode) {
  switch (scope) {
    case 'karnataka_municipal':
      return {
        label: tr(lang, 'Karnataka Municipal Office', 'ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿ'),
        plainNote: tr(
          lang,
          'Handled by your local Karnataka Municipal Corporation / Urban Local Body. You can book a queue token directly in this portal.',
          'ನಿಮ್ಮ ಸ್ಥಳೀಯ ಕರ್ನಾಟಕ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಯಿಂದ ನಿರ್ವಹಿಸಲಾಗುತ್ತದೆ. ಈ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ನೇರವಾಗಿ ಟೋಕನ್ ಕಾಯ್ದಿರಿಸಬಹುದು.'
        ),
        accentText: 'text-[#0B2D6B] dark:text-sky-300',
      };
    case 'karnataka_state':
      return {
        label: tr(lang, 'Karnataka State Department', 'ಕರ್ನಾಟಕ ರಾಜ್ಯ ಸರ್ಕಾರದ ಇಲಾಖೆ'),
        plainNote: tr(
          lang,
          'Handled by a Karnataka State Government department (outside the Municipal Office). Follow the official department portal or authorised centre below.',
          'ನಗರ ಪಾಲಿಕೆಯ ಹೊರಗಿನ ಕರ್ನಾಟಕ ರಾಜ್ಯ ಸರ್ಕಾರದ ಇಲಾಖೆಯಿಂದ ನಿರ್ವಹಿಸಲಾಗುತ್ತದೆ. ಕೆಳಗಿನ ಅಧಿಕೃತ ಪೋರ್ಟಲ್ ಅಥವಾ ಕೇಂದ್ರವನ್ನು ಅನುಸರಿಸಿ.'
        ),
        accentText: 'text-emerald-800 dark:text-emerald-300',
      };
    case 'central_government':
      return {
        label: tr(lang, 'Central Government Authority', 'ಕೇಂದ್ರ ಸರ್ಕಾರದ ಪ್ರಾಧಿಕಾರ'),
        plainNote: tr(
          lang,
          'Handled by a Central Government authority (such as UIDAI, Income Tax, Passport Seva, or Election Commission) — not at Municipal counters.',
          'ಕೇಂದ್ರ ಸರ್ಕಾರದ ಪ್ರಾಧಿಕಾರದಿಂದ ನಿರ್ವಹಿಸಲಾಗುತ್ತದೆ — ನಗರ ಪಾಲಿಕೆ ಕೌಂಟರ್‌ಗಳಲ್ಲಿ ಅಲ್ಲ.'
        ),
        accentText: 'text-indigo-800 dark:text-indigo-300',
      };
    case 'banking_institution':
      return {
        label: tr(lang, 'Public / Private Bank (RBI)', 'ಸಾರ್ವಜನಿಕ / ಖಾಸಗಿ ಬ್ಯಾಂಕ್ (RBI)'),
        plainNote: tr(
          lang,
          'Handled directly by your concerned bank branch or official banking portal under RBI rules — not by a Municipal Office.',
          'RBI ನಿಯಮಗಳ ಅಡಿಯಲ್ಲಿ ನಿಮ್ಮ ಸಂಬಂಧಿತ ಬ್ಯಾಂಕ್ ಶಾಖೆ ಅಥವಾ ಅಧಿಕೃತ ಬ್ಯಾಂಕ್ ಪೋರ್ಟಲ್‌ನಿಂದ ನಿರ್ವಹಿಸಲಾಗುತ್ತದೆ.'
        ),
        accentText: 'text-amber-800 dark:text-amber-300',
      };
  }
}

export const FindOfficeDocumentsView: React.FC<FindOfficeDocumentsViewProps> = ({
  lang,
  user,
  referenceData,
  onBookMunicipalService,
  onViewMunicipalOfficeOnMap,
  stepBackRef,
  onSubStepChange,
}) => {
  const [viewMode, setViewMode] = useDraftState<ViewMode>('ka_find_office_view_mode', 'centres');
  const [activeCentreId, setActiveCentreId] = useDraftState<CentreGroupId>('ka_find_office_centre', 'aadhaar_kendra');
  const [selectedServiceId, setSelectedServiceId] = useDraftState<string>(
    'ka_find_office_service',
    CITIZEN_SERVICE_DIRECTORY[0].id
  );
  const [searchQuery, setSearchQuery] = useDraftState<string>('ka_find_office_search', '');
  const [selectedScope, setSelectedScope] = useDraftState<AuthorityScope | 'all'>('ka_find_office_scope', 'all');

  const [selectedDistrictId, setSelectedDistrictId] = useDraftState<string>(
    'ka_find_office_district',
    user?.citizenProfile?.districtId ? String(user.citizenProfile.districtId) : ''
  );
  const [selectedTalukId, setSelectedTalukId] = useDraftState<string>(
    'ka_find_office_taluk',
    user?.citizenProfile?.talukId ? String(user.citizenProfile.talukId) : ''
  );

  const [checkedDocs, setCheckedDocs] = useState<Record<string, boolean>>(() =>
    loadSavedBooleanMap(CHECKLIST_STORAGE_KEY)
  );
  const [preVisitChecks, setPreVisitChecks] = useState<Record<string, boolean>>(() =>
    loadSavedBooleanMap(PREVISIT_STORAGE_KEY)
  );

  const topAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedDistrictId && user?.citizenProfile?.districtId) {
      setSelectedDistrictId(String(user.citizenProfile.districtId));
    }
    if (!selectedTalukId && user?.citizenProfile?.talukId) {
      setSelectedTalukId(String(user.citizenProfile.talukId));
    }
  }, [user?.citizenProfile?.districtId, user?.citizenProfile?.talukId, selectedDistrictId, selectedTalukId]);

  const scrollToModuleTop = () => {
    topAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Map serviceId -> ServiceDirectoryEntry for O(1) lookup
  const serviceById = useMemo(() => {
    const map = new Map<string, ServiceDirectoryEntry>();
    for (const s of CITIZEN_SERVICE_DIRECTORY) {
      map.set(s.id, s);
    }
    return map;
  }, []);

  // Build resolved centre groups with their full ServiceDirectoryEntry[] arrays
  const resolvedCentreGroups = useMemo(() => {
    return CENTRE_GROUP_DEFINITIONS.map((def) => ({
      ...def,
      services: def.serviceIds
        .map((id) => serviceById.get(id))
        .filter((s): s is ServiceDirectoryEntry => Boolean(s)),
    }));
  }, [serviceById]);

  // Search filters inside grouped centres — never breaks the ONE CENTRE = ONE OPTION rule
  const visibleCentreGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return resolvedCentreGroups
      .filter((group) => {
        if (selectedScope !== 'all' && group.scope !== selectedScope) return false;
        return true;
      })
      .map((group) => {
        if (!q) {
          return {
            group,
            matchingServices: group.services,
            isSearchFiltered: false,
          };
        }
        const groupMetaMatch =
          group.nameEn.toLowerCase().includes(q) ||
          group.nameKn.toLowerCase().includes(q) ||
          group.authorityLabelEn.toLowerCase().includes(q) ||
          group.summaryEn.toLowerCase().includes(q);

        const matchingServices = group.services.filter((entry) => {
          const text = [
            entry.serviceNameEn,
            entry.serviceNameKn,
            entry.whereToGo.officeCentreName,
            entry.whereToGo.departmentOrOrganisation,
            entry.whereToGo.centreType,
            ...entry.documents.required,
            ...entry.documents.optionalAlternative,
            ...entry.documents.additionalIfApplicable,
          ]
            .join(' ')
            .toLowerCase();
          return text.includes(q);
        });

        if (matchingServices.length > 0) {
          return { group, matchingServices, isSearchFiltered: true };
        }
        if (groupMetaMatch) {
          return { group, matchingServices: group.services, isSearchFiltered: true };
        }
        return null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [resolvedCentreGroups, searchQuery, selectedScope]);

  const activeCentre = useMemo(() => {
    return (
      resolvedCentreGroups.find((g) => g.id === activeCentreId) || resolvedCentreGroups[0]
    );
  }, [resolvedCentreGroups, activeCentreId]);

  const activeService = useMemo(() => {
    return serviceById.get(selectedServiceId) || activeCentre.services[0] || CITIZEN_SERVICE_DIRECTORY[0];
  }, [serviceById, selectedServiceId, activeCentre]);

  const districts = referenceData?.districts || [];
  const taluksForDistrict = useMemo(() => {
    if (!selectedDistrictId) return referenceData?.taluks || [];
    return (referenceData?.taluks || []).filter((tl) => String(tl.districtId) === selectedDistrictId);
  }, [referenceData?.taluks, selectedDistrictId]);

  const selectedDistrict = useMemo(
    () => districts.find((d) => String(d.id) === selectedDistrictId) || null,
    [districts, selectedDistrictId]
  );

  const selectedTaluk = useMemo(
    () => (referenceData?.taluks || []).find((tl) => String(tl.id) === selectedTalukId) || null,
    [referenceData?.taluks, selectedTalukId]
  );

  const openCentre = (centreId: CentreGroupId) => {
    setActiveCentreId(centreId);
    setViewMode('centre_detail');
    scrollToModuleTop();
  };

  const openServiceFromCentre = (centreId: CentreGroupId, serviceId: string) => {
    setActiveCentreId(centreId);
    setSelectedServiceId(serviceId);
    setViewMode('service_detail');
    scrollToModuleTop();
  };

  const goAllCentres = () => {
    setViewMode('centres');
    scrollToModuleTop();
  };

  // Register step-back handler so dashboard top Back bar steps through service_detail -> centre_detail -> centres
  useEffect(() => {
    if (stepBackRef) {
      stepBackRef.current = () => {
        if (viewMode === 'service_detail') {
          setViewMode('centre_detail');
          scrollToModuleTop();
          return true;
        }
        if (viewMode === 'centre_detail') {
          setViewMode('centres');
          scrollToModuleTop();
          return true;
        }
        return false;
      };
    }
    if (onSubStepChange) {
      if (viewMode === 'service_detail') {
        onSubStepChange(lang === 'kn' ? activeService.serviceNameKn : activeService.serviceNameEn);
      } else if (viewMode === 'centre_detail') {
        onSubStepChange(lang === 'kn' ? activeCentre.nameKn : activeCentre.nameEn);
      } else {
        onSubStepChange(null);
      }
    }
    return () => {
      if (stepBackRef) stepBackRef.current = null;
      if (onSubStepChange) onSubStepChange(null);
    };
  }, [viewMode, activeCentre, activeService, lang, stepBackRef, onSubStepChange, setViewMode]);

  // Match verified Karnataka Municipal Offices from PostgreSQL ONLY for karnataka_municipal services
  const matchedMunicipalOffices = useMemo(() => {
    if (activeService.scope !== 'karnataka_municipal') {
      return { offices: [] as MunicipalOffice[], matchLevel: 'none' as 'taluk' | 'district' | 'state' | 'none' };
    }
    const allActive = (referenceData?.offices || []).filter((o) => o.isActive);
    if (selectedTalukId) {
      const byTaluk = allActive.filter((o) => String(o.talukId) === selectedTalukId);
      if (byTaluk.length > 0) return { offices: byTaluk, matchLevel: 'taluk' as const };
    }
    if (selectedDistrictId) {
      const byDistrict = allActive.filter((o) => String(o.districtId) === selectedDistrictId);
      if (byDistrict.length > 0) return { offices: byDistrict, matchLevel: 'district' as const };
    }
    return { offices: allActive.slice(0, 6), matchLevel: 'state' as const };
  }, [activeService, referenceData?.offices, selectedDistrictId, selectedTalukId]);

  // Match live PostgreSQL municipal service for direct token booking & DB document merge
  const matchedLiveMunicipalService: MunicipalService | null = useMemo(() => {
    if (activeService.scope !== 'karnataka_municipal' || !activeService.municipalServiceKeywords?.length) {
      return null;
    }
    const liveServices = (referenceData?.services || []).filter((s) => s.isActive);
    for (const kw of activeService.municipalServiceKeywords) {
      const lowerKw = kw.toLowerCase();
      const match = liveServices.find(
        (s) =>
          s.nameEn.toLowerCase().includes(lowerKw) ||
          s.code.toLowerCase().includes(lowerKw) ||
          s.descriptionEn.toLowerCase().includes(lowerKw)
      );
      if (match) return match;
    }
    return null;
  }, [activeService, referenceData?.services]);

  // Unified interactive 3-section document checklist for activeService
  const checklistSections = useMemo(() => {
    const requiredItems = activeService.documents.required.map((doc, idx) => ({
      key: `${activeService.id}:req:${idx}`,
      label: doc,
      isLivePortalDoc: false,
    }));
    const optionalItems = activeService.documents.optionalAlternative.map((doc, idx) => ({
      key: `${activeService.id}:opt:${idx}`,
      label: doc,
      isLivePortalDoc: false,
    }));
    const additionalItems = activeService.documents.additionalIfApplicable.map((doc, idx) => ({
      key: `${activeService.id}:add:${idx}`,
      label: doc,
      isLivePortalDoc: false,
    }));

    if (matchedLiveMunicipalService?.documents?.length) {
      const existingLower = new Set(
        [...requiredItems, ...optionalItems, ...additionalItems].map((i) => i.label.toLowerCase())
      );
      for (const dbDoc of matchedLiveMunicipalService.documents) {
        const displayName = lang === 'kn' && dbDoc.documentNameKn ? dbDoc.documentNameKn : dbDoc.documentNameEn;
        if (!existingLower.has(displayName.toLowerCase())) {
          const item = {
            key: `${activeService.id}:db:${dbDoc.id}`,
            label: dbDoc.notes ? `${displayName} — ${dbDoc.notes}` : displayName,
            isLivePortalDoc: true,
          };
          if (dbDoc.isMandatory) {
            requiredItems.push(item);
          } else {
            optionalItems.push(item);
          }
        }
      }
    }

    return {
      required: requiredItems,
      optional: optionalItems,
      additional: additionalItems,
    };
  }, [activeService, matchedLiveMunicipalService, lang]);

  const checklistProgress = useMemo(() => {
    const allItems = [
      ...checklistSections.required,
      ...checklistSections.optional,
      ...checklistSections.additional,
    ];
    const reqTotal = checklistSections.required.length;
    const reqChecked = checklistSections.required.filter((i) => checkedDocs[i.key]).length;
    const total = allItems.length;
    const checked = allItems.filter((i) => checkedDocs[i.key]).length;
    return { reqTotal, reqChecked, total, checked };
  }, [checklistSections, checkedDocs]);

  const toggleDocTick = (key: string) => {
    setCheckedDocs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const resetActiveChecklist = () => {
    setCheckedDocs((prev) => {
      const next = { ...prev };
      const prefix = `${activeService.id}:`;
      for (const key of Object.keys(next)) {
        if (key.startsWith(prefix)) delete next[key];
      }
      try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const togglePreVisitCheck = (suffix: string) => {
    const key = `${activeService.id}:${suffix}`;
    setPreVisitChecks((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(PREVISIT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Clear step-by-step instructions for activeService
  const stepByStepGuide = useMemo(() => {
    const steps: string[] = [];
    if (activeService.applicationInfo.onlineAvailable === 'yes') {
      steps.push(
        tr(
          lang,
          `Open the official portal (${activeService.applicationInfo.officialWebsiteLabel}) and start your online application.`,
          `ಅಧಿಕೃತ ಪೋರ್ಟಲ್ (${activeService.applicationInfo.officialWebsiteLabel}) ತೆರೆಯಿರಿ ಮತ್ತು ಆನ್‌ಲೈನ್ ಅರ್ಜಿ ಪ್ರಾರಂಭಿಸಿ.`
        )
      );
    } else if (activeService.applicationInfo.onlineAvailable === 'partial') {
      steps.push(
        tr(
          lang,
          `Start online or book an appointment via ${activeService.applicationInfo.officialWebsiteLabel} before visiting the centre.`,
          `ಕೇಂದ್ರಕ್ಕೆ ಭೇಟಿ ನೀಡುವ ಮೊದಲು ${activeService.applicationInfo.officialWebsiteLabel} ಮೂಲಕ ಆನ್‌ಲೈನ್ ನೋಂದಣಿ ಅಥವಾ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಪಡೆಯಿರಿ.`
        )
      );
    } else {
      steps.push(
        tr(
          lang,
          `Visit ${activeService.whereToGo.officeCentreName} in person with your prepared documents.`,
          `ಸಿದ್ಧಪಡಿಸಿದ ದಾಖಲೆಗಳೊಂದಿಗೆ ${activeService.whereToGo.officeCentreName} ಗೆ ಖುದ್ದಾಗಿ ಭೇಟಿ ನೀಡಿ.`
        )
      );
    }

    steps.push(
      activeService.documents.originalsRequired
        ? tr(
            lang,
            'Keep your original documents ready for officer verification, along with photocopies if required.',
            'ಅಧಿಕಾರಿ ಪರಿಶೀಲನೆಗಾಗಿ ನಿಮ್ಮ ಮೂಲ ದಾಖಲೆಗಳನ್ನು ಮತ್ತು ಅಗತ್ಯವಿದ್ದರೆ ಪ್ರತಿಗಳನ್ನು ಸಿದ್ಧವಾಗಿಟ್ಟುಕೊಳ್ಳಿ.'
          )
        : tr(
            lang,
            'Keep clear digital copies or reference numbers of your required documents ready to upload or enter.',
            'ನಿಮ್ಮ ಅಗತ್ಯ ದಾಖಲೆಗಳ ಸ್ಪಷ್ಟ ಡಿಜಿಟಲ್ ಪ್ರತಿಗಳು ಅಥವಾ ಉಲ್ಲೇಖ ಸಂಖ್ಯೆಗಳನ್ನು ಸಿದ್ಧವಾಗಿಟ್ಟುಕೊಳ್ಳಿ.'
          )
    );

    if (activeService.scope === 'karnataka_municipal') {
      steps.push(
        tr(
          lang,
          'Book a Municipal Queue Token in this portal for your verified Municipal Office to reduce waiting time.',
          'ಕಾಯುವ ಸಮಯವನ್ನು ಕಡಿಮೆ ಮಾಡಲು ಈ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ನಿಮ್ಮ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗೆ ಟೋಕನ್ ಕಾಯ್ದಿರಿಸಿ.'
        )
      );
    } else if (activeService.applicationInfo.inPersonVisitRequired === 'yes') {
      steps.push(
        tr(
          lang,
          'Complete biometric / in-person verification at the authorised centre and collect your acknowledgement slip.',
          'ಅಧಿಕೃತ ಕೇಂದ್ರದಲ್ಲಿ ಖುದ್ದಾಗಿ / ಬಯೋಮೆಟ್ರಿಕ್ ಪರಿಶೀಲನೆ ಪೂರ್ಣಗೊಳಿಸಿ ಮತ್ತು ಸ್ವೀಕೃತಿ ರಸೀದಿ ಪಡೆಯಿರಿ.'
        )
      );
    } else {
      steps.push(
        tr(
          lang,
          'Submit your request on the official portal and save your application / acknowledgement number to track status.',
          'ಅಧಿಕೃತ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ಅರ್ಜಿ ಸಲ್ಲಿಸಿ ಮತ್ತು ಸ್ಥಿತಿ ಪರಿಶೀಲಿಸಲು ಅರ್ಜಿ ಸಂಖ್ಯೆಯನ್ನು ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿಸಿ.'
        )
      );
    }

    return steps;
  }, [activeService, lang]);

  const renderLocationPicker = (onDarkHero = false) => (
    <div
      className={`flex flex-wrap items-center gap-2 ${
        onDarkHero ? 'bg-white/10 border border-white/20 rounded-xl px-3.5 py-2' : ''
      }`}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium shrink-0">
        <MapPin className={`w-4 h-4 ${onDarkHero ? 'text-[#F6D365]' : 'text-[#1557B0] dark:text-sky-400'}`} />
        <span className={onDarkHero ? 'text-blue-100' : 'text-slate-600 dark:text-slate-300'}>
          {tr(lang, 'Your Location:', 'ನಿಮ್ಮ ಸ್ಥಳ:')}
        </span>
      </div>
      <SearchableLocationSelect
        kind="district"
        lang={lang}
        value={selectedDistrictId}
        onChange={(nextVal) => {
          setSelectedDistrictId(nextVal);
          setSelectedTalukId('');
        }}
        ariaLabel={tr(lang, 'Select Karnataka District', 'ಜಿಲ್ಲೆ ಆಯ್ಕೆಮಾಡಿ')}
        emptyOption={{ value: '', label: tr(lang, 'All Karnataka Districts', 'ಎಲ್ಲಾ ಜಿಲ್ಲೆಗಳು') }}
        options={districts.map((d) => ({
          value: String(d.id),
          label: localizedName(lang, d),
          searchText: buildLocationSearchText(d),
        }))}
        wrapperClassName="relative inline-block min-w-[190px]"
        className={`w-full text-xs sm:text-sm font-medium rounded-lg px-2.5 py-1.5 min-h-[36px] focus:outline-none focus:ring-2 focus:ring-[#D4AF37] ${
          onDarkHero
            ? 'bg-white text-slate-900 border border-white/30'
            : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
        }`}
      />

      <SearchableLocationSelect
        kind="taluk"
        lang={lang}
        value={selectedTalukId}
        onChange={(nextVal) => setSelectedTalukId(nextVal)}
        disabled={!selectedDistrictId && taluksForDistrict.length === 0}
        ariaLabel={tr(lang, 'Select Taluk', 'ತಾಲೂಕು ಆಯ್ಕೆಮಾಡಿ')}
        emptyOption={{ value: '', label: tr(lang, 'All Taluks', 'ಎಲ್ಲಾ ತಾಲೂಕುಗಳು') }}
        options={taluksForDistrict.map((tl) => ({
          value: String(tl.id),
          label: localizedName(lang, tl),
          searchText: buildLocationSearchText(tl),
        }))}
        wrapperClassName="relative inline-block min-w-[170px]"
        className={`w-full text-xs sm:text-sm font-medium rounded-lg px-2.5 py-1.5 min-h-[36px] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#D4AF37] ${
          onDarkHero
            ? 'bg-white text-slate-900 border border-white/30'
            : 'bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100'
        }`}
      />
    </div>
  );

  // =========================================================================
  // VIEW 1: MAIN SCREEN — STRICTLY ONE CENTRE = ONE OPTION (NO INDIVIDUAL CARDS)
  // =========================================================================
  if (viewMode === 'centres') {
    const isSearching = searchQuery.trim().length > 0;
    const totalMatchingServices = visibleCentreGroups.reduce(
      (sum, item) => sum + item.matchingServices.length,
      0
    );

    return (
      <div ref={topAnchorRef} className="max-w-5xl mx-auto space-y-5 pb-6">
        {/* Welcoming Hero Banner with Grouped Search */}
        <section className="rounded-2xl bg-gradient-to-br from-[#0B2D6B] via-[#124596] to-[#0E397D] text-white border border-[#1E56AD] p-5 sm:p-7 space-y-5">
          <div className="h-1 w-14 rounded-full bg-[#D4AF37]" aria-hidden="true" />

          <div className="space-y-1.5 max-w-3xl">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight text-balance font-display">
              {lang === 'kn'
                ? 'ನಿಮಗೆ ಇಂದು ಯಾವ ಸೇವೆ ಬೇಕು?'
                : 'Which service do you need today?'}
            </h1>
            <p className="text-sm sm:text-base text-blue-100/95">
              {lang === 'kn'
                ? 'Which service do you need today? · ಕೆಳಗಿನ ಸಾಮಾನ್ಯ ಸೇವಾ ಕೇಂದ್ರ ಅಥವಾ ಕಚೇರಿಯನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅದರ ಎಲ್ಲಾ ಸೇವೆಗಳನ್ನು ಒಂದೇ ಸ್ಥಳದಲ್ಲಿ ನೋಡಿ.'
                : 'ನಿಮಗೆ ಇಂದು ಯಾವ ಸೇವೆ ಬೇಕು? · Select a service centre or office below to view all its services, documents, and official links in one place.'}
            </p>
          </div>

          {/* Search across all 56 services — displays matching Centre Group(s) */}
          <div className="max-w-3xl relative">
            <Search className="w-5 h-5 text-[#1557B0] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(
                lang,
                'Search any service in English or Kannada (e.g., Address Update, Bank KYC, Khata, Income, ಆಧಾರ್)...',
                'ಯಾವುದೇ ಸೇವೆಯನ್ನು ಕನ್ನಡ ಅಥವಾ ಇಂಗ್ಲಿಷ್‌ನಲ್ಲಿ ಹುಡುಕಿ (ಉದಾ: ವಿಳಾಸ ಬದಲಾವಣೆ, ಬ್ಯಾಂಕ್ KYC, ಖಾತಾ, ಆದಾಯ)...'
              )}
              aria-label={tr(lang, 'Search services by centre', 'ಸೇವೆಗಳನ್ನು ಹುಡುಕಿ')}
              className="w-full pl-11 pr-10 py-3.5 text-sm sm:text-base rounded-xl bg-white text-slate-900 border border-white/80 placeholder:text-slate-500 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={tr(lang, 'Clear search', 'ಹುಡುಕಾಟ ತೆರವುಗೊಳಿಸಿ')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* District/Taluk Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {renderLocationPicker(true)}
            <p className="text-xs sm:text-sm text-blue-100 tabular-nums">
              {CENTRE_GROUP_DEFINITIONS.length}{' '}
              {tr(lang, 'Service Centres', 'ಸೇವಾ ಕೇಂದ್ರಗಳು')} · {CITIZEN_SERVICE_DIRECTORY.length}{' '}
              {tr(lang, 'Services Covered', 'ಸೇವೆಗಳು')}
            </p>
          </div>
        </section>

        {/* Simple Authority Filter Bar */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
            <span className="font-semibold text-slate-500 dark:text-slate-400 mr-1">
              {tr(lang, 'Filter Offices:', 'ಕಚೇರಿ ಫಿಲ್ಟರ್:')}
            </span>
            {(
              [
                { id: 'all', labelEn: 'All Centres', labelKn: 'ಎಲ್ಲಾ ಕೇಂದ್ರಗಳು' },
                { id: 'karnataka_municipal', labelEn: 'Municipal Office', labelKn: 'ನಗರ ಪಾಲಿಕೆ' },
                { id: 'karnataka_state', labelEn: 'State Departments', labelKn: 'ರಾಜ್ಯ ಇಲಾಖೆಗಳು' },
                { id: 'central_government', labelEn: 'Central Govt', labelKn: 'ಕೇಂದ್ರ ಸರ್ಕಾರ' },
                { id: 'banking_institution', labelEn: 'Banks', labelKn: 'ಬ್ಯಾಂಕ್‌ಗಳು' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedScope(opt.id)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  selectedScope === opt.id
                    ? 'bg-[#0B2D6B] text-white'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {lang === 'kn' ? opt.labelKn : opt.labelEn}
              </button>
            ))}
          </div>

          {isSearching && (
            <span className="text-xs font-semibold text-[#1557B0] dark:text-sky-400 tabular-nums">
              {visibleCentreGroups.length} {tr(lang, 'matching centres', 'ಕೇಂದ್ರಗಳು')} ·{' '}
              {totalMatchingServices} {tr(lang, 'matching services', 'ಸೇವೆಗಳು')}
            </span>
          )}
        </div>

        {/* ONE CENTRE = ONE OPTION LIST (Single-column grouped containers — NO individual service card grid) */}
        {visibleCentreGroups.length === 0 ? (
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
            <p className="text-base font-bold text-[#0B2D6B] dark:text-white">
              {tr(lang, 'No matching centre or service found', 'ಯಾವುದೇ ಹೊಂದಾಣಿಕೆಯ ಕೇಂದ್ರ ಅಥವಾ ಸೇವೆ ಸಿಗಲಿಲ್ಲ')}
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {tr(
                lang,
                'Try clearing your search or selecting All Centres to view every available office group.',
                'ಎಲ್ಲಾ ಸೇವಾ ಕೇಂದ್ರಗಳನ್ನು ನೋಡಲು ಹುಡುಕಾಟವನ್ನು ತೆರವುಗೊಳಿಸಿ ಅಥವಾ ಎಲ್ಲಾ ಕೇಂದ್ರಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ.'
              )}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedScope('all');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1557B0] hover:bg-[#0B2D6B] text-white text-sm font-semibold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{tr(lang, 'Show All Centres', 'ಎಲ್ಲಾ ಕೇಂದ್ರಗಳನ್ನು ತೋರಿಸಿ')}</span>
            </button>
          </section>
        ) : (
          <section
            aria-label={tr(lang, 'Service Centres & Offices', 'ಸೇವಾ ಕೇಂದ್ರಗಳು ಮತ್ತು ಕಚೇರಿಗಳು')}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200/80 dark:divide-slate-800 overflow-hidden"
          >
            {visibleCentreGroups.map(({ group, matchingServices, isSearchFiltered }, idx) => (
              <div key={group.id} className="transition-colors">
                {/* Main Single Option Row for the Centre */}
                <button
                  type="button"
                  onClick={() => openCentre(group.id)}
                  className="group w-full text-left px-5 py-4 sm:px-6 sm:py-5 hover:bg-blue-50/50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1557B0]"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1557B0] dark:text-sky-400 group-hover:bg-[#0B2D6B] group-hover:text-[#F6D365] transition-colors flex items-center justify-center shrink-0">
                      {group.icon}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-xs font-bold text-[#B8860B] dark:text-[#F6D365] tabular-nums">
                          {idx + 1}.
                        </span>
                        <h2 className="text-base sm:text-lg font-extrabold text-[#0B2D6B] dark:text-white leading-snug">
                          {lang === 'kn' ? group.nameKn : group.nameEn}
                        </h2>
                        <span className="text-xs sm:text-sm font-semibold text-[#1557B0] dark:text-sky-400 tabular-nums">
                          ({group.services.length}{' '}
                          {group.services.length === 1
                            ? tr(lang, 'Service', 'ಸೇವೆ')
                            : tr(lang, 'Services', 'ಸೇವೆಗಳು')}
                          )
                        </span>
                      </div>

                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lang === 'kn' ? group.nameEn : group.nameKn} ·{' '}
                        {lang === 'kn' ? group.authorityLabelKn : group.authorityLabelEn}
                      </p>

                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {lang === 'kn' ? group.summaryKn : group.summaryEn}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#1557B0] dark:text-sky-400">
                    <span className="hidden sm:inline">{tr(lang, 'View Services', 'ಸೇವೆಗಳನ್ನು ನೋಡಿ')}</span>
                    <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>

                {/* When searching, display the matching services neatly nested inside their parent centre */}
                {isSearchFiltered && (
                  <div className="px-5 sm:px-6 pb-4 pt-1 bg-slate-50/70 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800/80">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                      {tr(
                        lang,
                        `Matching services inside ${group.nameEn}:`,
                        `${group.nameKn} ಒಳಗೆ ಹೊಂದಾಣಿಕೆಯ ಸೇವೆಗಳು:`
                      )}
                    </p>
                    <ul className="divide-y divide-slate-200/70 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                      {matchingServices.map((svc) => (
                        <li key={svc.id}>
                          <button
                            type="button"
                            onClick={() => openServiceFromCentre(group.id, svc.id)}
                            className="w-full text-left px-4 py-3 hover:bg-blue-50/60 dark:hover:bg-slate-800/60 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#0B2D6B] dark:text-white">
                                {lang === 'kn' ? svc.serviceNameKn : svc.serviceNameEn}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {lang === 'kn' ? svc.serviceNameEn : svc.serviceNameKn}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1557B0] dark:text-sky-400 shrink-0">
                              <span>{tr(lang, 'Open', 'ತೆರೆಯಿರಿ')}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </section>
        )}

        {/* Privacy & Official Guidance Footer */}
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-4 flex items-start gap-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
          <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-[#0B2D6B] dark:text-white">
              {tr(lang, 'Safe & Official Guidance: ', 'ಸುರಕ್ಷಿತ ಮತ್ತು ಅಧಿಕೃತ ಮಾರ್ಗದರ್ಶನ: ')}
            </strong>
            {tr(
              lang,
              'This guide never collects Aadhaar numbers, bank account numbers, OTPs, PINs, or passwords. Karnataka Municipal services are grouped separately from State/Central departments and banks, with official sources verified for every service.',
              'ಈ ಮಾರ್ಗದರ್ಶಿಯು ಆಧಾರ್ ಸಂಖ್ಯೆ, ಬ್ಯಾಂಕ್ ಖಾತೆ ಸಂಖ್ಯೆ, OTP, PIN ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್‌ಗಳನ್ನು ಎಂದಿಗೂ ಸಂಗ್ರಹಿಸುವುದಿಲ್ಲ. ಪ್ರತಿ ಸೇವೆಗೆ ಅಧಿಕೃತ ಮೂಲ ಲಿಂಕ್ ನೀಡಲಾಗಿದೆ.'
            )}
          </p>
        </section>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: INSIDE THE SELECTED CENTRE — SIMPLE LIST OF ALL RELATED SERVICES
  // =========================================================================
  if (viewMode === 'centre_detail') {
    const centreScopeInfo = getScopeInfo(activeCentre.scope, lang);

    return (
      <div ref={topAnchorRef} className="max-w-5xl mx-auto space-y-5 pb-6">
        {/* Top Back Navigation & Location Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3">
          <button
            type="button"
            onClick={goAllCentres}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#0B2D6B] dark:text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{tr(lang, 'Back to All Centres', 'ಎಲ್ಲಾ ಕೇಂದ್ರಗಳಿಗೆ ಹಿಂತಿರುಗಿ')}</span>
          </button>

          {renderLocationPicker(false)}
        </div>

        {/* Selected Centre Header */}
        <section className="rounded-2xl bg-gradient-to-br from-[#0B2D6B] via-[#124596] to-[#0E397D] text-white border border-[#1E56AD] p-5 sm:p-7 space-y-3.5">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/15 text-[#F6D365] flex items-center justify-center shrink-0">
              {activeCentre.icon}
            </div>
            <div className="space-y-1 min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#F6D365]">
                {lang === 'kn' ? activeCentre.authorityLabelKn : activeCentre.authorityLabelEn} ·{' '}
                <span className="tabular-nums">
                  {activeCentre.services.length}{' '}
                  {activeCentre.services.length === 1
                    ? tr(lang, 'Service', 'ಸೇವೆ')
                    : tr(lang, 'Services', 'ಸೇವೆಗಳು')}
                </span>
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight font-display">
                {lang === 'kn' ? activeCentre.nameKn : activeCentre.nameEn}
              </h1>
              <p className="text-sm text-blue-100/90">
                {lang === 'kn' ? activeCentre.nameEn : activeCentre.nameKn}
              </p>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-blue-100 leading-relaxed bg-white/10 border border-white/15 rounded-xl px-4 py-3">
            {lang === 'kn' ? activeCentre.centreAvailabilityNoteKn : activeCentre.centreAvailabilityNoteEn}
          </p>
        </section>

        {/* Simple List of All Services Inside This Centre (NO multi-column card grid) */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0B2D6B] dark:text-white font-display">
                {tr(lang, 'Select a Service for Full Guidance', 'ಸಂಪೂರ್ಣ ಮಾರ್ಗದರ್ಶನಕ್ಕಾಗಿ ಸೇವೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {centreScopeInfo.label}
              </p>
            </div>
            <span className="text-xs font-semibold text-[#1557B0] dark:text-sky-400 tabular-nums">
              {activeCentre.services.length} {tr(lang, 'services listed', 'ಸೇವೆಗಳು')}
            </span>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {activeCentre.services.map((service, idx) => (
              <li key={service.id}>
                <button
                  type="button"
                  onClick={() => openServiceFromCentre(activeCentre.id, service.id)}
                  className="group w-full text-left px-5 py-4 hover:bg-blue-50/50 dark:hover:bg-slate-800/50 transition-colors flex items-center justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1557B0]"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0B2D6B] dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm sm:text-base font-bold text-[#0B2D6B] dark:text-white leading-snug">
                        {lang === 'kn' ? service.serviceNameKn : service.serviceNameEn}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lang === 'kn' ? service.serviceNameEn : service.serviceNameKn}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 pt-0.5">
                        {service.applicationInfo.onlineAvailable === 'yes'
                          ? tr(lang, 'Online available', 'ಆನ್‌ಲೈನ್ ಲಭ್ಯ')
                          : service.applicationInfo.onlineAvailable === 'partial'
                            ? tr(lang, 'Online + Centre visit', 'ಆನ್‌ಲೈನ್ + ಕೇಂದ್ರ ಭೇಟಿ')
                            : tr(lang, 'In-person visit required', 'ಖುದ್ದಾಗಿ ಭೇಟಿ ಅಗತ್ಯ')}{' '}
                        ·{' '}
                        <span className="tabular-nums">
                          {service.documents.required.length}{' '}
                          {tr(lang, 'required documents', 'ಅಗತ್ಯ ದಾಖಲೆಗಳು')}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#1557B0] dark:text-sky-400 shrink-0">
                    <span className="hidden sm:inline">{tr(lang, 'Details', 'ವಿವರಗಳು')}</span>
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: SELECTED SERVICE DETAIL — 4 CLEAR CITIZEN GUIDANCE SECTIONS
  // =========================================================================
  const activeScopeInfo = getScopeInfo(activeService.scope, lang);
  const locationConfirmed = Boolean(preVisitChecks[`${activeService.id}:location`]);
  const appointmentConfirmed = Boolean(preVisitChecks[`${activeService.id}:appointment`]);
  const allRequiredDocsReady =
    checklistProgress.reqTotal > 0 && checklistProgress.reqChecked >= checklistProgress.reqTotal;

  return (
    <div ref={topAnchorRef} className="max-w-5xl mx-auto space-y-5 pb-6">
      {/* Easy Back to Centre & Home (All Centres) Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setViewMode('centre_detail');
              scrollToModuleTop();
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#0B2D6B] dark:text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>
              {tr(lang, `Back to ${activeCentre.nameEn}`, `${activeCentre.nameKn} ಗೆ ಹಿಂತಿರುಗಿ`)}
            </span>
          </button>

          <button
            type="button"
            onClick={goAllCentres}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>{tr(lang, 'All Centres', 'ಎಲ್ಲಾ ಕೇಂದ್ರಗಳು')}</span>
          </button>
        </div>

        {renderLocationPicker(false)}
      </div>

      {/* Service Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-br from-[#0B2D6B] via-[#124596] to-[#0E397D] text-white border border-[#1E56AD] p-5 sm:p-7 space-y-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-blue-100">
          <span className="font-semibold text-[#F6D365]">
            {lang === 'kn' ? activeCentre.nameKn : activeCentre.nameEn}
          </span>
          <span aria-hidden="true">·</span>
          <span>{activeScopeInfo.label}</span>
          <span aria-hidden="true">·</span>
          <span className="tabular-nums">
            {tr(lang, 'Verified on', 'ಪರಿಶೀಲಿಸಿದ ದಿನಾಂಕ:')} {activeService.sourceInfo.lastVerifiedDate}
          </span>
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight text-balance font-display">
            {lang === 'kn' ? activeService.serviceNameKn : activeService.serviceNameEn}
          </h1>
          <p className="text-sm text-blue-100/90">
            {lang === 'kn' ? activeService.serviceNameEn : activeService.serviceNameKn}
          </p>
        </div>

        <p className="text-sm text-blue-100 leading-relaxed max-w-3xl">{activeScopeInfo.plainNote}</p>

        {/* Quick Section Jump Links */}
        <div className="pt-1 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
          <a
            href="#section-where-to-go"
            className="px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/22 text-white font-medium transition-colors"
          >
            1. {tr(lang, 'Where to Go', 'ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು')}
          </a>
          <a
            href="#section-documents"
            className="px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/22 text-white font-medium transition-colors"
          >
            2. {tr(lang, 'Documents', 'ದಾಖಲೆಗಳು')}
          </a>
          <a
            href="#section-how-to-apply"
            className="px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/22 text-white font-medium transition-colors"
          >
            3. {tr(lang, 'How to Apply', 'ಅರ್ಜಿ ಸಲ್ಲಿಸುವ ವಿಧಾನ')}
          </a>
          <a
            href="#section-before-visit"
            className="px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/22 text-white font-medium transition-colors"
          >
            4. {tr(lang, 'Before You Visit', 'ಭೇಟಿ ನೀಡುವ ಮೊದಲು')}
          </a>
        </div>
      </section>

      {/* =================================================================== */}
      {/* SECTION 1: WHERE SHOULD YOU GO?                                     */}
      {/* =================================================================== */}
      <section
        id="section-where-to-go"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="w-8 h-8 rounded-lg bg-[#0B2D6B] text-[#F6D365] font-bold text-sm flex items-center justify-center shrink-0 tabular-nums">
            1
          </span>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#0B2D6B] dark:text-white font-display">
              {tr(lang, 'Where Should You Go?', 'ನೀವು ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {selectedDistrict
                ? `${localizedName(lang, selectedDistrict)}${
                    selectedTaluk ? ` · ${localizedName(lang, selectedTaluk)}` : ''
                  }`
                : tr(lang, 'Karnataka Statewide', 'ಕರ್ನಾಟಕ ರಾಜ್ಯಾದ್ಯಂತ')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr(lang, 'Authorised Centre / Office Choices', 'ಅಧಿಕೃತ ಕೇಂದ್ರ / ಕಚೇರಿ ಆಯ್ಕೆಗಳು')}
            </p>
            <p className="text-base font-bold text-[#0B2D6B] dark:text-white leading-snug">
              {activeService.whereToGo.officeCentreName}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr(lang, 'Responsible Department / Organisation', 'ಜವಾಬ್ದಾರಿಯುತ ಇಲಾಖೆ / ಸಂಸ್ಥೆ')}
            </p>
            <p className="text-base font-semibold text-slate-800 dark:text-slate-100 leading-snug">
              {activeService.whereToGo.departmentOrOrganisation}
            </p>
          </div>

          <div className="md:col-span-2 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tr(lang, 'Centre Availability & Verified Location Guidance', 'ಕೇಂದ್ರದ ಲಭ್ಯತೆ ಮತ್ತು ಪರಿಶೀಲಿತ ವಿಳಾಸ ಮಾರ್ಗದರ್ಶನ')}
            </p>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
              {activeService.whereToGo.officeAddressGuidance}
            </p>
          </div>

          {activeService.whereToGo.contactInfo && (
            <div className="md:col-span-2 flex items-start gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Phone className="w-4 h-4 text-[#1557B0] dark:text-sky-400 shrink-0 mt-1" />
              <div>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {tr(lang, 'Contact Details', 'ಸಂಪರ್ಕ ವಿವರಗಳು')}
                </p>
                <p className="text-sm sm:text-base font-medium text-slate-800 dark:text-slate-100">
                  {activeService.whereToGo.contactInfo}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Verified Municipal Offices (Karnataka Municipal Services ONLY) OR Official Centre Locator */}
        {activeService.scope === 'karnataka_municipal' ? (
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#0B2D6B] dark:text-sky-300 flex items-center gap-1.5">
                <MapPin className="w-4 h-4" />
                <span>
                  {tr(lang, 'Verified Municipal Offices Near You', 'ನಿಮ್ಮ ಹತ್ತಿರದ ಪರಿಶೀಲಿತ ನಗರ ಪಾಲಿಕೆ ಕಚೇರಿಗಳು')}
                </span>
              </p>
              {matchedMunicipalOffices.matchLevel === 'state' && selectedDistrict && (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  {tr(
                    lang,
                    'Showing verified portal offices across Karnataka:',
                    'ಕರ್ನಾಟಕದ ಪರಿಶೀಲಿತ ಪೋರ್ಟಲ್ ಕಚೇರಿಗಳನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ:'
                  )}
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              {matchedMunicipalOffices.offices.map((office) => {
                const officeDistrict = districts.find((d) => d.id === office.districtId);
                const officeTaluk = (referenceData?.taluks || []).find((tl) => tl.id === office.talukId);
                const hasVerifiedCoords =
                  Number.isFinite(office.latitude) &&
                  Number.isFinite(office.longitude) &&
                  office.latitude !== 0 &&
                  office.longitude !== 0;

                return (
                  <div
                    key={office.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="text-sm sm:text-base font-bold text-[#0B2D6B] dark:text-white">
                        {localizedName(lang, office)}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                        {office.address}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {officeDistrict ? localizedName(lang, officeDistrict) : ''}
                        {officeTaluk ? ` · ${localizedName(lang, officeTaluk)}` : ''} ·{' '}
                        {tr(lang, 'Phone:', 'ದೂರವಾಣಿ:')} {office.contactPhone}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {hasVerifiedCoords && (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${office.latitude},${office.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#1557B0] hover:bg-[#0B2D6B] text-white text-xs sm:text-sm font-semibold transition-colors"
                        >
                          <Navigation className="w-4 h-4" />
                          <span>{tr(lang, 'Get Directions', 'ದಾರಿ ತೋರಿಸಿ')}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onViewMunicipalOfficeOnMap(office)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        <MapPin className="w-4 h-4 text-[#1557B0] dark:text-sky-400" />
                        <span>{tr(lang, 'View on Map', 'ನಕ್ಷೆಯಲ್ಲಿ ನೋಡಿ')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onBookMunicipalService(matchedLiveMunicipalService?.id, office)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C39C27] text-[#0B2D6B] text-xs sm:text-sm font-bold cursor-pointer"
                      >
                        <CalendarPlus className="w-4 h-4" />
                        <span>{tr(lang, 'Book Token', 'ಟೋಕನ್ ಕಾಯ್ದಿರಿಸಿ')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              {tr(
                lang,
                'Confirm your nearest authorised centre or branch using the official locator below before visiting.',
                'ಭೇಟಿ ನೀಡುವ ಮೊದಲು ಕೆಳಗಿನ ಅಧಿಕೃತ ಲೊಕೇಟರ್ ಬಳಸಿ ನಿಮ್ಮ ಹತ್ತಿರದ ಅಧಿಕೃತ ಕೇಂದ್ರವನ್ನು ದೃಢೀಕರಿಸಿ.'
              )}
            </p>
            <a
              href={activeService.whereToGo.centreLocatorUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1557B0] hover:bg-[#0B2D6B] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Navigation className="w-4 h-4" />
              <span>{tr(lang, 'Get Directions / Find Centre', 'ದಾರಿ / ಅಧಿಕೃತ ಕೇಂದ್ರ ಹುಡುಕಿ')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
      </section>

      {/* =================================================================== */}
      {/* SECTION 2: DOCUMENTS TO CARRY                                       */}
      {/* =================================================================== */}
      <section
        id="section-documents"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-[#0B2D6B] text-[#F6D365] font-bold text-sm flex items-center justify-center shrink-0 tabular-nums">
              2
            </span>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0B2D6B] dark:text-white font-display">
                {tr(lang, 'Documents to Carry', 'ತೆಗೆದುಕೊಂಡು ಹೋಗಬೇಕಾದ ದಾಖಲೆಗಳು')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {tr(lang, 'Tap each document as you pack it.', 'ನೀವು ಸಿದ್ಧಪಡಿಸಿದ ಪ್ರತಿ ದಾಖಲೆಯನ್ನು ಟಿಕ್ ಮಾಡಿ.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs sm:text-sm">
            <span className="font-bold text-[#0B2D6B] dark:text-sky-300 tabular-nums">
              {checklistProgress.checked} / {checklistProgress.total} {tr(lang, 'ticked', 'ಟಿಕ್ ಮಾಡಲಾಗಿದೆ')}
            </span>
            {checklistProgress.checked > 0 && (
              <button
                type="button"
                onClick={resetActiveChecklist}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{tr(lang, 'Reset', 'ಮರುಹೊಂದಿಸಿ')}</span>
              </button>
            )}
          </div>
        </div>

        {activeService.documents.officialVerificationStatus === 'varies_by_institution' && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 px-4 py-3.5 flex items-start gap-3 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold">
                {tr(
                  lang,
                  'Please confirm with your specific bank or office',
                  'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಅಥವಾ ಕಚೇರಿಯಲ್ಲಿ ದೃಢೀಕರಿಸಿ'
                )}
              </p>
              <p className="leading-relaxed">
                {activeService.documents.verificationNote ||
                  tr(
                    lang,
                    'Exact document lists can vary slightly by bank or issuing office. Always confirm on the official website before visiting.',
                    'ನಿಖರ ದಾಖಲೆಗಳು ಬ್ಯಾಂಕ್ ಅಥವಾ ಕಚೇರಿಗೆ ಅನುಗುಣವಾಗಿ ಸ್ವಲ್ಪ ಬದಲಾಗಬಹುದು.'
                  )}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
            <p className="font-bold text-[#0B2D6B] dark:text-white">
              {tr(lang, 'Original Documents:', 'ಮೂಲ ದಾಖಲೆಗಳು:')}{' '}
              <span className="font-semibold text-[#1557B0] dark:text-sky-400">
                {activeService.documents.originalsRequired
                  ? tr(lang, 'Yes, carry originals', 'ಹೌದು, ಮೂಲ ದಾಖಲೆಗಳನ್ನು ತೆಗೆದುಕೊಂಡು ಹೋಗಿ')
                  : tr(lang, 'Usually not needed in person', 'ಸಾಮಾನ್ಯವಾಗಿ ಅಗತ್ಯವಿಲ್ಲ')}
              </span>
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeService.documents.originalsNote}
            </p>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-1">
            <p className="font-bold text-[#0B2D6B] dark:text-white">
              {tr(lang, 'Photocopies:', 'ಪ್ರತಿಗಳು (Xerox):')}{' '}
              <span className="font-semibold text-[#1557B0] dark:text-sky-400">
                {activeService.documents.photocopiesRequired
                  ? tr(lang, 'Yes, carry copies', 'ಹೌದು, ಪ್ರತಿಗಳನ್ನು ತೆಗೆದುಕೊಂಡು ಹೋಗಿ')
                  : tr(lang, 'Usually not required', 'ಸಾಮಾನ್ಯವಾಗಿ ಅಗತ್ಯವಿಲ್ಲ')}
              </span>
            </p>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeService.documents.photocopiesNote}
            </p>
          </div>
        </div>

        {/* Required Documents */}
        <div className="space-y-2.5">
          <h3 className="text-sm sm:text-base font-bold text-[#0B2D6B] dark:text-sky-300">
            {tr(lang, 'Required Documents', 'ಅಗತ್ಯ ದಾಖಲೆಗಳು')}
          </h3>
          <ul className="space-y-2">
            {checklistSections.required.map((item) => {
              const isChecked = Boolean(checkedDocs[item.key]);
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => toggleDocTick(item.key)}
                    aria-pressed={isChecked}
                    className={`w-full min-h-[48px] text-left flex items-start gap-3 px-4 py-3 rounded-xl border text-sm transition-colors cursor-pointer ${
                      isChecked
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                        : 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-blue-50/40 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    {isChecked ? (
                      <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <span className={`leading-relaxed flex-1 ${isChecked ? 'line-through opacity-80' : ''}`}>
                      {item.label}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Alternative Documents */}
        <div className="space-y-2.5 pt-2">
          <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200">
            {tr(lang, 'Alternative Documents', 'ಪರ್ಯಾಯ ದಾಖಲೆಗಳು')}
          </h3>
          {checklistSections.optional.length > 0 ? (
            <ul className="space-y-2">
              {checklistSections.optional.map((item) => {
                const isChecked = Boolean(checkedDocs[item.key]);
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => toggleDocTick(item.key)}
                      aria-pressed={isChecked}
                      className={`w-full min-h-[48px] text-left flex items-start gap-3 px-4 py-3 rounded-xl border text-sm transition-colors cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                          : 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50/40 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {isChecked ? (
                        <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <span className={`leading-relaxed flex-1 ${isChecked ? 'line-through opacity-80' : ''}`}>
                        {item.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {tr(
                lang,
                'Check the official portal link below for accepted substitute IDs.',
                'ಸ್ವೀಕಾರಾರ್ಹ ಪರ್ಯಾಯ ದಾಖಲೆಗಳಿಗಾಗಿ ಕೆಳಗಿನ ಅಧಿಕೃತ ಪೋರ್ಟಲ್ ಲಿಂಕ್ ನೋಡಿ.'
              )}
            </p>
          )}
        </div>

        {/* Additional Documents */}
        <div className="space-y-2.5 pt-2">
          <h3 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-200">
            {tr(lang, 'Additional Documents (if applicable)', 'ಹೆಚ್ಚುವರಿ ದಾಖಲೆಗಳು (ಅನ್ವಯಿಸಿದರೆ)')}
          </h3>
          {checklistSections.additional.length > 0 ? (
            <ul className="space-y-2">
              {checklistSections.additional.map((item) => {
                const isChecked = Boolean(checkedDocs[item.key]);
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => toggleDocTick(item.key)}
                      aria-pressed={isChecked}
                      className={`w-full min-h-[48px] text-left flex items-start gap-3 px-4 py-3 rounded-xl border text-sm transition-colors cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                          : 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50/40 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {isChecked ? (
                        <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <span className={`leading-relaxed flex-1 ${isChecked ? 'line-through opacity-80' : ''}`}>
                        {item.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {tr(
                lang,
                'No extra case-specific documents required unless asked by the verifying officer.',
                'ಪರಿಶೀಲನಾ ಅಧಿಕಾರಿ ಕೇಳದ ಹೊರತು ಯಾವುದೇ ಹೆಚ್ಚುವರಿ ದಾಖಲೆಗಳ ಅಗತ್ಯವಿಲ್ಲ.'
              )}
            </p>
          )}
        </div>
      </section>

      {/* =================================================================== */}
      {/* SECTION 3: HOW TO APPLY?                                            */}
      {/* =================================================================== */}
      <section
        id="section-how-to-apply"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="w-8 h-8 rounded-lg bg-[#0B2D6B] text-[#F6D365] font-bold text-sm flex items-center justify-center shrink-0 tabular-nums">
            3
          </span>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#0B2D6B] dark:text-white font-display">
              {tr(lang, 'How to Apply?', 'ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು ಹೇಗೆ?')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {tr(lang, 'Online link, offline process, appointment details, and simple steps.', 'ಆನ್‌ಲೈನ್ ಲಿಂಕ್, ಆಫ್‌ಲೈನ್ ವಿಧಾನ, ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಮತ್ತು ಸರಳ ಹಂತಗಳು.')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-[#0B2D6B] dark:text-white">
              <Globe className="w-4 h-4 text-[#1557B0] dark:text-sky-400" />
              <span>{tr(lang, 'Online Application', 'ಆನ್‌ಲೈನ್ ಅರ್ಜಿ')}</span>
            </div>
            <p className="text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              {activeService.applicationInfo.onlineAvailable === 'yes'
                ? tr(lang, 'Yes — Available online', 'ಹೌದು — ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಲಭ್ಯವಿದೆ')
                : activeService.applicationInfo.onlineAvailable === 'partial'
                  ? tr(lang, 'Partially online (start online, finish at centre)', 'ಭಾಗಶಃ ಆನ್‌ಲೈನ್ (ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಆರಂಭಿಸಿ, ಕೇಂದ್ರದಲ್ಲಿ ಪೂರ್ಣಗೊಳಿಸಿ)')
                  : tr(lang, 'Offline / In-person visit required', 'ಖುದ್ದಾಗಿ ಭೇಟಿ ಅಗತ್ಯವಿದೆ')}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeService.applicationInfo.onlineSummary}
            </p>
            <div className="pt-1 flex flex-wrap gap-2">
              <a
                href={activeService.applicationInfo.officialWebsiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1557B0] hover:bg-[#0B2D6B] text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                <span>{tr(lang, 'Open Official Website', 'ಅಧಿಕೃತ ವೆಬ್‌ಸೈಟ್ ತೆರೆಯಿರಿ')}</span>
                <ExternalLink className="w-4 h-4" />
              </a>
              {activeService.scope === 'karnataka_municipal' && (
                <button
                  type="button"
                  onClick={() =>
                    onBookMunicipalService(
                      matchedLiveMunicipalService?.id,
                      matchedMunicipalOffices.offices[0]
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#C39C27] text-[#0B2D6B] text-xs sm:text-sm font-bold cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>{tr(lang, 'Book Municipal Token', 'ನಗರ ಪಾಲಿಕೆ ಟೋಕನ್ ಕಾಯ್ದಿರಿಸಿ')}</span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-[#0B2D6B] dark:text-white">
              <UserCheck className="w-4 h-4 text-[#1557B0] dark:text-sky-400" />
              <span>{tr(lang, 'Offline Process & Appointment', 'ಆಫ್‌ಲೈನ್ ವಿಧಾನ ಮತ್ತು ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್')}</span>
            </div>
            <p className="text-xs sm:text-sm font-semibold text-[#0B2D6B] dark:text-sky-300">
              {activeService.applicationInfo.inPersonVisitRequired === 'yes'
                ? tr(lang, 'In-person visit is required', 'ಖುದ್ದಾಗಿ ಭೇಟಿ ಅಗತ್ಯವಿದೆ')
                : activeService.applicationInfo.inPersonVisitRequired === 'optional'
                  ? tr(lang, 'In-person visit is optional', 'ಖುದ್ದಾಗಿ ಭೇಟಿ ಐಚ್ಛಿಕ')
                  : tr(lang, 'No office visit needed', 'ಕಚೇರಿ ಭೇಟಿ ಅಗತ್ಯವಿಲ್ಲ')}
            </p>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeService.applicationInfo.inPersonSummary}
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-1">
          <h3 className="text-sm sm:text-base font-bold text-[#0B2D6B] dark:text-white">
            {tr(lang, 'Simple Step-by-Step Guide', 'ಸರಳ ಹಂತ-ಹಂತದ ಮಾರ್ಗದರ್ಶಿ')}
          </h3>
          <ol className="space-y-2.5">
            {stepByStepGuide.map((stepText, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
              >
                <span className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-950 text-[#0B2D6B] dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                  {idx + 1}
                </span>
                <span>{stepText}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* =================================================================== */}
      {/* SECTION 4: BEFORE YOU VISIT                                         */}
      {/* =================================================================== */}
      <section
        id="section-before-visit"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="w-8 h-8 rounded-lg bg-[#0B2D6B] text-[#F6D365] font-bold text-sm flex items-center justify-center shrink-0 tabular-nums">
            4
          </span>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#0B2D6B] dark:text-white font-display">
              {tr(lang, 'Before You Visit', 'ಭೇಟಿ ನೀಡುವ ಮೊದಲು')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {tr(lang, 'Quick final check so your visit is smooth and complete on the first try.', 'ನಿಮ್ಮ ಮೊದಲ ಭೇಟಿಯಲ್ಲೇ ಕೆಲಸ ಸುಲಭವಾಗಿ ಆಗಲು ಅಂತಿಮ ಪರಿಶೀಲನೆ.')}
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          <div
            className={`rounded-xl border p-4 flex items-start gap-3 text-sm ${
              allRequiredDocsReady
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                : 'bg-slate-50 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
            }`}
          >
            <CheckCircle2
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                allRequiredDocsReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#1557B0] dark:text-sky-400'
              }`}
            />
            <div className="space-y-0.5">
              <p className="font-bold">
                {tr(lang, 'Final Document Checklist:', 'ಅಂತಿಮ ದಾಖಲೆ ಪಟ್ಟಿ:')}{' '}
                <span className="tabular-nums">
                  {checklistProgress.reqChecked} / {checklistProgress.reqTotal}{' '}
                  {tr(lang, 'required documents ready', 'ಅಗತ್ಯ ದಾಖಲೆಗಳು ಸಿದ್ಧವಾಗಿವೆ')}
                </span>
              </p>
              <p className="text-xs sm:text-sm opacity-85">
                {allRequiredDocsReady
                  ? tr(lang, 'Great! All required documents are ticked off.', 'ಉತ್ತಮ! ಎಲ್ಲಾ ಅಗತ್ಯ ದಾಖಲೆಗಳನ್ನು ಸಿದ್ಧಪಡಿಸಲಾಗಿದೆ.')
                  : tr(lang, 'Tick all required documents in Section 2 above before leaving home.', 'ಮನೆಯಿಂದ ಹೊರಡುವ ಮೊದಲು ಮೇಲಿನ ವಿಭಾಗ 2 ರಲ್ಲಿ ಎಲ್ಲಾ ಅಗತ್ಯ ದಾಖಲೆಗಳನ್ನು ಟಿಕ್ ಮಾಡಿ.')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => togglePreVisitCheck('location')}
            aria-pressed={locationConfirmed}
            className={`w-full text-left rounded-xl border p-4 flex items-start gap-3 text-sm transition-colors cursor-pointer ${
              locationConfirmed
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                : 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-blue-50/40 dark:hover:bg-slate-800/50'
            }`}
          >
            {locationConfirmed ? (
              <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Square className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-bold">
                {tr(lang, 'Office Location Confirmed', 'ಕಚೇರಿ ಸ್ಥಳ ದೃಢೀಕರಿಸಲಾಗಿದೆ')}
              </p>
              <p className="text-xs sm:text-sm opacity-85">
                {tr(
                  lang,
                  `I have checked the verified office address and working hours for ${activeService.whereToGo.centreType}.`,
                  `${activeService.whereToGo.centreType} ಕಚೇರಿಯ ಪರಿಶೀಲಿತ ವಿಳಾಸ ಮತ್ತು ಕಾರ್ಯಾವಧಿಯನ್ನು ಪರಿಶೀಲಿಸಿದ್ದೇನೆ.`
                )}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => togglePreVisitCheck('appointment')}
            aria-pressed={appointmentConfirmed}
            className={`w-full text-left rounded-xl border p-4 flex items-start gap-3 text-sm transition-colors cursor-pointer ${
              appointmentConfirmed
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
                : 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 hover:bg-blue-50/40 dark:hover:bg-slate-800/50'
            }`}
          >
            {appointmentConfirmed ? (
              <CheckSquare className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Square className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-bold flex items-center gap-1.5">
                <CalendarCheck2 className="w-4 h-4 text-[#1557B0] dark:text-sky-400" />
                <span>{tr(lang, 'Appointment / Token Confirmation', 'ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ / ಟೋಕನ್ ದೃಢೀಕರಣ')}</span>
              </p>
              <p className="text-xs sm:text-sm opacity-85">
                {activeService.applicationInfo.inPersonVisitRequired === 'no'
                  ? tr(
                      lang,
                      'No in-person appointment needed — you can complete this online and save the receipt.',
                      'ಖುದ್ದಾಗಿ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಅಗತ್ಯವಿಲ್ಲ — ನೀವು ಆನ್‌ಲೈನ್‌ನಲ್ಲಿ ಪೂರ್ಣಗೊಳಿಸಿ ರಸೀದಿ ಉಳಿಸಬಹುದು.'
                    )
                  : activeService.scope === 'karnataka_municipal'
                    ? tr(
                        lang,
                        'I have booked my Municipal Queue Token (or confirmed walk-in counter hours) before visiting.',
                        'ಭೇಟಿ ನೀಡುವ ಮೊದಲು ನಾನು ನಗರ ಪಾಲಿಕೆ ಟೋಕನ್ ಕಾಯ್ದಿರಿಸಿದ್ದೇನೆ.'
                      )
                    : tr(
                        lang,
                        'I have booked an online appointment slot (if required) and kept my mobile phone ready for OTP.',
                        'ಅಗತ್ಯವಿದ್ದರೆ ಆನ್‌ಲೈನ್ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಕಾಯ್ದಿರಿಸಿದ್ದೇನೆ ಮತ್ತು OTP ಗಾಗಿ ಮೊಬೈಲ್ ಸಿದ್ಧವಾಗಿಟ್ಟುಕೊಂಡಿದ್ದೇನೆ.'
                      )}
              </p>
            </div>
          </button>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-sm sm:text-base font-bold text-[#0B2D6B] dark:text-white flex items-center gap-1.5">
            <Info className="w-4 h-4 text-[#1557B0] dark:text-sky-400" />
            <span>{tr(lang, 'Important Instructions', 'ಪ್ರಮುಖ ಸೂಚನೆಗಳು')}</span>
          </h3>
          <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
            {activeService.applicationInfo.instructions.map((instr, idx) => (
              <li key={idx} className="flex items-start gap-2.5 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-[#1557B0] dark:text-sky-400 shrink-0 mt-1" />
                <span>{instr}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {tr(lang, 'Official Source:', 'ಅಧಿಕೃತ ಮೂಲ:')}
            </span>
            <a
              href={activeService.sourceInfo.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1557B0] dark:text-sky-400 font-semibold hover:underline inline-flex items-center gap-1"
            >
              <span>{activeService.sourceInfo.sourceName}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <span className="tabular-nums">
            {tr(lang, 'Last Verified:', 'ಕೊನೆಯ ಪರಿಶೀಲನೆ:')}{' '}
            <strong className="text-slate-700 dark:text-slate-300">
              {activeService.sourceInfo.lastVerifiedDate}
            </strong>
          </span>
        </div>
      </section>

      {/* Bottom Quick Switch Back to Centre or All Centres */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => {
            setViewMode('centre_detail');
            scrollToModuleTop();
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-semibold text-[#0B2D6B] dark:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>
            {tr(lang, `Other Services at ${activeCentre.nameEn}`, `${activeCentre.nameKn} ಇತರೆ ಸೇವೆಗಳು`)}
          </span>
        </button>

        <button
          type="button"
          onClick={goAllCentres}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B2D6B] hover:bg-[#1557B0] text-white text-sm font-semibold cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>{tr(lang, 'All Service Centres', 'ಎಲ್ಲಾ ಸೇವಾ ಕೇಂದ್ರಗಳು')}</span>
        </button>
      </div>
    </div>
  );
};
