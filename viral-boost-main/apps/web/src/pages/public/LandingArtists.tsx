import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { fmtCount } from '../../lib/player';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { Faqs, Points, Steps, type QA } from '../../components/Landing';

const FAQ: QA[] = [
  { q: 'Is it free to upload my music?', a: 'Yes. Artists we approve can upload songs for free. Fans can stream and download them for free.' },
  { q: 'How do I earn from my music?', a: 'Fans can gift you any amount straight from MTN MoMo or Airtel Money, even without an account. The gift is added to your wallet minus a small service fee, and you can spend it on VIRAL BOOST, for example to boost an item, send bulk SMS or make documents.' },
  { q: 'Do you sell fake streams or followers?', a: 'No. Promotion on VIRAL BOOST is done by real members who choose to listen, like or follow. There are no bots and no automation, and we do not promise follower counts.' },
  { q: 'How do I get approved as an artist?', a: 'Create a free account and apply as an artist from the Music section. We review each application so the platform stays real. Upload only music you own or are allowed to share.' },
  { q: 'When do I get paid?', a: 'Gifts reach your VIRAL BOOST wallet as soon as the fan\'s payment is confirmed. Withdrawals to mobile money are not available at the moment, so your balance stays in your wallet until you use it.' },
  { q: 'Can I find actors, dancers or video crew for my video?', a: 'Yes. Approved artists can post casting calls that go live straight away. People apply through VIRAL BOOST and you see their details, so your phone number is never public.' },
];

export default function LandingArtists() {
  useSeo('/promote-music-uganda');
  const charts = useQuery({ queryKey: ['charts-landing'], staleTime: 300_000, queryFn: () => api<{ artists: { rank: number; name: string; key: string; weekPlays: number }[] }>('/music/charts') }).data;
  const fee = useQuery({ queryKey: ['pay-config-landing'], staleTime: 300_000, queryFn: () => api<{ commissionPercent: number }>('/pay/config') }).data?.commissionPercent;
  const top = charts?.artists.slice(0, 5) ?? [];
  return (
    <>
      <PageHero eyebrow="For artists" title="Promote your music in Uganda" intro="Upload your songs free, get your own artist page to share, let fans gift you straight from mobile money, and grow with real listeners. No fake streams.">
        <Link to="/register" className="btn-primary">Join as an artist<Arrow /></Link><Link to="/charts" className="btn-ghost">See the weekly chart</Link></PageHero>
      <Section eyebrow="How it works" title="From upload to your first gift">
        <Steps items={[{ t: 'Apply and upload', d: 'Create a free account and apply as an artist. Once approved, upload your songs and cover art for free.' }, { t: 'Share your page', d: 'Every artist gets a public page with their songs and a gift button. Share the link on WhatsApp and anywhere your fans are.' }, { t: 'Get gifts and listeners', d: 'Fans listen and download free, and can gift you from MTN MoMo or Airtel Money with no account.' }]} />
      </Section>
      <Section tone="soft" eyebrow="What you get" title="Everything an independent artist needs">
        <Points items={[
          { t: 'Your own artist page', d: 'Songs, play counts, a gift button and a share button, with a link that works on any phone.' },
          { t: 'Gifts from fans', d: `Fans gift any amount from mobile money, signed in or not.${fee !== undefined ? ` VIRAL BOOST keeps ${fee}% as a service fee.` : ''}` },
          { t: 'A weekly chart', d: 'The most-played songs and artists of the last 7 days, built from real listens.' }, { t: 'Paid promotion by real people', d: 'Promote a link to your video or post and members choose to view, like or follow. No bots.' },
          { t: 'Casting calls', d: 'Need dancers, actors or video crew? Post a call and let people apply.' }, { t: 'Sell your side hustle', d: 'List merch, beats or studio time in the marketplace, or sell packages like "Wedding MC" in Services, with payment held until the job is done.' },
        ]} />
      </Section>
      {!!top.length && (
        <Section eyebrow="On VIRAL BOOST now" title="Top artists this week">
          <ol className="grid gap-3 sm:grid-cols-2">{top.map((a) => <li key={a.key}><Link to={`/artist/${a.key}`} className="panel flex items-center justify-between gap-3"><span className="font-bold">{a.rank}. {a.name}</span><span className="text-sm text-slate-500">{fmtCount(a.weekPlays)} plays this week</span></Link></li>)}</ol>
        </Section>)}
      <Section tone="soft" eyebrow="More ways to earn" title="Earn while you grow" intro={<>Browse <Link className="font-semibold underline" to="/casting">casting calls</Link> and <Link className="font-semibold underline" to="/gigs">gigs</Link>, or sell your skills as a <Link className="font-semibold underline" to="/services">service</Link>.</>} />
      <Section eyebrow="Questions" title="Artist FAQ"><Faqs id="artists" items={FAQ} /></Section>
      <CtaBand title="Put your music in front of Uganda" body="Free to join. Upload, share your link and get your first gift." primary={{ to: '/register', label: 'Join as an artist' }} secondary={{ to: '/songs', label: 'Hear the music first' }} />
    </>
  );
}
