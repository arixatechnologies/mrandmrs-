import type { Metadata } from "next";
import Link from "next/link";
import { defaultBusiness } from "@/lib/business-profiles";
import "./privacy-policy.css";

export const metadata: Metadata = {
  title: "Privacy Policy | AniQ Studio",
  description: "How AniQ Studio handles customer information, billing records and WhatsApp communications, and how to make a privacy or deletion request.",
};

// Public salon contacts only. Never load account details, workspace snapshots,
// environment credentials or customer data into this unauthenticated page.
const contact = {
  name: defaultBusiness.name,
  email: defaultBusiness.email,
  address: defaultBusiness.address,
  phone: "+91 96427 71100",
  telephone: "+919642771100",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="privacy-policy-page">
      <a className="privacy-policy-skip" href="#privacy-content">Skip to privacy policy</a>
      <header className="privacy-policy-header">
        <Link href="/login" className="privacy-policy-brand">{contact.name}<span>Salon &amp; Beauty</span></Link>
        <Link href="/login" className="privacy-policy-back">Back to sign in <span aria-hidden="true">↗</span></Link>
      </header>

      <main id="privacy-content" className="privacy-policy-card">
        <div className="privacy-policy-intro">
          <p className="privacy-policy-eyebrow">YOUR INFORMATION, YOUR CHOICES</p>
          <h1>Privacy Policy</h1>
          <p>How we handle your information when you visit our salon, receive a bill or use our services.</p>
          <p className="privacy-policy-updated">Last updated: <time dateTime="2027-01-02">2 January 2027</time></p>
        </div>

        <nav className="privacy-policy-navigation" aria-label="Privacy policy sections">
          <a href="#information">Information we collect</a>
          <a href="#whatsapp">WhatsApp messages</a>
          <a href="#data-deletion">Your choices &amp; deletion</a>
          <a href="#contact">Contact us</a>
        </nav>

        <div className="privacy-policy-content">
          <section aria-labelledby="about-title">
            <h2 id="about-title">1. Who this policy is for</h2>
            <p>{contact.name}, Visakhapatnam, operates this salon billing and management application. This policy covers information handled for salon customers, appointment enquiries and authorised staff using the application.</p>
            <p>The salon is responsible for deciding how its customer and business records are used. Contact the salon using the details below with questions about your information.</p>
          </section>

          <section id="information" aria-labelledby="information-title">
            <h2 id="information-title">2. Information we collect</h2>
            <ul>
              <li><strong>Customer details:</strong> name, mobile number and, when provided, email, address, birthday, anniversary, preferences and relevant customer notes.</li>
              <li><strong>Salon activity:</strong> appointments, services or products purchased, assigned staff, invoice references, amounts, taxes, discounts, payment method and payment status, memberships and loyalty stamps.</li>
              <li><strong>Communication preferences:</strong> permission to send receipts, appointment notifications or marketing, opt-out requests, and message delivery or read status where available.</li>
              <li><strong>Staff and account details:</strong> authorised users&apos; names, contact details, access permissions, password hashes, session activity and operational records such as attendance, tips and commissions.</li>
              <li><strong>Technical information:</strong> browser storage and session identifiers used by the application. Hosting and messaging providers may also process network, device and diagnostic information to operate and secure their services.</li>
            </ul>
            <p>Information may come from you, salon staff entering it on your behalf, an appointment enquiry, or existing salon records imported into this application. Please do not send passwords, full payment-card details or sensitive identity documents through WhatsApp.</p>
          </section>

          <section aria-labelledby="use-title">
            <h2 id="use-title">3. How we use information</h2>
            <p>We use information to manage appointments and customer records, provide services, create and deliver invoices, record payments, administer memberships and loyalty, manage staff access and operations, answer enquiries, prevent misuse and maintain business and accounting records.</p>
            <p>Where you have opted in, we may also send appointment communications or marketing. Providing a phone number or purchasing a service does not, by itself, give permission for marketing.</p>
          </section>

          <section id="whatsapp" aria-labelledby="whatsapp-title">
            <h2 id="whatsapp-title">4. WhatsApp receipts and other messages</h2>
            <p>When WhatsApp receipt delivery is enabled and you have agreed to receive it, your phone number, customer name, salon name, invoice reference and invoice PDF or download link are sent through Meta&apos;s WhatsApp Business Platform. An invoice can include purchased services or products, prices, payment details and assigned staff display names.</p>
            <p>We use message identifiers and available sent, delivered, read or failed notifications to track delivery and troubleshoot problems. If automatic delivery fails, authorised staff may share the bill manually, respecting your communication preferences.</p>
            <p>Marketing messages require separate opt-in permission. Reply <strong>STOP</strong> to an enabled WhatsApp marketing conversation, or contact the salon, to request that marketing stops. Contact us if you also want to stop WhatsApp invoices or appointment messages; a marketing opt-out does not automatically cancel those separate preferences.</p>
            <p>WhatsApp and Meta process information under their own terms and privacy policies. See <a href="https://www.whatsapp.com/legal/privacy-policy">WhatsApp&apos;s Privacy Policy</a>.</p>
          </section>

          <section aria-labelledby="sharing-title">
            <h2 id="sharing-title">5. Who can receive information</h2>
            <p>Records are available to authorised salon personnel according to their access permissions. Hosting and database providers, including Vercel and Supabase, process information needed to run the application. Meta processes information needed for WhatsApp messaging. Authorised technical support may access information when necessary to maintain or troubleshoot the service.</p>
            <p>We may also disclose information when required by applicable law or where necessary to handle a dispute or protect people and the service. Service providers may process information in countries other than your own, subject to their applicable arrangements and policies.</p>
          </section>

          <section aria-labelledby="storage-title">
            <h2 id="storage-title">6. Cookies, browser storage and invoice links</h2>
            <p>Staff sign-in uses an essential session cookie. The billing workspace also uses browser storage to keep working copies of records and synchronise changes. Authorised staff should use trusted devices and protect downloaded invoices, exports and browser data.</p>
            <p>Customer invoice links are private bearer links: anyone with a valid link may be able to open that invoice without signing in. Keep your invoice link private and contact the salon if it has been shared with the wrong person.</p>
            <p>This public policy page can be read without an account and does not ask you to submit personal information.</p>
          </section>

          <section aria-labelledby="retention-title">
            <h2 id="retention-title">7. Retention and security</h2>
            <p>We retain records for as long as needed for the purposes described here, including ongoing customer services, business records, accounting, disputes and applicable legal obligations. The relevant period depends on the type of record; this policy does not promise automatic deletion after a fixed number of days.</p>
            <p>The application uses measures such as authenticated staff access, access permissions, hashed passwords and verification of WhatsApp webhook signatures. No online service can guarantee absolute security. Copies in exports, message recipients&apos; devices, provider systems or backups may have separate retention arrangements.</p>
          </section>

          <section id="data-deletion" aria-labelledby="deletion-title">
            <h2 id="deletion-title">8. Your choices and data-deletion requests</h2>
            <p>You can ask the salon to review or correct your details, change communication preferences, or delete personal information. To make a request:</p>
            <ol>
              <li>Email <a href={`mailto:${contact.email}?subject=Privacy%20or%20data-deletion%20request`}>{contact.email}</a>, call <a href={`tel:${contact.telephone}`}>{contact.phone}</a>, or speak to the salon in person.</li>
              <li>State that this is a privacy or data-deletion request. Provide your name and the phone number used with the salon, and describe the records or preferences concerned. Do not send a password or payment-card details.</li>
              <li>We may ask for proportionate information to confirm that the records belong to you before acting on the request.</li>
            </ol>
            <p>Requests are handled by the salon, not by an automatic deletion button on this page. We will explain what can be deleted or corrected and what must be retained for applicable obligations or legitimate unresolved matters. Deleting salon records does not itself remove copies already delivered to your WhatsApp account or held independently by a provider; contact that provider where appropriate.</p>
          </section>

          <section aria-labelledby="changes-title">
            <h2 id="changes-title">9. Changes to this policy</h2>
            <p>We may update this page when the application, our practices or relevant requirements change. The date above identifies the latest update. Material changes to how information is used will require appropriate notice and, where needed, fresh permission; continuing to use the service is not automatic consent to optional marketing.</p>
          </section>

          <section id="contact" className="privacy-policy-contact" aria-labelledby="contact-title">
            <h2 id="contact-title">Questions about your privacy?</h2>
            <p>Contact {contact.name} for help with your information or a deletion request.</p>
            <address>
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
              <a href={`tel:${contact.telephone}`}>{contact.phone}</a>
              <span>{contact.address}</span>
            </address>
          </section>
        </div>
      </main>
      <footer className="privacy-policy-footer">{contact.name} · Privacy &amp; customer information</footer>
    </div>
  );
}
