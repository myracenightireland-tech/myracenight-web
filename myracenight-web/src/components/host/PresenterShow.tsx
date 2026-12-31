'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { SkipForward, X } from 'lucide-react';
import { Spinner } from '@/components/ui';
import Silks from '@/components/silks/Silks';
import { captionMs, footageWindow, PresenterSegment, SegmentType, Speaker, watchdogMs } from '@/lib/presenter';
import { Horse } from '@/types';

interface PresenterShowProps {
  type: SegmentType;
  load: () => Promise<PresenterSegment>;
  videoUrl?: string;
  horses: Horse[];
  muted: boolean;
  onClose: () => void;
}

const HOST_NAMES: Record<Speaker, string> = { CORNELIUS: 'Cornelius', MOSSIE: 'Mossie' };

const CONFETTI = ['#D4AF37', '#F4D03F', '#1A7A4C', '#FFFFFF', '#C0392B'];

/**
 * A presenter segment, full screen on the venue display: the two hosts on the
 * left (race footage instead for a wrap up), one scene per spoken line, captions
 * underneath. It always reaches the end by
 * itself, voice or no voice, and Escape or Close leaves it at any time.
 */
export default function PresenterShow({ type, load, videoUrl, horses, muted, onClose }: PresenterShowProps) {
  const [segment, setSegment] = useState<PresenterSegment | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let live = true;
    load().then(
      (s) => live && setSegment(s),
      (e) => live && setError(e?.message || 'The presenter is not available right now'),
    );
    return () => {
      live = false;
    };
    // One show per mount; the parent remounts it for a different segment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const next = useCallback(() => {
    if (!segment) return;
    if (index + 1 < segment.lines.length) setIndex(index + 1);
    else closeRef.current();
  }, [segment, index]);

  const line = segment?.lines[index];

  useEffect(() => {
    if (!line) return;
    const audio = audioRef.current;
    let timer: ReturnType<typeof setTimeout>;
    let done = false;
    const advance = (after: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!done) next();
      }, after);
    };

    if (!line.audioUrl || !audio) {
      advance(captionMs(line.text));
      return () => {
        done = true;
        clearTimeout(timer);
      };
    }

    const onEnded = () => advance(400);
    const onFail = () => advance(captionMs(line.text));
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onFail);
    advance(watchdogMs(line.text));
    audio.src = line.audioUrl;
    audio.play().catch((e) => {
      if (!done && e?.name !== 'AbortError') onFail();
    });
    return () => {
      done = true;
      clearTimeout(timer);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onFail);
      audio.pause();
    };
  }, [line, next]);

  const keepInWindow = () => {
    const video = videoRef.current;
    if (!video) return;
    const { from, to } = footageWindow(type, video.duration);
    if (video.currentTime < from - 0.5 || video.currentTime >= to) {
      video.currentTime = from;
      video.play().catch(() => {});
    }
  };

  const shown = (line?.horseIds || [])
    .map((id) => horses.find((h) => h.id === id))
    .filter((h): h is Horse => Boolean(h));
  const hosts = type !== 'WRAP_UP';
  const party = line?.scene === 'winner' || line?.scene === 'award';

  return (
    <div data-testid="presenter-show" role="dialog" aria-label="Presenter" className="fixed inset-0 z-[60] bg-gradient-to-br from-racing-green via-night to-racing-green-dark overflow-hidden">
      {hosts && (
        <div className="absolute inset-0 presenter-zoom">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/presenters/hosts.jpg" alt="" className="w-full h-full object-cover object-left" />
          {/* One looping clip per host, both always running so the cut is instant. The picture shows if a clip fails. */}
          {(Object.keys(HOST_NAMES) as Speaker[]).map((host) => (
            <video
              key={host}
              data-testid={`host-${host}`}
              src={`/presenters/${host.toLowerCase()}.mp4`}
              muted
              autoPlay
              loop
              playsInline
              preload="auto"
              className={`absolute inset-0 w-full h-full object-cover object-left transition-opacity duration-300 ${line?.speaker === host ? 'opacity-100' : 'opacity-0'}`}
            />
          ))}
          {/* Dims whichever host is not talking. */}
          <div className={`absolute inset-0 presenter-dim-left transition-opacity duration-500 ${line?.speaker === 'MOSSIE' ? 'opacity-100' : 'opacity-0'}`} />
          <div className={`absolute inset-0 presenter-dim-right transition-opacity duration-500 ${line?.speaker === 'CORNELIUS' ? 'opacity-100' : 'opacity-0'}`} />
        </div>
      )}
      {!hosts && videoUrl && (
        <video
          ref={videoRef}
          src={videoUrl}
          muted
          autoPlay
          playsInline
          onLoadedMetadata={keepInWindow}
          onTimeUpdate={keepInWindow}
          onEnded={keepInWindow}
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
      )}
      <div
        className={`absolute inset-0 ${hosts ? 'bg-gradient-to-l from-night/80 via-night/30 to-transparent' : 'bg-gradient-to-t from-night/90 via-night/40 to-night/70'}`}
      />
      <audio ref={audioRef} muted={muted} />

      {party && (
        <div aria-hidden className="absolute inset-0 pointer-events-none">
          {Array.from({ length: 70 }, (_, i) => (
            <span
              key={i}
              className="presenter-confetti"
              style={{
                left: `${(i * 61.8) % 100}%`,
                background: CONFETTI[i % CONFETTI.length],
                animationDelay: `${-((i * 0.37) % 4)}s`,
                animationDuration: `${3 + ((i * 7) % 11) * 0.25}s`,
              }}
            />
          ))}
        </div>
      )}

      <div className="absolute top-6 left-8 font-display text-2xl font-bold text-gold">MyRaceNight</div>
      <div className="absolute top-5 right-6 z-10 flex gap-2">
        {segment && (
          <button onClick={next} title="Skip this line" className="p-3 bg-night/60 rounded-lg hover:bg-night-lighter">
            <SkipForward className="w-5 h-5" />
          </button>
        )}
        <button onClick={onClose} title="Close presenter" className="p-3 bg-night/60 rounded-lg hover:bg-night-lighter">
          <X className="w-5 h-5" />
        </button>
      </div>

      {!line && (
        <div className="relative h-full flex flex-col items-center justify-center gap-4 text-center px-8">
          {error ? (
            <p className="text-xl text-gray-200 max-w-xl">{error}</p>
          ) : (
            <>
              <Spinner size="lg" />
              <p className="text-xl text-gray-300">Getting the presenter ready</p>
            </>
          )}
        </div>
      )}

      {line && (
        <div className="relative h-full flex flex-col items-center text-center px-10 pt-24 pb-10">
          <div
            key={`${line.scene}|${line.heading}`}
            className={`flex-1 min-h-0 flex flex-col items-center justify-center presenter-in ${hosts ? 'w-[42%] self-end' : 'w-full'}`}
          >
            {shown.length === 1 && <Silks spec={shown[0].silksSpec} size={hosts ? 170 : party ? 230 : 190} className="mb-6" />}
            <h1
              className={`font-display font-bold text-gold leading-tight pb-2 max-w-full break-words line-clamp-3 ${hosts ? 'text-4xl xl:text-6xl' : 'text-5xl xl:text-7xl'}`}
            >
              {line.heading}
            </h1>
            {line.sub && <p className="mt-4 text-2xl xl:text-3xl text-white max-w-5xl line-clamp-2">{line.sub}</p>}
            {shown.length > 1 && (
              <div className={`flex flex-wrap justify-center ${hosts ? 'mt-6 gap-x-4 gap-y-5' : 'mt-10 gap-8'}`}>
                {shown.map((h) => (
                  <div key={h.id} className={hosts ? 'w-36' : 'w-44'}>
                    <Silks spec={h.silksSpec} size={hosts ? 80 : 110} className="mx-auto" />
                    <p className="mt-2 text-xl font-bold line-clamp-2 break-words">{h.name}</p>
                    <p className="text-gray-300 truncate">{h.ownerName}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="max-w-5xl text-xl xl:text-2xl text-white bg-night/80 rounded-lg px-6 py-4">
            {line.speaker && <p className="font-display font-bold text-gold">{HOST_NAMES[line.speaker]}</p>}
            <p data-testid="presenter-caption">{line.text}</p>
          </div>
        </div>
      )}

      <style jsx>{`
        .presenter-in {
          animation: presenterIn 0.6s ease-out both;
        }
        .presenter-zoom {
          transform-origin: 25% 45%;
          animation: presenterZoom 40s ease-in-out infinite alternate;
        }
        .presenter-dim-left {
          background: linear-gradient(90deg, rgba(0, 0, 0, 0.5) 21%, transparent 29%);
        }
        .presenter-dim-right {
          background: linear-gradient(90deg, transparent 22%, rgba(0, 0, 0, 0.5) 30%, rgba(0, 0, 0, 0.5) 55%, transparent 66%);
        }
        .presenter-confetti {
          position: absolute;
          top: -20px;
          width: 10px;
          height: 16px;
          animation-name: presenterFall;
          animation-timing-function: linear;
          animation-iteration-count: infinite;
        }
        @keyframes presenterIn {
          from { opacity: 0; transform: translateY(24px) scale(0.97); }
          to { opacity: 1; transform: none; }
        }
        @keyframes presenterZoom {
          from { transform: scale(1); }
          to { transform: scale(1.07); }
        }
        @keyframes presenterFall {
          from { transform: translateY(-20px) rotate(0); }
          to { transform: translateY(105vh) rotate(540deg); }
        }
        @media (prefers-reduced-motion: reduce) {
          .presenter-in, .presenter-zoom { animation: none; }
          .presenter-confetti { display: none; }
        }
      `}</style>
    </div>
  );
}
