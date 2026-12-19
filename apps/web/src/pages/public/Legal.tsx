import { useSeo } from '../../seo/useSeo';
import site from '../../../site.config.json';

type Block = string | string[];
interface Sec { id: string; title: string; body: Block[] }

function LegalDoc({ path, title, sections }: { path: string; title: string; sections: Sec[] }) {
  useSeo(path);
  return (
    <div className="wrap max-w-3xl py-14 sm:py-20">
      <p className="eyebrow mb-3">Legal</p>
      <h1 className="text-4xl font-extrabold sm:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Last updated {site.lastUpdated}</p>
      {!site.legalReviewed && (
        <p role="note" className="mt-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <b>Draft for legal review.</b> This document describes how the platform is designed to work. It has not yet been reviewed by a qualified lawyer and will be finalised before public launch.
        </p>)}
      <nav aria-label="On this page" className="panel mt-8"><p className="mb-2 text-sm font-bold">On this page</p>
        <ol className="grid gap-1 text-sm sm:grid-cols-2">{sections.map((s, i) => <li key={s.id}><a className="text-brand-600 hover:underline dark:text-sun-400" href={`#${s.id}`}>{i + 1}. {s.title}</a></li>)}</ol></nav>
      <div className="mt-10 grid gap-10">
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24">
            <h2 id={`${s.id}-h`} className="text-2xl font-bold">{i + 1}. {s.title}</h2>
            <div className="mt-3 grid gap-3 text-slate-700 dark:text-slate-300">
              {s.body.map((b, j) => Array.isArray(b)
                ? <ul key={j} className="grid list-disc gap-1.5 pl-6">{b.map((li) => <li key={li}>{li}</li>)}</ul>
                : <p key={j}>{b}</p>)}
            </div>
          </section>))}
      </div>
    </div>
  );
}

const who = `${site.legalName} ("we", "us", "VIRAL BOOST")`;

