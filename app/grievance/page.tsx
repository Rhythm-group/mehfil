import GrievanceForm from "@/components/live/GrievanceForm";

export const metadata = { title: "Report a concern | Mehfil" };

export default function GrievancePage() {
  const configuredEmail = process.env.MEHFIL_GRIEVANCE_EMAIL;
  const email = configuredEmail && !configuredEmail.endsWith(".example") ? configuredEmail : null;
  const address = process.env.MEHFIL_GRIEVANCE_ADDRESS;
  return <div className="live-shell"><main className="live-app"><a href="/events">← Back to events</a><GrievanceForm /><section className="live-panel"><h2>Contact details</h2><p>Contact person: Aman Vaibhav</p>{email && <p>Email: <a href={`mailto:${email}`}>{email}</a></p>}{address && <p>Postal address: {address}</p>}</section></main></div>;
}
