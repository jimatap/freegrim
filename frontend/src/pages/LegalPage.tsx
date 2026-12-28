import React from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import { useAppConfig } from '../config/appConfig';

interface Props {
  doc: 'privacy' | 'terms';
  onBack: () => void;
  onNavigate: (doc: 'privacy' | 'terms') => void;
  onOpenContact?: () => void;
}

const EFFECTIVE_DATE = 'December 28, 2026';

export const LegalPage: React.FC<Props> = ({ doc, onBack, onNavigate, onOpenContact }) => {
  const { appName } = useAppConfig();
  const isPrivacy = doc === 'privacy';

  return (
    <div style={{ maxWidth: '820px', margin: '0 auto', padding: '1.75rem 1.25rem 3.5rem' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '2rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            className="wt-wax-seal"
            style={{
              width: 38,
              height: 38,
              borderRadius: '999px',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Shield size={18} strokeWidth={2.1} />
          </div>
          <div>
            <div className="display-title" style={{ fontSize: '1.2rem', fontWeight: 700, lineHeight: 1 }}>
              {appName}
              <span className="wt-beta-tag">Beta</span>
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Social Deduction Grimoire
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate(isPrivacy ? 'terms' : 'privacy')}
          >
            {isPrivacy ? 'Terms of Service' : 'Privacy Policy'}
          </button>
          {onOpenContact && (
            <button type="button" className="btn btn-sm" onClick={onOpenContact}>
              Contact
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={onBack}>
            <ArrowLeft size={14} /> Back to {appName}
          </button>
        </div>
      </header>

      <article
        className="card"
        style={{
          padding: '2rem 2rem 2.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
          lineHeight: 1.65,
          color: 'var(--text-secondary)',
        }}
      >
        <div>
          <h1 className="display-title" style={{ margin: 0, fontSize: '1.85rem', color: '#f4e8d2' }}>
            {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
          </h1>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Effective Date: {EFFECTIVE_DATE}
          </div>
        </div>

        {isPrivacy ? (
          <PrivacyContent appName={appName} onOpenContact={onOpenContact} />
        ) : (
          <TermsContent appName={appName} onOpenContact={onOpenContact} />
        )}
      </article>
    </div>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
    <h2 className="display-title" style={{ margin: 0, fontSize: '1.15rem', color: '#efe0c2' }}>
      {title}
    </h2>
    <div style={{ fontSize: '0.94rem' }}>{children}</div>
  </section>
);

const ContactLink: React.FC<{ onOpenContact?: () => void; children?: React.ReactNode }> = ({
  onOpenContact,
  children = 'Contact page',
}) => (
  <a
    href="/contact"
    style={{ color: '#c49852' }}
    onClick={(e) => {
      if (onOpenContact) {
        e.preventDefault();
        onOpenContact();
      }
    }}
  >
    {children}
  </a>
);

const PrivacyContent: React.FC<{ appName: string; onOpenContact?: () => void }> = ({ appName, onOpenContact }) => (
  <>
    <p style={{ margin: 0, fontSize: '0.95rem' }}>
      {appName} (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;) operates the {appName} web application for
      hosting and playing online social deduction games. This Privacy Policy explains what information we collect,
      how we use it, and the choices you have.
    </p>

    <Section title="1. Information We Collect">
      <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
        <li>
          <strong>Account &amp; Profile Information:</strong> When you create an account, we store your email address,
          your chosen display name, optional pronouns, and (if you register with a password) a salted cryptographic
          password hash. You are never required to use your real name as your display name.
        </li>
        <li>
          <strong>Third-Party Sign-In (OAuth):</strong> If you sign in with Discord, Google, Patreon, Twitch, or Apple,
          we receive your provider account identifier and email address to authenticate you and link your account.
          For Google and Apple sign-ups, we do not pre-fill or store your real name; you choose your own table display
          name during sign-up.
        </li>
        <li>
          <strong>Patreon Membership Data:</strong> If you link or sign in with Patreon, we store your Patreon user ID,
          current supporter tier, and OAuth access token solely to verify and sync your {appName} supporter perks.
        </li>
        <li>
          <strong>Game &amp; Script Content:</strong> We store custom JSON scripts you upload to your account and
          active game room state (display names, optional pronouns, seating, votes, night notices, and in-game whisper
          or spectator chat messages) so tables can run in real time.
        </li>
        <li>
          <strong>Voice &amp; Video:</strong> Real-time audio and video streams are routed through LiveKit during
          active game sessions. {appName} does <strong>not</strong> record or store your voice or video.
        </li>
        <li>
          <strong>Browser Storage:</strong> We use local browser storage (<code>localStorage</code>) to keep you signed
          in, remember your pronouns preference, and let you rejoin an active table. We do not use third-party
          advertising cookies or cross-site tracking pixels.
        </li>
        <li>
          <strong>Usage Analytics:</strong> We use Umami Cloud, a privacy-focused, cookieless web analytics service, to
          collect aggregated, anonymized usage metrics such as page views, referral sources, browser and device type,
          and approximate country. Umami does not set cookies, does not track you across websites, and does not collect
          personally identifiable information.
        </li>
      </ul>
    </Section>

    <Section title="2. How We Use Your Information">
      <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        <li>Authenticate your account and maintain active game sessions.</li>
        <li>Send transactional emails (email verification, admin invitations, and one-time passwordless sign-in links).</li>
        <li>Sync Patreon supporter tiers and unlock associated features.</li>
        <li>Understand aggregate traffic and feature usage so we can improve performance and reliability.</li>
        <li>Maintain security, prevent abuse, and troubleshoot technical issues.</li>
      </ul>
      <p style={{ margin: '0.6rem 0 0' }}>
        We <strong>never sell</strong> your personal information and do not share your data with advertisers or data
        brokers.
      </p>
    </Section>

    <Section title="3. Service Providers &amp; Data Sharing">
      <p style={{ margin: 0 }}>
        We share only the minimum data necessary with infrastructure providers that power {appName}:
      </p>
      <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        <li><strong>Cloud Hosting &amp; Database:</strong> Hosts the application server and PostgreSQL database.</li>
        <li><strong>Resend:</strong> Delivers transactional verification, invite, and magic sign-in emails.</li>
        <li><strong>LiveKit:</strong> Routes real-time WebRTC voice and video during game sessions.</li>
        <li><strong>Umami Cloud:</strong> Provides cookieless, privacy-focused aggregate website analytics (no cookies or cross-site tracking).</li>
        <li><strong>OAuth Providers:</strong> Discord, Google, Patreon, Twitch, or Apple (only when you choose to sign in or link an account with them).</li>
      </ul>
    </Section>

    <Section title="4. Data Retention &amp; Your Choices">
      <ul style={{ margin: '0.25rem 0 0', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
        <li><strong>Edit Profile:</strong> You can update your display name and pronouns at any time from the home page.</li>
        <li><strong>Unlink Patreon:</strong> You can disconnect Patreon from your account at any time, which removes your stored Patreon token and link.</li>
        <li><strong>Delete Scripts:</strong> You can delete any saved script from your library at any time.</li>
        <li>
          <strong>Account Deletion:</strong> You may request permanent deletion of your account and associated data at
          any time through our <ContactLink onOpenContact={onOpenContact} />.
        </li>
      </ul>
    </Section>

    <Section title="5. Children&apos;s Privacy">
      <p style={{ margin: 0 }}>
        {appName} is not directed to children under 13 (or the minimum age of digital consent in your jurisdiction),
        and we do not knowingly collect personal information from children under that age. If you believe a child has
        created an account, please reach out via our <ContactLink onOpenContact={onOpenContact} /> and we will promptly
        delete it.
      </p>
    </Section>

    <Section title="6. Changes &amp; Contact">
      <p style={{ margin: 0 }}>
        We may update this Privacy Policy from time to time and will update the effective date above when we do.
        Questions or privacy requests can be submitted through our <ContactLink onOpenContact={onOpenContact} />.
      </p>
    </Section>
  </>
);

const TermsContent: React.FC<{ appName: string; onOpenContact?: () => void }> = ({ appName, onOpenContact }) => (
  <>
    <p style={{ margin: 0, fontSize: '0.95rem' }}>
      By accessing or using {appName}, you agree to these Terms of Service. If you do not agree, please do not use
      the service.
    </p>

    <Section title="1. Eligibility &amp; Accounts">
      <p style={{ margin: 0 }}>
        You must be at least 13 years old (or the minimum age required in your country) to create an account or join a
        game. You are responsible for keeping your sign-in credentials secure and for activity under your account.
        Players may join tables as guests without an account, subject to these Terms.
      </p>
    </Section>

    <Section title="2. Acceptable Conduct">
      <p style={{ margin: 0 }}>
        {appName} is a community space for social deduction games. While bluffing and deception are part of gameplay,
        you agree not to:
      </p>
      <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        <li>Harass, threaten, impersonate outside of gameplay, or direct hate speech at other players.</li>
        <li>Share illegal, explicit, or harmful content in chat, voice, video, or uploaded scripts.</li>
        <li>Attempt to disrupt, scrape, reverse-engineer, or gain unauthorized access to {appName} or other users&apos; tables.</li>
      </ul>
      <p style={{ margin: '0.5rem 0 0' }}>
        We reserve the right to suspend or terminate accounts that violate these rules.
      </p>
    </Section>

    <Section title="3. User-Uploaded Scripts &amp; Content">
      <p style={{ margin: 0 }}>
        Storytellers may upload custom JSON game scripts. You retain ownership of any original content you upload, and
        you grant {appName} a limited, non-exclusive license to store and display that script to participants in
        tables you host. You represent that you have the right to upload and share any script or content you submit.
      </p>
    </Section>

    <Section title="4. Supporter Tiers &amp; Patreon">
      <p style={{ margin: 0 }}>
        Optional paid supporter memberships (such as Supporter hosting &amp; cosmetic access) are billed and managed
        through Patreon and are subject to Patreon&apos;s terms and billing policies. Cancellations and refund requests
        are handled through Patreon. When a Patreon membership ends, your {appName} account automatically returns to
        the free tier without deleting your account.
      </p>
    </Section>

    <Section title="5. Intellectual Property">
      <p style={{ margin: 0 }}>
        {appName} is an independent virtual tabletop tool and is not affiliated with, endorsed by, or sponsored by any
        third-party board game publisher. All trademarks belong to their respective owners.
      </p>
    </Section>

    <Section title="6. Disclaimer &amp; Limitation of Liability">
      <p style={{ margin: 0 }}>
        {appName} is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without warranties of any kind,
        express or implied. We do not guarantee uninterrupted uptime or that game state will never be lost. To the
        maximum extent permitted by law, {appName} and its operators shall not be liable for any indirect, incidental,
        special, or consequential damages arising from your use of the service.
      </p>
    </Section>

    <Section title="7. Changes &amp; Contact">
      <p style={{ margin: 0 }}>
        We may update these Terms from time to time. Continued use of {appName} after updates take effect means you
        accept the revised Terms. For questions, feedback, or bug reports, use our{' '}
        <ContactLink onOpenContact={onOpenContact} />.
      </p>
    </Section>
  </>
);