export function Terms() {
  return <LegalDoc path="/terms" title="Terms and Conditions" sections={[
    { id: 'about', title: 'Who we are and what these terms cover', body: [
      `VIRAL BOOST is a promotion marketplace operated by ${who}, based in ${site.location}. These terms apply when you visit the website or use your account.`,
      'By creating an account or using VIRAL BOOST you agree to these terms and to our Privacy Policy. If you do not agree, please do not use the service.'] },
    { id: 'eligibility', title: 'Who can use VIRAL BOOST', body: [
      'You must be at least 18 years old, or the age of majority where you live if that is higher, and able to enter a binding contract.',
      'You must give accurate information when you register and keep it up to date. You may have one personal account. Business or agency use is a separate account type that you must declare when you register.'] },
    { id: 'accounts', title: 'Your account and security', body: [
      'You are responsible for your password and for everything done through your account. Tell us promptly if you think your account has been accessed without permission.',
      'We may require email verification before rewards, purchases or campaigns are available, and we may sign you out or restrict features to protect accounts.'] },
    { id: 'coins', title: 'Your wallet', body: [
      'Your VIRAL BOOST wallet holds money in Ugandan shillings (UGX). It is funded by money you add with mobile money, by what you earn from tasks, marketplace sales and gifts, and by refunds.',
      ['You can use your wallet to run campaigns, boost marketplace items and gift artists, or request a withdrawal to MTN Mobile Money or Airtel Money. Withdrawals have a minimum amount, are reviewed by us, and are paid to the mobile money number you provide.', 'Marketplace payments are held by VIRAL BOOST until the buyer confirms delivery, or until the automatic release date shown in the order. If there is a dispute, we review it and decide whether to pay the seller or refund the buyer.', 'We charge fees where shown before you confirm: a service fee on campaign budgets, a commission on marketplace sales and on gifts to artists. The percentages are set by VIRAL BOOST and shown in the app.', 'Every movement of money is recorded in a ledger. Entries are never edited. If we correct an error we add a new compensating entry and record it in an audit trail. We may adjust balances to correct mistakes or reverse amounts obtained through rule violations.']] },
    { id: 'earning', title: 'Earning rules and prohibited conduct', body: [
      'Rewards are paid only after an activity has been verified by our systems. Opening a link is not enough. Reward amounts, limits and conditions are shown in the app and may change for future activities.',
      'You must not:',
      ['create multiple accounts, or use someone else\u2019s account, to collect rewards', 'use bots, scripts, emulators, VPN or proxy tricks, or any automation to complete tasks or hide your identity', 'give false survey answers or rush through tasks to collect rewards', 'manipulate referrals, for example by inviting your own accounts', 'attempt to access, probe or disrupt the service or other users\u2019 data'],
      'If we reasonably believe these rules were broken we may withhold or reverse rewards, suspend or close the account, and remove related campaigns.'] },
    { id: 'campaigns', title: 'Campaigns and advertisers', body: [
      'You may promote only content you have the right to promote, that is lawful, truthful and not misleading. Campaigns are reviewed before they go live and we may reject, pause or cancel any campaign, for example after reports from members.',
      ['Campaign budgets are held from your wallet when you submit the campaign. Unused budget is returned to your wallet when the campaign ends, is cancelled or is rejected.', 'Each approved action uses the member reward plus a platform fee. The cost per action is shown before you submit.', 'You must not promote illegal goods or services, hateful, violent, sexual or deceptive content, malware, or anything that infringes others\u2019 rights.'],
      'Campaigns ask real members to open your public link and, if you choose, like, follow, subscribe, comment or share with their own accounts. Members hand in proof and you approve or reject each claim; claims you leave alone are approved automatically after the review period shown in the campaign form. We do not use bots or automation and we cannot see inside other platforms, so we do not guarantee any number of likes, follows, comments, shares, views, sales or any other result. Third-party platforms have their own rules about promoted or incentivised engagement; you are responsible for complying with them.'] },
    { id: 'payments', title: 'Payments', body: [
      'You can add money and buy plans with MTN Mobile Money and Airtel Money in Ugandan shillings (UGX) through our payment provider. Amounts are shown before you pay.',
      ['Money or plans are added only after the payment provider confirms the payment. A payment prompt on your phone, or a page showing "pending", is not confirmation.', 'If a payment fails, expires or is not approved, nothing is added and we do not keep the money for that attempt.', 'Money you add to your wallet is not refundable to your mobile money once credited, but you can withdraw your balance. Exceptions apply where the law requires it or where we made an error. If you were charged but not credited, contact us with your receipt reference and we will investigate.', 'You are responsible for your own taxes and for any charges your mobile money provider applies.']] },
    { id: 'cards', title: 'Card payments (outside Uganda)', body: [
      'Customers outside Uganda can add money with Visa or Mastercard in US dollars. The amount in dollars and the amount added to your wallet in UGX are shown before you pay, and the amount added is fixed when you start the payment.',
      ['You enter your card details only on our payment provider\u2019s secure page. We never see or store your card number.', 'Money is added only after the payment provider confirms the payment. If a card payment fails or is not completed, nothing is added.', 'Money added by card can be spent on VIRAL BOOST but cannot be withdrawn. Your first card payment, and the total you can add per day, are limited.', 'If a card payment is disputed, reversed or refunded by your bank or card issuer, we may remove the matching amount from your wallet, and we may limit or suspend your account while the dispute is open.', 'Card payments carry the processing fee of our payment provider, which is included in the amount of wallet money you receive per dollar.']] },
    { id: 'plans', title: 'Subscription plans', body: [
      'Plans give access to higher limits and features for a fixed period that you pay for in advance. Plans do not renew automatically and we never charge you without your approval.',
      'Paying again for the same plan adds a further period after your current one. Switching to a different plan starts the new plan immediately and ends the old one, with no refund or credit for unused time. If a plan ends, your account returns to the Free plan.'] },
    { id: 'thirdparty', title: 'Other platforms and connected accounts', body: [
      'VIRAL BOOST is not affiliated with, endorsed by or sponsored by TikTok, YouTube, Google, Facebook, Instagram, Meta or X. Their names belong to their owners, and your use of those services is governed by their own terms.',
      'You may connect accounts using each platform\u2019s official sign-in. We request read-only access, never ask for your passwords, and never post, message, follow or like on your behalf. You can disconnect at any time. Figures reported by another platform are shown as reported by that platform and may be incomplete or delayed.'] },
    { id: 'suspension', title: 'Suspension and closing accounts', body: [
      'We may suspend or close accounts, remove content, or withhold rewards where these terms are broken, where the law requires it, or to protect members and the service. We will tell you why where we reasonably can.',
      'You may stop using VIRAL BOOST at any time. To close your account or ask us to delete your data, contact us. Before closing, withdraw any balance you want to keep. We will pay out a remaining balance on request unless it is held for a dispute or an investigation.'] },
    { id: 'liability', title: 'Availability and liability', body: [
      'We work to keep VIRAL BOOST available and accurate, but the service is provided "as is" and may be interrupted for maintenance, provider outages or events outside our control.',
      'To the extent the law allows, we are not liable for indirect or consequential loss, lost profits or lost business, or for results of campaigns on third-party platforms. Nothing in these terms limits liability that cannot be limited by law.'] },
    { id: 'changes', title: 'Changes to these terms', body: ['We may update these terms. If a change materially affects you we will tell you in the app or by email before it applies. Continuing to use VIRAL BOOST after a change means you accept it.'] },
    { id: 'law', title: 'Governing law and contact', body: [
      'These terms are governed by the laws of Uganda, and the courts of Uganda have jurisdiction, unless mandatory consumer law where you live says otherwise.',
      `Questions about these terms: ${site.supportEmail}.`] },
  ]} />;
}

