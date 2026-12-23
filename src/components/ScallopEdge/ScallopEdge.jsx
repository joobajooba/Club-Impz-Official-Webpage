import './ScallopEdge.css';

// Bat-wing edge from the logo: the section it sits in cuts up into the one above.
export default function ScallopEdge() {
  return (
    <svg className="scallop-edge" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 61V60Q130-50 260 60Q360-34 460 60Q530-14 600 60Q670-14 740 60Q840-34 940 60Q1070-50 1200 60V61Z" />
    </svg>
  );
}
