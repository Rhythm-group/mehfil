import GrievanceForm from "@/components/live/GrievanceForm";
import SiteChrome from "@/components/live/SiteChrome";

export const metadata = { title: "Report a concern | Mehfil" };

export default function GrievancePage() {
  const configuredEmail = process.env.MEHFIL_GRIEVANCE_EMAIL;
  const email = configuredEmail && !configuredEmail.endsWith(".example") ? configuredEmail : null;
  const address = process.env.MEHFIL_GRIEVANCE_ADDRESS;
  return <SiteChrome><div className="mf pg pg--form">
    <GrievanceForm />
    <section className="pg-contact"><h2>Who reads this</h2>
      <p>Contact person: Aman Vaibhav</p>
      {email && <p>Email: <a href={`mailto:${email}`}>{email}</a></p>}
      {address && <p>Post: {address}</p>}
    </section>
  </div></SiteChrome>;
}
