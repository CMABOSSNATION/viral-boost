import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { FEATURES } from './lib/features';
import { Protected } from './lib/auth';
import { PlayerProvider } from './lib/player';
import { YouTubeDockProvider } from './lib/ytdock';
import { Layout } from './components/Layout';
import { PublicLayout } from './components/PublicLayout';
import BulkSms from './pages/BulkSms';
import PublicMarket from './pages/public/PublicMarket';
import PublicArtist from './pages/public/PublicArtist';
import PublicCharts from './pages/public/PublicCharts';
import PublicCasting from './pages/public/PublicCasting';
import PublicCastingPost from './pages/public/PublicCastingPost';
import CastingNew from './pages/CastingNew';
import MyCasting from './pages/MyCasting';
import Unsubscribe from './pages/public/Unsubscribe';
import PublicGigs from './pages/public/PublicGigs';
import PublicGig from './pages/public/PublicGig';
import GigNew from './pages/GigNew';
import MyGigs from './pages/MyGigs';
import GigThread from './pages/GigThread';
import PublicServices from './pages/public/PublicServices';
import PublicService from './pages/public/PublicService';
import PublicProvider from './pages/public/PublicProvider';
import GigsHub from './pages/GigsHub';
import ServiceNew from './pages/ServiceNew';
import MyServices from './pages/MyServices';
import LandingSms from './pages/public/LandingSms';
import LandingArtists from './pages/public/LandingArtists';
import LandingMusic from './pages/public/LandingMusic';
import LandingHire from './pages/public/LandingHire';
import LandingSkills from './pages/public/LandingSkills';
import LandingMarket from './pages/public/LandingMarket';
import LandingEarn from './pages/public/LandingEarn';
import LandingSocial from './pages/public/LandingSocial';

// Every page is code-split: a visitor reading the pricing page never downloads the dashboard, charts or admin console.
const page = <T extends Record<string, any>>(load: () => Promise<T>, name: keyof T = 'default') => lazy(() => load().then((m) => ({ default: m[name] })));
const Home = page(() => import('./pages/public/Home')), HowItWorks = page(() => import('./pages/public/HowItWorks')), Features = page(() => import('./pages/public/Features'));
const Coins = page(() => import('./pages/public/Coins')), Pricing = page(() => import('./pages/public/Pricing')), BusinessPage = page(() => import('./pages/public/Business'));
const Creators = page(() => import('./pages/public/Creators')), Faq = page(() => import('./pages/public/Faq')), Contact = page(() => import('./pages/public/Contact'));
const Terms = page(() => import('./pages/public/Legal'), 'Terms'), Privacy = page(() => import('./pages/public/Legal'), 'Privacy'), NotFound = page(() => import('./pages/public/NotFound'));
const Login = page(() => import('./pages/Auth'), 'Login'), Register = page(() => import('./pages/Auth'), 'Register'), VerifyEmail = page(() => import('./pages/Auth'), 'VerifyEmail');
const ForgotPassword = page(() => import('./pages/Auth'), 'ForgotPassword'), ResetPassword = page(() => import('./pages/Auth'), 'ResetPassword');
const Dashboard = page(() => import('./pages/Dashboard')), Shop = page(() => import('./pages/Shop')), Wallet = page(() => import('./pages/Wallet')), Notifications = page(() => import('./pages/Notifications'));
const Admin = page(() => import('./pages/Admin')), Discover = page(() => import('./pages/Discover')), Referrals = page(() => import('./pages/Referrals')), Plans = page(() => import('./pages/Plans'));
const Analytics = page(() => import('./pages/Business')), Social = page(() => import('./pages/Social'));
const MyCampaigns = page(() => import('./pages/MyCampaigns')), CampaignForm = page(() => import('./pages/MyCampaigns'), 'CampaignForm'), CampaignStats = page(() => import('./pages/MyCampaigns'), 'CampaignStats');
const CampaignReview = page(() => import('./pages/MyCampaigns'), 'CampaignReview');
const VideoHome = page(() => import('./pages/public/Video'), 'VideoHome'), VideoSeg = page(() => import('./pages/public/Video'), 'VideoSeg'), VideoWatch = page(() => import('./pages/public/Video'), 'VideoWatch');
const VideoSearch = page(() => import('./pages/public/Video'), 'VideoSearch'), VideoChannel = page(() => import('./pages/public/Video'), 'VideoChannel'), VideoDownload = page(() => import('./pages/public/Video'), 'VideoDownload');
const DocsHub = page(() => import('./pages/public/Docs'), 'default'), DocsHubInApp = page(() => import('./pages/public/Docs'), 'DocsHubInApp'), DocPage = page(() => import('./pages/public/Docs'), 'DocPage'), DocVerify = page(() => import('./pages/public/Docs'), 'DocVerify');
const StampPage = page(() => import('./pages/public/Docs'), 'StampPage'), InvoicePage = page(() => import('./pages/public/Docs'), 'InvoicePage'), QuotationPage = page(() => import('./pages/public/Docs'), 'QuotationPage'), CertificatePage = page(() => import('./pages/public/Docs'), 'CertificatePage');
const StampPageInApp = page(() => import('./pages/public/Docs'), 'StampPageInApp'), InvoicePageInApp = page(() => import('./pages/public/Docs'), 'InvoicePageInApp'), QuotationPageInApp = page(() => import('./pages/public/Docs'), 'QuotationPageInApp'), CertificatePageInApp = page(() => import('./pages/public/Docs'), 'CertificatePageInApp');
const CardReturn = page(() => import('./pages/CardReturn'), 'default');
const ReceiptsPage = page(() => import('./pages/public/Receipts'), 'default'), ReceiptVerify = page(() => import('./pages/public/Receipts'), 'ReceiptVerify'), ReceiptsInApp = page(() => import('./pages/public/Receipts'), 'ReceiptsInApp');
const AlbumPage = page(() => import('./pages/AlbumPage'));
const MusicShell = page(() => import('./components/MusicShell'), 'MusicShell');
const MusicAppHome = page(() => import('./pages/MusicApp'), 'MusicAppHome'), MusicAppSearch = page(() => import('./pages/MusicApp'), 'MusicAppSearch'), MusicAppYou = page(() => import('./pages/MusicApp'), 'MusicAppYou'), MusicAppStudio = page(() => import('./pages/MusicApp'), 'MusicAppStudio'), MusicAppLogin = page(() => import('./pages/MusicApp'), 'MusicAppLogin'), MusicAppRegister = page(() => import('./pages/MusicApp'), 'MusicAppRegister');
const Library = page(() => import('./pages/Library'));
const PlaylistPage = page(() => import('./pages/PlaylistPage'));
const Tools = page(() => import('./pages/public/Tools'));
const PublicSongs = page(() => import('./pages/public/Songs'));
const PublicSong = page(() => import('./pages/public/Song')), PublicItem = page(() => import('./pages/public/Item'));
const Orders = page(() => import('./pages/Orders')), Earnings = page(() => import('./pages/Earnings'));
const Market = page(() => import('./pages/Market')), MarketItem = page(() => import('./pages/MarketItem')), MarketSell = page(() => import('./pages/MarketSell'));
const Music = page(() => import('./pages/Music')), MusicStudio = page(() => import('./pages/MusicStudio'));
const Surveys = page(() => import('./pages/Surveys')), SurveyRunner = page(() => import('./pages/Surveys'), 'SurveyRunner');
const Promote = page(() => import('./pages/Promote')), DiscoverHub = page(() => import('./pages/DiscoverHub')), Settings = page(() => import('./pages/Settings'));
const SupportPage = page(() => import('./pages/public/Contact'));

