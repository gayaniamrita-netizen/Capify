import React from 'react';
import { LEADERBOARD_DATA } from '../constants/looks';
import { LEADERBOARD_CREATOR_MEDIA } from '../constants/mediaAssets';
import { OptimizedImage } from './OptimizedImage';

export const LeaderboardView: React.FC = () => {
  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 py-10">
      <div className="mb-8">
        <p className="text-xs font-semibold text-[#c8f53b]">Community</p>
        <h1 className="text-3xl font-bold mt-1">Creator Leaderboard</h1>
        <p className="text-zinc-400 text-sm mt-1">
          Top Sri Lankan creators captioning Sinhala &amp; English short-form videos.
        </p>
      </div>
      <div className="glass rounded-3xl overflow-hidden divide-y divide-white/10">
        {LEADERBOARD_DATA.map((r, idx) => {
          const avatarAsset = LEADERBOARD_CREATOR_MEDIA[idx % LEADERBOARD_CREATOR_MEDIA.length];
          return (
            <div
              key={r.rank}
              className="p-4 sm:px-6 flex items-center justify-between gap-4 hover:bg-white/5 transition"
            >
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                <div
                  className={`w-8 h-8 rounded-full font-extrabold text-sm flex items-center justify-center tabular-nums shrink-0 ${
                    r.rank === 1 ? 'bg-[#c8f53b] text-black' : 'bg-white/10 text-white'
                  }`}
                >
                  {r.rank}
                </div>
                <OptimizedImage
                  asset={avatarAsset}
                  eager={idx < 3}
                  altOverride={`${r.name} portrait`}
                  className="w-11 h-11 rounded-full overflow-hidden border border-white/15 shrink-0"
                  imgClassName="object-cover object-top"
                />
                <div className="min-w-0">
                  <div className="font-bold text-white text-sm sm:text-base truncate">{r.name}</div>
                  <div className="text-xs text-zinc-400 truncate">{r.handle}</div>
                </div>
              </div>
              <div className="flex items-center gap-4 sm:gap-8 text-right tabular-nums shrink-0">
                <div>
                  <div className="font-bold text-white text-sm">{r.videos}</div>
                  <div className="text-[11px] text-zinc-500">videos</div>
                </div>
                <div>
                  <div className="font-bold text-[#c8f53b] text-sm">{r.hours}h</div>
                  <div className="text-[11px] text-zinc-500">edited</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
};
