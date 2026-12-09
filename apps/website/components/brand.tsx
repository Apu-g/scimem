import Link from 'next/link';

export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="42" height="42" rx="12" fill="#112831" stroke="#4D817D" strokeOpacity=".6"/>
      <path d="M10 29V15L17 23L22 17L27 23L34 15V29" stroke="#C7FFF0" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx="10" cy="13" r="2.2" fill="#6FF3CF"/>
      <circle cx="34" cy="13" r="2.2" fill="#6FF3CF"/>
      <circle cx="22" cy="30" r="2.2" fill="#6FF3CF"/>
    </svg>
  );
}

export function Brand() {
  return <Link href="/" className="brand" aria-label="SCIMEM home"><Mark/><span>scimem<span className="brand-period">.</span></span></Link>;
}

export function Arrow({ diagonal = false }: { diagonal?: boolean }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{diagonal ? <path d="M7 17 17 7M7 7h10v10"/> : <path d="M5 12h14m-6-6 6 6-6 6"/>}</svg>;
}

export function Check() {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m5 12 4 4L19 6"/></svg>;
}
