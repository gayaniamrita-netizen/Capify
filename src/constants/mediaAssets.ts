export interface MediaAsset {
  id: string;
  webp: string;
  fallback: string;
  width: number;
  height: number;
  alt: string;
  focalClass?: string;
}

export const SITE_MEDIA: Record<
  | 'heroKitchen'
  | 'deckPodcast'
  | 'deckStreetfood'
  | 'deckTech'
  | 'studioEditing'
  | 'liveVocal',
  MediaAsset
> = {
  heroKitchen: {
    id: 'hero-kitchen',
    webp: '/src/assets/images/hero_kitchen_creator.webp',
    fallback: '/src/assets/images/hero_kitchen_creator_1796459768313.jpg',
    width: 720,
    height: 1280,
    alt: 'South Asian food creator filming a cooking reel in a warm kitchen',
    focalClass: 'object-cover object-center',
  },
  deckPodcast: {
    id: 'deck-podcast',
    webp: '/src/assets/images/look_deck_podcast.webp',
    fallback: '/src/assets/images/look_deck_podcast_1796459769763.jpg',
    width: 600,
    height: 800,
    alt: 'South Asian creator speaking into a studio condenser podcast microphone',
    focalClass: 'object-cover object-top',
  },
  deckStreetfood: {
    id: 'deck-streetfood',
    webp: '/src/assets/images/look_deck_streetfood.webp',
    fallback: '/src/assets/images/look_deck_streetfood_1796459769546.jpg',
    width: 600,
    height: 800,
    alt: 'Smiling Sri Lankan creator holding a tasting plate at an evening Colombo street food market',
    focalClass: 'object-cover object-top',
  },
  deckTech: {
    id: 'deck-tech',
    webp: '/src/assets/images/look_deck_tech_creator.webp',
    fallback: '/src/assets/images/look_deck_tech_creator_1796459768278.jpg',
    width: 600,
    height: 800,
    alt: 'Asian tech creator reviewing a smartphone at a dark minimalist desk setup',
    focalClass: 'object-cover object-top',
  },
  studioEditing: {
    id: 'studio-editing',
    webp: '/src/assets/images/section_studio_editing.webp',
    fallback: '/src/assets/images/section_studio_editing_1796459771256.jpg',
    width: 1280,
    height: 720,
    alt: 'Asian video editor editing a vertical reel timeline at a dual-monitor studio desk',
    focalClass: 'object-cover object-center',
  },
  liveVocal: {
    id: 'live-vocal',
    webp: '/src/assets/images/section_live_vocal.webp',
    fallback: '/src/assets/images/section_live_vocal_1796459770420.jpg',
    width: 1280,
    height: 720,
    alt: 'Sri Lankan creator recording Sinhala voiceover into a microphone beside a mobile waveform monitor',
    focalClass: 'object-cover object-center',
  },
};

export const LOOK_DECK_MEDIA: MediaAsset[] = [
  SITE_MEDIA.heroKitchen,
  SITE_MEDIA.deckPodcast,
  SITE_MEDIA.deckStreetfood,
  SITE_MEDIA.deckTech,
];

export function getLookDeckMedia(index: number): MediaAsset {
  return LOOK_DECK_MEDIA[Math.abs(index) % LOOK_DECK_MEDIA.length];
}

export const LEADERBOARD_CREATOR_MEDIA: MediaAsset[] = [
  SITE_MEDIA.deckPodcast,
  SITE_MEDIA.heroKitchen,
  SITE_MEDIA.studioEditing,
  SITE_MEDIA.deckTech,
  SITE_MEDIA.liveVocal,
];