export function Privacy() {
  return <LegalDoc path="/privacy" title="Privacy Policy" sections={[
    { id: 'who', title: 'Who is responsible for your data', body: [
      `${who} is the controller of the personal data described here. You can reach us at ${site.supportEmail} or by post at ${site.location}.`,
      'We process personal data under applicable data protection law, including the Data Protection and Privacy Act, 2019 of Uganda, and similar laws where our members live.'] },
    { id: 'collect', title: 'What we collect', body: [
      ['Account details: name, username, email, country, optional phone number, password (stored only as a one-way hash), referral code and account type.', 'Activity: campaigns you create or join, task and survey responses, rewards, wallet ledger entries, notifications and support messages.', 'Payments: your mobile money number, network, amount and payment reference. We never see your mobile money PIN and we do not store card details.', 'Connected accounts: if you connect a social account we store the account ID, handle or display name, public counts the platform reports, and encrypted access tokens. We request read-only access.', 'Technical and security data: a hashed form of your IP address and device information to detect duplicate accounts and abuse, plus a session record to keep you signed in.']] },
    { id: 'why', title: 'Why we use it', body: [
      ['To run your account, wallet and campaigns, and to verify tasks and pay rewards (contract).', 'To detect fraud, prevent abuse and keep the platform safe (legitimate interests, and legal obligations).', 'To process payments and meet accounting and legal requirements (contract and legal obligation).', 'To reply to your messages and send service notices such as verification and security emails (contract and legitimate interests).', 'To send optional marketing only if you opt in. You can change this in your settings at any time (consent).'],
      'We do not sell your personal data and we do not use it to show third-party advertising.'] },
    { id: 'cookies', title: 'Cookies and tracking', body: [
      'We use one essential cookie to keep you signed in, and we remember your light or dark theme choice on your device. We do not use advertising cookies, cross-site tracking or third-party analytics.',
      'If the security check on our forms is switched on, Cloudflare Turnstile may run to tell people from bots.'] },
    { id: 'sharing', title: 'Who we share data with', body: [
      'We share data only with service providers that help us run VIRAL BOOST, and only as needed:',
      ['Our payment provider, to collect and confirm mobile money and card payments. Card details are entered on the provider\u2019s page and are never stored by us.', 'Cloudflare, which hosts the application, database and file storage.', 'An email delivery provider, to send verification, reset and notification emails.', 'The social platforms you choose to connect, which receive an authorisation request from you.', 'Authorities or advisers where the law requires it or to protect rights and safety.'],
      'Other members see only what you choose to publish, such as your campaign content and your username. Advertisers see aggregated campaign results, not your identity.'] },
    { id: 'transfers', title: 'Where data is processed', body: ['Our hosting providers operate globally, so your data may be processed outside Uganda. Where this happens we rely on contractual and technical safeguards appropriate to the law that applies.'] },
    { id: 'retention', title: 'How long we keep data', body: [
      'We keep account data while your account is open. We keep ledger, payment and audit records for as long as needed to meet legal, tax and fraud-prevention requirements, even after an account is closed. Contact messages are kept while we need them to handle your request. Expired sign-in sessions and verification links are deleted automatically.'] },
    { id: 'rights', title: 'Your rights', body: [
      'You can ask to see the data we hold about you, correct it, delete it, restrict or object to some processing, receive a copy, or withdraw consent. You can also complain to the data protection regulator where you live.',
      `To make a request, write to ${site.supportEmail} and choose the topic "Privacy request" on our Contact page. We may need to confirm your identity first. Some records must be kept by law even if you ask for deletion.`] },
    { id: 'security', title: 'How we protect data', body: [
      'We hash passwords, encrypt connected-account tokens, protect sessions, rate-limit sensitive actions, keep an audit trail of administrator actions and apply strict browser security headers. No system is perfectly secure. If a breach affects your data we will notify you and the regulator as the law requires.'] },
    { id: 'casting', title: 'Casting posts and applications', body: [
      'When you apply to a casting post, we pass your message, username and the phone number you give to the person who posted it, so they can contact you. We do not show your phone number publicly.',
      'Casting posts are public. Do not put personal contact details in a post. We may hide or remove posts that break our rules.'] },
    { id: 'gigs', title: 'Gigs and services', body: [
      'When you post a gig or make an offer, the details you write are public on the gig page, except phone numbers, which are shared only between the customer and the provider after payment into escrow.',
      'Messages between a customer and a provider are stored so we can resolve disputes. We may read them when a dispute or report is opened.',
      'Reviews are public and show the reviewer\'s username, the rating and the comment. Only customers who paid for and completed an order can review.'] },
    { id: 'ads', title: 'Advertising and cookies', body: [
      'We show ads from Google AdSense on some public pages, such as the home page, FAQ and music list. We never show them on payment, wallet, SMS-order, sign-in or admin screens.',
      'Google and its partners may use cookies or similar technology to show ads based on your visits to this and other websites. You can manage or turn off personalised ads in your Google Ads Settings at adssettings.google.com. Google explains how it uses data in its own privacy policy.',
      'We do not give Google your name, phone number or payment details.'] },
    { id: 'children', title: 'Children', body: ['VIRAL BOOST is not for anyone under 18 (or the age of majority where you live). If we learn that a child has registered we will close the account and delete their data.'] },
    { id: 'changes', title: 'Changes to this policy', body: ['We will update this policy when our practices change and tell you about material changes in the app or by email.'] },
  ]} />;
}
