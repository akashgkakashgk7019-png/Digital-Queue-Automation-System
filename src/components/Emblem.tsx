import React from 'react';

interface EmblemProps {
  className?: string;
}

/**
 * Karnataka Municipal Corporation Portal Seal.
 */
export const KarnatakaEmblem: React.FC<EmblemProps> = ({ className = 'w-11 h-11' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    role="img"
    aria-label="Karnataka Municipal Services Crest"
  >
    <circle cx="32" cy="32" r="30" fill="#0B2545" stroke="#D97706" strokeWidth="2.5" />
    <circle cx="32" cy="32" r="24" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="2 2" />
    {/* Civic arch and dome silhouette */}
    <path
      d="M19 42H45V39H43V29C43 27.5 41.8 26.5 40.5 26.5H23.5C22.2 26.5 21 27.5 21 29V39H19V42Z"
      fill="#F8FAFC"
    />
    <path d="M26 26.5C26 22.5 28.7 19.5 32 19.5C35.3 19.5 38 22.5 38 26.5H26Z" fill="#D97706" />
    <rect x="31" y="14.5" width="2" height="5" fill="#F8FAFC" />
    <circle cx="32" cy="14" r="1.8" fill="#15803D" />
    {/* Pillared arches */}
    <rect x="24" y="30" width="3" height="9" rx="1.5" fill="#0B2545" />
    <rect x="30.5" y="30" width="3" height="9" rx="1.5" fill="#0B2545" />
    <rect x="37" y="30" width="3" height="9" rx="1.5" fill="#0B2545" />
    {/* Tricolour base ribbon */}
    <rect x="18" y="44.5" width="28" height="2" rx="1" fill="#D97706" />
    <rect x="18" y="47" width="28" height="2" rx="1" fill="#FFFFFF" />
    <rect x="18" y="49.5" width="28" height="2" rx="1" fill="#15803D" />
  </svg>
);

export const TricolourAccentBar: React.FC = () => (
  <div className="flex w-full h-1 shrink-0" aria-hidden="true">
    <div className="flex-1 bg-amber-600" />
    <div className="flex-1 bg-white dark:bg-slate-200" />
    <div className="flex-1 bg-emerald-700" />
  </div>
);
