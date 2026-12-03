import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Sparkles, X } from 'lucide-react';
import {
  getRecapInitials,
  RECAP_EASE_OUT,
  recapLevelItemVariants,
  type RecapQuizScreenProps,
  useRecapCoverUrl,
} from '../recap-motion.ts';

interface QuizOptionPillProps {
  trackKey: string;
  title: string;
  artist: string;
  rawThumb?: string;
  isSelected: boolean;
  isCorrectOption: boolean;
  revealed: boolean;
  reducedMotion: boolean;
  index: number;
  onSelect: () => void;
}

const QuizOptionPill: React.FC<QuizOptionPillProps> = ({
  trackKey,
  title,
  artist,
  rawThumb,
  isSelected,
  isCorrectOption,
  revealed,
  reducedMotion,
  index,
  onSelect,
}) => {
  const coverUrl = useRecapCoverUrl(trackKey, rawThumb);
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [coverUrl, trackKey]);

  let pillStyle: React.CSSProperties = {
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderColor: 'rgba(255, 255, 255, 0.24)',
    color: '#FFFFFF',
  };

  if (revealed) {
    if (isCorrectOption) {
      pillStyle = {
        backgroundColor: '#10E89A',
        borderColor: '#10E89A',
        color: '#04120B',
      };
    } else if (isSelected) {
      pillStyle = {
        backgroundColor: '#FF5470',
        borderColor: '#FF5470',
        color: '#FFFFFF',
      };
    } else {
      pillStyle = {
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        borderColor: 'rgba(255, 255, 255, 0.12)',
        color: 'rgba(255, 255, 255, 0.45)',
      };
    }
  }

  return (
    <motion.button
      type="button"
      data-recap-interactive="true"
      disabled={revealed}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      initial={
        reducedMotion
          ? { opacity: 1 }
          : { opacity: 0, transform: 'translate3d(0px, 12px, 0px) scale(0.97)' }
      }
      animate={{
        opacity: revealed && !isCorrectOption && !isSelected ? 0.36 : 1,
        transform:
          revealed && isCorrectOption && !reducedMotion
            ? 'translate3d(0px, 0px, 0px) scale(1.02)'
            : 'translate3d(0px, 0px, 0px) scale(1)',
      }}
      transition={
        reducedMotion
          ? { duration: 0.16 }
          : { duration: 0.28, delay: revealed ? 0 : index * 0.05, ease: RECAP_EASE_OUT }
      }
      className="pm-recap-pressable flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 rounded-full border px-3 py-2 text-left touch-manipulation disabled:cursor-default focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      style={pillStyle}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-[#1D093B]">
          {coverUrl && !imgErr ? (
            <img
              src={coverUrl}
              alt={title}
              onError={() => setImgErr(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs font-extrabold text-white">
              {getRecapInitials(title)}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <p className="pm-recap-display-font truncate text-[15px] leading-tight font-bold">
            {title}
          </p>
          <p className="pm-recap-body-font truncate text-[12px] font-medium opacity-80">
            {artist}
          </p>
        </div>
      </div>

      {revealed && isCorrectOption && (
        <span className="mr-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#04120B] text-[#10E89A]">
          <Check className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
      {revealed && isSelected && !isCorrectOption && (
        <span className="mr-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[#FF5470]">
          <X className="h-4 w-4" aria-hidden="true" />
        </span>
      )}
    </motion.button>
  );
};

/**
 * Pantalla 5 (9:16 móvil): Trivia Interactiva "Adivina tu #1" en 2 tiempos.
 * Opciones orgánicas en píldora (>= 56px) sin cajas de tablero; pausa historia hasta responder.
 */
export const RecapQuizMobile: React.FC<RecapQuizScreenProps> = ({
  summary,
  tracksById,
  reducedMotion,
  onNext,
  onQuizAnswered,
}) => {
  const quiz = summary.quizGuessTopTrack;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const revealed = selectedKey !== null;
  const isCorrect = revealed && quiz ? selectedKey === quiz.correctKey : false;

  const handleChoose = (key: string) => {
    if (revealed || !quiz) return;
    setSelectedKey(key);
    onQuizAnswered?.(key === quiz.correctKey);
  };

  if (!quiz) {
    return (
      <section
        data-recap-mobile="quiz"
        aria-label="Adivina tu canción número 1"
        className="relative flex h-[100dvh] w-full flex-col items-center justify-center overflow-hidden px-6 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-center text-white select-none"
      >
        <h2 className="pm-recap-hero-font text-[clamp(2rem,9vw,2.6rem)] font-extrabold">
          Vamos directo a tu canción #1
        </h2>
        <button
          type="button"
          data-recap-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onNext();
          }}
          className="pm-recap-pressable mt-6 inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-full bg-white px-7 py-2.5 text-[15px] font-bold text-[#060608]"
        >
          <span>Revelar #1</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </section>
    );
  }

  return (
    <section
      data-recap-mobile="quiz"
      aria-label="Trivia: Adivina tu canción número 1"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden px-5 pt-[max(120px,calc(env(safe-area-inset-top)+108px))] pb-[max(52px,calc(env(safe-area-inset-bottom)+42px))] text-white select-none"
    >
      {/* Nivel 1: Pregunta juguetona */}
      <motion.div
        variants={recapLevelItemVariants}
        initial="hidden"
        animate="visible"
        custom={{ delay: 0, reducedMotion }}
        className="flex flex-col items-center text-center"
      >
        <span className="pm-recap-display-font inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#C084FC]">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{revealed ? (isCorrect ? '¡Clavada!' : '¡Casi! Era esta') : 'Antes de revelarla…'}</span>
        </span>
        <h2 className="pm-recap-hero-font mt-1 max-w-[14ch] text-[clamp(2.05rem,9vw,2.8rem)] leading-[0.92] font-extrabold tracking-[-0.03em] text-white">
          ¿Cuál fue tu canción #1?
        </h2>
      </motion.div>

      {/* Nivel 2: Opciones táctiles en píldora */}
      <div className="flex flex-1 flex-col justify-center gap-3 py-3">
        {quiz.options.slice(0, 4).map((opt, idx) => {
          const matched = tracksById[opt.key];
          return (
            <QuizOptionPill
              key={opt.key}
              trackKey={opt.key}
              title={opt.title}
              artist={opt.subtitle || matched?.artists?.[0]?.name || 'Artista'}
              rawThumb={opt.thumbnailUrl ?? matched?.thumbnailUrl}
              isSelected={selectedKey === opt.key}
              isCorrectOption={opt.key === quiz.correctKey}
              revealed={revealed}
              reducedMotion={reducedMotion}
              index={idx}
              onSelect={() => handleChoose(opt.key)}
            />
          );
        })}
      </div>

      {/* Nivel 3: Feedback / CTA */}
      <div className="flex min-h-[48px] items-center justify-center">
        {revealed ? (
          <button
            type="button"
            data-recap-interactive="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            className="pm-recap-pressable inline-flex min-h-[46px] min-w-[200px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-7 py-2.5 text-[15px] font-bold text-[#060608] touch-manipulation"
          >
            <span>Revelar mi #1</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <p className="pm-recap-body-font text-center text-[13px] font-medium text-white/75">
            Elige una canción para descubrir la ganadora
          </p>
        )}
      </div>
    </section>
  );
};
