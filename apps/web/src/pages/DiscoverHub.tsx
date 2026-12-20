import { PageTitle } from '../components/Ui';
import { MusicSpotlight } from '../components/MusicSpotlight';
import { MarketSpotlight } from '../components/MarketPromo';
import { GigsCard } from '../components/GigsPromo';

/** Discover: what is new across music, the marketplace and gigs. (The old task-based Discover page is kept in pages/Discover.tsx and returns with FEATURES.socialPromos.) */
export default function DiscoverHub() {
  return (
    <div className="space-y-4 px-3 sm:px-5">
      <PageTitle title="Discover" sub="What is new on VIRAL BOOST today." />
      <MusicSpotlight libraryTo="/music" />
      <MarketSpotlight />
      <GigsCard to="/gigs-home" />
    </div>
  );
}
