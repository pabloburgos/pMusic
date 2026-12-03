import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import { splitArtistCreditsForRecap } from '../../../lib/recap-stats.ts';
import { TrackArtwork } from '../../TrackArtwork.tsx';
import type { RecapQuizScreenProps } from '../recap-motion.ts';

export type RecapQuizWideProps = RecapQuizScreenProps;

/**
 * Pantalla 5 (16:9 Panorámica): Trivia interactiva "Adivina tu #1".
 * Pausa el avance automático hasta que el usuario responde; opciones abiertas flotantes sin cajas pesadas.
 */
export const RecapQuizWide: React.FC<RecapQuizWideProps> = ({
  summary,
  tracksById,
  reducedMotion,
  onNext,
  onQuizAnswered,
}) => {
  const quiz = summary.quizGuessTopTrack;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  if (!quiz || quiz.options.length === 0) {
    return (
      <div
        data-testid="recap-screen-quiz"
        className="mx-auto flex max-w-xl flex-col items-center px-8 text-center text-white"
      >
        <p className="pm-recap-display-font text-sm font-semibold text-[#C084FC]">
          Momento de la verdad
        </p>
        <h2 className="pm-recap-hero-font mt-2 text-4xl font-extrabold">
          Prepárate para conocer tu canción #1
        </h2>
        <button
          type="button"
          onClick={onNext}
          className="pm-recap-pressable pm-recap-display-font mt-6 inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-[#0E0717]"
        >
          <span>Revelar mi #1</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const answered = selectedKey !== null;
  const isCorrect = selectedKey === quiz.correctKey;

  const handleSelect = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    if (answered) return;
    setSelectedKey(key);
    onQuizAnswered?.(key === quiz.correctKey);
  };

  return (
    <div
      data-testid="recap-screen-quiz"
      className="mx-auto grid w-full max-w-[1440px] grid-cols-12 items-center gap-10 px-10 text-white lg:gap-12 lg:px-16"
    >
      {/* ── COLUMNA IZQUIERDA (Cols 1-4): Pregunta y veredicto ── */}
      <div className="col-span-4 flex flex-col items-start text-left">
        <span className="pm-recap-display-font inline-flex items-center gap-1.5 rounded-full bg-[#C084FC] px-3.5 py-1 text-sm font-semibold text-[#0E0717]">
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Adivina tu #1</span>
        </span>

        <h2
          className="pm-recap-hero-font mt-4 font-extrabold tracking-[-0.03em] text-white"
          style={{
            fontSize: 'clamp(2.3rem, 4.2vw, 3.8rem)',
            lineHeight: 0.96,
          }}
        >
          {answered
            ? isCorrect
              ? '¡Oído infalible!'
              : '¡Casi la clavas!'
            : 'Antes de verla… ¿cuál fue tu #1?'}
        </h2>

        <p className="pm-recap-body-font mt-3 text-base leading-relaxed text-white/84">
          {answered
            ? isCorrect
              ? 'Sabías exactamente qué canción no dejaste de repetir.'
              : 'La ganadora te espera justo en el siguiente capítulo.'
            : 'Elige una de tus favoritas para continuar el recorrido.'}
        </p>

        {answered && (
          <motion.button
            type="button"
            data-recap-interactive="true"
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            className="pm-recap-pressable pm-recap-display-font mt-7 inline-flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-full bg-white px-7 py-3 text-base font-semibold text-[#0E0717] hover:bg-white/92 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span>Revelar mi #1</span>
            <ArrowRight className="h-4.5 w-4.5" aria-hidden="true" />
          </motion.button>
        )}
      </div>

      {/* ── COLUMNA DERECHA (Cols 5-12): Opciones táctiles abiertas en fila ── */}
      <div
        className={`col-span-8 grid gap-6 ${
          quiz.options.length >= 4 ? 'grid-cols-4' : 'grid-cols-3'
        }`}
      >
        {quiz.options.map((opt, idx) => {
          const isThisSelected = selectedKey === opt.key;
          const isThisCorrect = opt.key === quiz.correctKey;
          const dimmed = answered && !isThisSelected && !isThisCorrect;
          const matched = tracksById[opt.key];
          const cover = opt.thumbnailUrl ?? matched?.thumbnailHighUrl ?? matched?.thumbnailUrl;
          const artists = splitArtistCreditsForRecap(opt.subtitle);

          return (
            <motion.button
              key={opt.key}
              type="button"
              data-recap-interactive="true"
              data-testid={`recap-quiz-option-${idx}`}
              disabled={answered}
              onClick={(e) => handleSelect(e, opt.key)}
              animate={{
                opacity: dimmed ? 0.34 : 1,
                scale: dimmed ? 0.95 : isThisSelected ? 1.03 : 1,
              }}
              transition={{ duration: reducedMotion ? 0.14 : 0.26, ease: [0.23, 1, 0.32, 1] }}
              className="pm-recap-pressable group flex min-h-[48px] cursor-pointer flex-col items-start text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:cursor-default"
            >
              <div
                className="relative aspect-square w-full overflow-hidden rounded-[26px] border-4 transition-colors duration-200"
                style={{
                  borderColor: !answered
                    ? 'rgba(255, 255, 255, 0.24)'
                    : isThisCorrect
                      ? '#34D399'
                      : isThisSelected
                        ? '#FF5470'
                        : 'rgba(255, 255, 255, 0.12)',
                }}
              >
                <TrackArtwork
                  trackId={opt.key}
                  src={cover}
                  alt={opt.title}
                  title={opt.title}
                  artistName={opt.subtitle}
                  variant="card"
                  className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                  imgClassName="h-full w-full object-cover"
                />

                {answered && (isThisCorrect || isThisSelected) && (
                  <span
                    className={`absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-full ${
                      isThisCorrect ? 'bg-[#34D399] text-[#04120B]' : 'bg-[#FF5470] text-white'
                    }`}
                  >
                    {isThisCorrect ? (
                      <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                )}
              </div>

              <span className="pm-recap-display-font mt-3 line-clamp-2 text-lg font-bold leading-tight text-white">
                {opt.title}
              </span>
              <span className="mt-0.5 line-clamp-1 text-sm font-medium text-white/75">
                {artists.join(' · ')}
              </span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