const Loading = () => <p role="status" className="p-8 text-center text-sm text-slate-500">Loading…</p>;

export default function App() {
  return (
    <PlayerProvider><YouTubeDockProvider>
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/features" element={<Features />} />
          <Route path="/coins" element={<Coins />} />
          {FEATURES.socialPromos && <Route path="/pricing" element={<Pricing />} />}
          {FEATURES.socialPromos && <><Route path="/business" element={<BusinessPage />} /><Route path="/creators" element={<Creators />} /></>}
          <Route path="/tools" element={<Tools />} />
          <Route path="/playlist/:id" element={<PlaylistPage />} />
          <Route path="/album/:id" element={<AlbumPage />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/documents" element={<DocsHub />} />
          <Route path="/documents/stamp" element={<StampPage />} />
          <Route path="/documents/invoice" element={<InvoicePage />} />
          <Route path="/documents/quotation" element={<QuotationPage />} />
          <Route path="/documents/certificate" element={<CertificatePage />} />
          <Route path="/verify" element={<DocVerify />} />
          <Route path="/verify/:code" element={<DocVerify />} />
          <Route path="/receipts" element={<ReceiptsPage />} />
          <Route path="/receipts/verify" element={<ReceiptVerify />} />
          <Route path="/receipts/verify/:code" element={<ReceiptVerify />} />
          {FEATURES.youtubeVideo && <><Route path="/video" element={<VideoHome />} /><Route path="/video/search" element={<VideoSearch />} /><Route path="/video/download" element={<VideoDownload />} /><Route path="/video/channel/:id" element={<VideoChannel />} /><Route path="/video/:seg" element={<VideoSeg />} /><Route path="/video/:id/:slug" element={<VideoWatch />} /></>}
          <Route path="/songs" element={<PublicSongs />} />
          <Route path="/bulk-sms" element={<BulkSms />} />
          <Route path="/bulk-sms-uganda" element={<LandingSms />} />
          <Route path="/promote-music-uganda" element={<LandingArtists />} />
          <Route path="/ugandan-music" element={<LandingMusic />} />
          <Route path="/hire-services-uganda" element={<LandingHire />} />
          <Route path="/earn-with-your-skills-uganda" element={<LandingSkills />} />
          <Route path="/online-marketplace-uganda" element={<LandingMarket />} />
          {FEATURES.socialPromos && <><Route path="/earn-money-online-uganda" element={<LandingEarn />} /><Route path="/social-media-marketing-uganda" element={<LandingSocial />} /></>}
          <Route path="/marketplace" element={<PublicMarket />} />
          <Route path="/artist/:key" element={<PublicArtist />} />
          <Route path="/charts" element={<PublicCharts />} />
          <Route path="/unsubscribe" element={<Unsubscribe />} />
          <Route path="/casting" element={<PublicCasting />} />
          <Route path="/gigs" element={<PublicGigs />} />
          <Route path="/services" element={<PublicServices />} />
          <Route path="/service/:id" element={<PublicService />} />
          <Route path="/provider/:username" element={<PublicProvider />} />
          <Route path="/gig/:id" element={<PublicGig />} />
          <Route path="/casting/:id" element={<PublicCastingPost />} />
          <Route path="/song/:id" element={<PublicSong />} />
          <Route path="/item/:id" element={<PublicItem />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="/m" element={<MusicShell />}>
          <Route index element={<MusicAppHome />} />
          <Route path="search" element={<MusicAppSearch />} />
          <Route path="library" element={<Library />} />
          <Route path="library/playlist/:id" element={<PlaylistPage />} />
          <Route path="playlist/:id" element={<PlaylistPage />} />
          <Route path="album/:id" element={<AlbumPage />} />
          <Route path="artist/:key" element={<PublicArtist />} />
          <Route path="you" element={<MusicAppYou />} />
          <Route path="studio" element={<MusicAppStudio />} />
          <Route path="login" element={<MusicAppLogin />} />
          <Route path="register" element={<MusicAppRegister />} />
          <Route path="*" element={<Navigate to="/m" replace />} />
        </Route>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<Protected><Layout /></Protected>}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/discover" element={FEATURES.socialPromos ? <Discover /> : <DiscoverHub />} />
          <Route path="/promote" element={<Promote />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/support" element={<SupportPage />} />
          {FEATURES.socialPromos && <>
            <Route path="/campaigns" element={<MyCampaigns />} />
            <Route path="/campaigns/new" element={<CampaignForm />} />
            <Route path="/campaigns/:id/edit" element={<CampaignForm />} />
            <Route path="/campaigns/:id/stats" element={<CampaignStats />} />
            <Route path="/campaigns/:id/review" element={<CampaignReview />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/referrals" element={<Referrals />} />
            <Route path="/social" element={<Social />} />
            <Route path="/surveys" element={<Surveys />} />
            <Route path="/surveys/:id" element={<SurveyRunner />} />
          </>}
          <Route path="/plans" element={<Plans />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/wallet" element={<Wallet />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/orders" element={<Orders />} />
          <Route path="/earnings" element={FEATURES.withdrawals ? <Earnings /> : <Navigate to="/wallet" replace />} />
          <Route path="/market" element={<Market />} />
          <Route path="/market/sell" element={<MarketSell />} />
          <Route path="/market/:id" element={<MarketItem />} />
          <Route path="/music" element={<Music />} />
          <Route path="/sms" element={<BulkSms />} />
          <Route path="/gigs-home" element={<GigsHub />} />
          <Route path="/my-receipts" element={<ReceiptsInApp />} />
          <Route path="/my-card/:id" element={<CardReturn />} />
          <Route path="/library" element={<Library />} />
          <Route path="/library/playlist/:id" element={<PlaylistPage />} />
          <Route path="/my-documents" element={<DocsHubInApp />} />
          <Route path="/my-documents/stamp" element={<StampPageInApp />} />
          <Route path="/my-documents/invoice" element={<InvoicePageInApp />} />
          <Route path="/my-documents/quotation" element={<QuotationPageInApp />} />
          <Route path="/my-documents/certificate" element={<CertificatePageInApp />} />
          <Route path="/my-documents/:id" element={<DocPage />} />
          <Route path="/post-service" element={<ServiceNew />} />
          <Route path="/edit-service/:id" element={<ServiceNew />} />
          <Route path="/my-services" element={<MyServices />} />
          <Route path="/post-gig" element={<GigNew />} />
          <Route path="/my-gigs" element={<MyGigs />} />
          <Route path="/gig-offer/:id" element={<GigThread />} />
          <Route path="/post-casting" element={<CastingNew />} />
          <Route path="/my-casting" element={<MyCasting />} />
          <Route path="/music/upload" element={<MusicStudio />} />
          <Route path="/admin" element={<Admin />} />
        </Route>
      </Routes>
    </Suspense>
    </YouTubeDockProvider></PlayerProvider>
  );
}
