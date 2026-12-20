import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { fmtCount, type Track } from '../../lib/player';
import { useSeo } from '../../seo/useSeo';
import { CtaBand, PageHero, Section } from '../../components/PublicBits';
import { Arrow } from '../../components/Icons';
import { Cover } from '../../components/PlayerBar';
import { Faqs, Points, type QA } from '../../components/Landing';

const FAQ: QA[] = [
  { q: 'Is the music really free?', a: 'Yes. You can stream every song and download it for free. You do not need an account to listen.' },
  { q: 'Can I download songs?', a: 'Yes. Each song page has a download button. Please respect the artist and do not re-upload their music elsewhere without permission.' },
  { q: 'How do artists get paid?', a: 'Fans can gift artists straight from MTN MoMo or Airtel Money, with or without an account. The artist receives the gift in their wallet minus a small service fee.' },
  { q: 'Do I need an account to gift an artist?', a: 'No. Open a song, tap Gift, choose any amount and approve the prompt on your phone. Your PIN is never shared with us.' },
  { q: 'Who uploads the songs?', a: 'Artists we have approved. If you see a song that should not be there, use the report option on the song page and our team will review it.' },
  { q: 'How is the weekly chart made?', a: 'It counts real listens over the last 7 days. Each person\'s listen is counted once per song.' },
];

export default function LandingMusic() {
  useSeo('/ugandan-music');
  const q = useQuery({ queryKey: ['charts-landing-songs'], staleTime: 300_000, queryFn: () => api<{ songs: Track[] }>('/music/charts') }).data;
  const songs = q?.songs.slice(0, 10) ?? [];
  return (
    <>
      <PageHero eyebrow="Music" title="Listen to and download Ugandan music free" intro="Stream new songs from Ugandan artists, download your favourites and gift the artists you love, straight from MTN MoMo or Airtel Money. No account needed.">
        <Link to="/songs" className="btn-primary">Open the music library<Arrow /></Link><Link to="/charts" className="btn-ghost">Weekly chart</Link></PageHero>
      <Section eyebrow="This week" title="Most-played Ugandan songs" intro="The top songs on VIRAL BOOST over the last 7 days, from real listens.">
        {!songs.length && <p className="text-slate-500">No listens this week yet. <Link className="font-semibold underline" to="/songs">Play a song</Link> to start the chart.</p>}
        <ol className="grid gap-3 sm:grid-cols-2">{songs.map((t, i) => (
          <li key={t.id}><Link to={`/song/${t.id}`} className="panel flex items-center gap-3 !p-3"><span className="w-6 text-center font-display text-lg font-extrabold text-brand-600 dark:text-brand-400">{i + 1}</span><Cover src={t.cover} size={44} /><span className="min-w-0 flex-1"><b className="block truncate">{t.title}</b><span className="block truncate text-xs text-slate-500">{t.artist}</span></span><span className="shrink-0 text-xs text-slate-500">{fmtCount(t.weekPlays ?? 0)}</span></Link></li>))}</ol>
        <p className="mt-4"><Link to="/charts" className="font-semibold underline">See the full weekly chart</Link></p>
      </Section>
      <Section tone="soft" eyebrow="Why listen here" title="Free for you, fair to artists">
        <Points items={[
          { t: 'Free to stream and download', d: 'Listen as much as you like. No subscription and no sign-up.' }, { t: 'Support artists directly', d: 'Gift any amount from mobile money. No account needed. The artist is notified.' },
          { t: 'Real artists', d: 'Songs come from artists we approve, with their own artist pages.' }, { t: 'Share easily', d: 'Every song and artist has a link that works on WhatsApp and anywhere you share it.' },
        ]} />
      </Section>
      <Section eyebrow="Are you an artist?" title="Get your music heard" intro={<>Upload free, get your own page and receive gifts. Read <Link className="font-semibold underline" to="/promote-music-uganda">how to promote your music in Uganda</Link>.</>} />
      <Section tone="soft" eyebrow="Questions" title="Music FAQ"><Faqs id="music" items={FAQ} /></Section>
      <CtaBand title="Find your next favourite song" body="Free to listen. Free to download. Gift the artists you love." primary={{ to: '/songs', label: 'Start listening' }} secondary={{ to: '/register', label: 'Create a free account' }} />
    </>
  );
}
