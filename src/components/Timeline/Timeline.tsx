import "./Timeline.scss";
import { useRef, useState, useEffect } from "react";
import { gsap } from "gsap";
import { timelineSegments } from "./timelineData";

// Swiper
import { Swiper, SwiperSlide } from "swiper/react";
import type { Swiper as SwiperType } from "swiper";
import "swiper/css";

// Счётчик 01 / 06
function formatCounter(value: number): string {
  return value.toString().padStart(2, "0");
}

// Насколько увеличиваем большой круг относительно базовой точки 6px
const BIG_SCALE = 1;

// Смещение по углу, чтобы активный сегмент попадал в правый верхний сектор
const ANGLE_OFFSET_RAD = -Math.PI / 3;

export default function Timeline() {
  // ===== DOM-ссылки на круг и контейнер с точками =====
  const circleRef = useRef<HTMLDivElement | null>(null); // статичное кольцо
  const containerRef = useRef<HTMLDivElement | null>(null); // контейнер, который крутим GSAPом

  // ===== DOM-ссылки на части каждой точки =====
  const dotInnerRef = useRef<(HTMLDivElement | null)[]>([]); // обёртка, у которой крутим обратный rotate
  const ringRef = useRef<(HTMLDivElement | null)[]>([]); // большой круг 56×56
  const centerRef = useRef<(HTMLDivElement | null)[]>([]); // маленькая точка 6×6
  const numberRef = useRef<(HTMLSpanElement | null)[]>([]); // цифра 1–6 внутри большого круга

  // ===== Состояния =====

  // Радиус окружности, по которой разбрасываем точки (считаем из реальной ширины круга)
  const [radius, setRadius] = useState(268);

  // Какой сегмент сейчас выбран (по кругу) - 0..totalSegments-1
  const [activeSegmentIndex, setActiveSegmentIndex] = useState(0);

  // Какое событие выбрано внутри активного сегмента (для нижних карточек/стрелок)
  const [activeEventIndex, setActiveEventIndex] = useState(0);

  // Флаг, что сейчас идёт анимация поворота круга (пока true - игнорируем клики)
  const [isAnimating, setIsAnimating] = useState(false);

  // Зафиксированная точка на круге - по ней кликнули (остается увеличенной)
  const [selectedDotIndex, setSelectedDotIndex] = useState<number | null>(0);

  // Точка под курсором - временно увеличиваем только на hover
  const [hoveredDotIndex, setHoveredDotIndex] = useState<number | null>(null);

  // Ссылка на инстанс Swiper для карточек
  const swiperRef = useRef<SwiperType | null>(null);

  // Данные для сегментов
  const segments = timelineSegments;
  const totalSegments = segments.length;
  const angleStepRad = (Math.PI * 2) / totalSegments;
  const angleStepDeg = 360 / totalSegments;

  const activeSegment = segments[activeSegmentIndex];

  // Логика блокировки стрелок по текущему индексу
  const isFirstSegment = activeSegmentIndex === 0;
  const isLastSegment = activeSegmentIndex === totalSegments - 1;

  const isSwiperBeginning = activeEventIndex === 0;
  const isSwiperEnd = activeEventIndex === activeSegment.events.length - 1;

  // Флаг, что меняем сегмент - в это время прячем/показываем нижний текст
  const [isSegmentChanging, setIsSegmentChanging] = useState(false);

  // ===== Анимация диапазона лет (левая/правая большая цифра) =====

  // Текущее состояние лет храним в ref, чтобы GSAP мог его менять
  const yearsRef = useRef<{ start: number; end: number }>({
    start: timelineSegments[0].startYear,
    end: timelineSegments[0].endYear,
  });

  // А это уже реактивное состояние, чтобы React перерисовал цифры
  const [animatedYears, setAnimatedYears] = useState(yearsRef.current);

  // ===== Вспомогательные функции =====

  // Считаем позицию точки на окружности по индексу
  function getDotPosition(index: number) {
    const angle = angleStepRad * index + ANGLE_OFFSET_RAD;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    return { x, y };
  }

  // Обновляем обратный rotate у содержимого точки,
  // чтобы текст и цифры всегда были ровно, а не крутились вместе с кругом.
  const updateInnerRotation = () => {
    if (!containerRef.current) return;

    const currentRotation = gsap.getProperty(
      containerRef.current,
      "rotation"
    ) as number;

    dotInnerRef.current.forEach((inner) => {
      if (!inner) return;
      gsap.set(inner, { rotation: -currentRotation });
    });
  };

  // ===== Effects =====

  // После монтирования один раз считаем реальный радиус круга
  useEffect(() => {
    if (!circleRef.current) return;
    const circleRadius = circleRef.current.offsetWidth / 2;
    const dotRadius = 3; // половина от 6px
    // Немного выносим точки наружу от линии
    setRadius(circleRadius - dotRadius + 2.5);
  }, []);

  // Выравниваем подписи по прямой сразу после монтирования
  useEffect(() => {
    updateInnerRotation();
  }, []);

  // Анимация перехода точки между маленькой и большой
  useEffect(() => {
    segments.forEach((_, index) => {
      const ring = ringRef.current[index];
      const center = centerRef.current[index];
      const number = numberRef.current[index];

      const isBig = index === selectedDotIndex || index === hoveredDotIndex;

      if (ring) {
        gsap.to(ring, {
          scale: isBig ? BIG_SCALE : 0,
          duration: 0.35,
          ease: "power2.out",
        });
      }

      if (center) {
        gsap.to(center, {
          opacity: isBig ? 0 : 1,
          duration: 0.25,
          ease: "power2.out",
        });
      }

      if (number) {
        gsap.to(number, {
          opacity: isBig ? 1 : 0,
          duration: 0.25,
          ease: "power2.out",
        });
      }
    });
  }, [selectedDotIndex, hoveredDotIndex, segments]);

  // ===== Логика смены сегментов (крутится круг, меняются года, карточки сбрасываются) =====

  function animateToSegment(newIndex: number) {
    // Если сейчас крутимся или кликаем по уже активному сегменту - ничего не делаем
    if (isAnimating || newIndex === activeSegmentIndex) return;

    const newSegment = segments[newIndex];

    setIsSegmentChanging(true);

    // Анимация смены диапазона лет
    const yearObj = {
      start: yearsRef.current.start,
      end: yearsRef.current.end,
    };

    gsap.to(yearObj, {
      duration: 0.8,
      ease: "power3.out",
      start: newSegment.startYear,
      end: newSegment.endYear,
      onUpdate: () => {
        yearsRef.current = { ...yearObj };
        setAnimatedYears({ ...yearObj });
      },
      onComplete: () => {
        yearsRef.current = {
          start: newSegment.startYear,
          end: newSegment.endYear,
        };
        setAnimatedYears({
          start: newSegment.startYear,
          end: newSegment.endYear,
        });
      },
    });

    // Если по какой-то причине контейнера с точками нет - просто переключаемся без анимации
    if (!containerRef.current) {
      setActiveSegmentIndex(newIndex);
      setActiveEventIndex(0);
      setSelectedDotIndex(newIndex);
      setIsSegmentChanging(false);
      return;
    }

    setIsAnimating(true);

    // Перед вращением все точки временно делаем маленькими
    setSelectedDotIndex(null);
    setHoveredDotIndex(null);

    const targetRotation = -angleStepDeg * newIndex;

    gsap.to(containerRef.current, {
      rotation: targetRotation,
      duration: 0.8,
      ease: "power3.out",
      onUpdate: updateInnerRotation,
      onComplete: () => {
        setActiveSegmentIndex(newIndex);
        setActiveEventIndex(0);
        setSelectedDotIndex(newIndex);
        setIsAnimating(false);
        setIsSegmentChanging(false);

        // При смене сегмента всегда возвращаем нижний Swiper к первой карточке
        if (swiperRef.current) {
          swiperRef.current.slideTo(0, 0);
        }
      },
    });
  }

  // Стрелка назад по сегментам
  function goPrevSegment() {
    if (activeSegmentIndex === 0) return;
    const newIndex = activeSegmentIndex - 1;
    animateToSegment(newIndex);
  }

  // Стрелка вперёд по сегментам
  function goNextSegment() {
    if (activeSegmentIndex === totalSegments - 1) return;
    const newIndex = activeSegmentIndex + 1;
    animateToSegment(newIndex);
  }

  // Hover по точкам на круге
  function handleDotEnter(index: number) {
    if (isAnimating) return;
    setHoveredDotIndex(index);
  }

  function handleDotLeave(index: number) {
    if (isAnimating) return;
    setHoveredDotIndex((prev) => (prev === index ? null : prev));
  }

  // Стрелка назад в блоке карточек (двигаем Swiper и синхронизируем стейт)
  function goPrevEvent() {
    if (!swiperRef.current) return;

    setActiveEventIndex((prev) => {
      const nextIndex = Math.max(prev - 1, 0);
      swiperRef.current!.slideTo(nextIndex);
      return nextIndex;
    });
  }

  // Стрелка вперёд в блоке карточек
  function goNextEvent() {
    if (!swiperRef.current) return;

    setActiveEventIndex((prev) => {
      const lastIndex = activeSegment.events.length - 1;
      const nextIndex = Math.min(prev + 1, lastIndex);
      swiperRef.current!.slideTo(nextIndex);
      return nextIndex;
    });
  }

  // ===== Разметка =====

  return (
    <section className="timeline">
      <div className="timeline__frame">
        {/* Вертикальная и горизонтальная линии-сетка на фоне */}
        <div className="timeline__v-center" />
        <div className="timeline__h-center" />

        {/* Статичный круг, по его контуру стоят точки */}
        <div ref={circleRef} className="timeline__circle" />

        {/* Контейнер с точками, именно его вращаем GSAP'ом */}
        <div ref={containerRef} className="timeline__dots-container">
          {segments.map((segment, index) => {
            const pos = getDotPosition(index);
            const isSelected = selectedDotIndex === index;

            return (
              <div
                key={segment.id}
                className={
                  "timeline__dot-wrapper" +
                  (isSelected ? " timeline__dot-wrapper--active" : "")
                }
                style={{
                  left: `calc(50% + ${pos.x}px)`,
                  top: `calc(40% + ${pos.y}px)`,
                }}
                onClick={() => animateToSegment(index)}
                onMouseEnter={() => handleDotEnter(index)}
                onMouseLeave={() => handleDotLeave(index)}
              >
                <div
                  ref={(el) => {
                    dotInnerRef.current[index] = el;
                  }}
                  className="timeline__dot-inner"
                >
                  {/* Большое кольцо 56×56, которое появляется у активной/hover точки */}
                  <div
                    ref={(el) => {
                      ringRef.current[index] = el;
                    }}
                    className="timeline__dot-ring"
                  />

                  {/* Маленькая точка 6×6 в центре (по умолчанию) */}
                  <div
                    ref={(el) => {
                      centerRef.current[index] = el;
                    }}
                    className="timeline__dot-center"
                  />

                  {/* Номер сегмента внутри большого круга */}
                  <span
                    ref={(el) => {
                      numberRef.current[index] = el;
                    }}
                    className="timeline__dot-number"
                  >
                    {index + 1}
                  </span>

                  {/* Подпись сегмента справа от точки */}
                  <span className="timeline__dot-label">{segment.label}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Правая часть: заголовок, годы, название сегмента и карточки */}
        <div className="timeline__content">
          {/* Заголовок блока */}
          <div className="timeline__title-wrap">
            <div className="timeline__line" />
            <h2 className="timeline__title">Исторические даты</h2>
          </div>

          {/* Большие года слева/справа (анимируемые) */}
          <div className="timeline__years">
            <span className="timeline__year timeline__year--left">
              {Math.round(animatedYears.start)}
            </span>
            <span className="timeline__year timeline__year--right">
              {Math.round(animatedYears.end)}
            </span>
          </div>

          {/* Название активного сегмента под годами */}
          <div
            className={
              "timeline__category" +
              (isSegmentChanging ? " timeline__category--fade" : "")
            }
          >
            {activeSegment.label}
          </div>

          {/* Горизонтальная линия под годами - отдельный элемент для мобильной версии */}
          <div
            className={
              "timeline__h-center--mobile" +
              (isSegmentChanging ? " timeline__h-center--fade" : "")
            }
          />

          {/* Блок с переключением сегментов и буллетами сегментов */}
          <div className="timeline__controls">
            {/* Счётчик сегментов + стрелки назад/вперёд */}
            <div className="timeline__controls-top">
              <div className="timeline__controls-counter">
                {formatCounter(activeSegmentIndex + 1)}/
                {formatCounter(totalSegments)}
              </div>

              <div className="timeline__controls-buttons">
                <button
                  type="button"
                  className={
                    "timeline__controls-btn timeline__controls-btn--prev" +
                    (isFirstSegment ? " timeline__controls-btn--disabled" : "")
                  }
                  aria-label="Предыдущий временной отрезок"
                  onClick={goPrevSegment}
                  disabled={isFirstSegment}
                >
                  <svg
                    className="timeline__controls-arrow"
                    viewBox="0 0 8 12"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M0.707093 0.707092L5.70709 5.70709L0.707093 10.7071"
                      stroke="currentColor"
                      strokeWidth="2"
                      fill="none"
                    />
                  </svg>
                </button>

                <button
                  type="button"
                  className={
                    "timeline__controls-btn timeline__controls-btn--next" +
                    (isLastSegment ? " timeline__controls-btn--disabled" : "")
                  }
                  aria-label="Следующий временной отрезок"
                  onClick={goNextSegment}
                  disabled={isLastSegment}
                >
                  <svg
                    className="timeline__controls-arrow"
                    viewBox="0 0 8 12"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      d="M0.707093 0.707092L5.70709 5.70709L0.707093 10.7071"
                      stroke="currentColor"
                      strokeWidth="2"
                      fill="none"
                    />
                  </svg>
                </button>
              </div>
            </div>

            {/* Буллеты, которые тоже переключают сегменты (логика как у стрелок сверху) */}
            <div className="timeline__swiper-pagination">
              {segments.map((segment, index) => (
                <button
                  key={segment.id}
                  type="button"
                  className={
                    "timeline__swiper-pagination-dot" +
                    (index === activeSegmentIndex
                      ? " timeline__swiper-pagination-dot--active"
                      : "")
                  }
                  aria-label={`Перейти к сегменту ${index + 1}`}
                  onClick={() => animateToSegment(index)}
                />
              ))}
            </div>
          </div>

          {/* Нижний блок с карточками событий (Swiper) */}
          <div
            className={
              "timeline__bottom" +
              (isSegmentChanging ? " timeline__bottom--fade" : "")
            }
          >
            {/* Стрелка назад по событиям внутри сегмента */}
            <button
              type="button"
              className={
                "timeline__bottom-arrow timeline__bottom-arrow--prev" +
                (isSwiperBeginning ? " timeline__bottom-arrow--disabled" : "")
              }
              aria-label="Предыдущее событие"
              onClick={goPrevEvent}
            >
              <svg
                className="timeline__bottom-arrow-icon"
                viewBox="0 0 8 12"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M0.707093 0.707092L5.70709 5.70709L0.707093 10.7071"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
              </svg>
            </button>

            {/* Сами карточки в Swiper’е */}
            <div className="timeline__cards">
              <Swiper
                className="timeline__swiper"
                slidesPerView={"auto"}
                spaceBetween={20}
                grabCursor
                onSwiper={(swiper) => {
                  // Сохраняем инстанс Swiper для внешних стрелок
                  swiperRef.current = swiper;
                }}
                onSlideChange={(swiper) => {
                  // Синхронизируем индекс события, если пользователь свайпнул пальцем
                  setActiveEventIndex(swiper.activeIndex);
                }}
              >
                {activeSegment.events.map((event, index) => (
                  <SwiperSlide
                    key={`${activeSegment.id}-${event.year}-${index}`}
                  >
                    <article
                      className={
                        "timeline__card" +
                        (index === activeEventIndex
                          ? " timeline__card--active"
                          : "")
                      }
                    >
                      <h3 className="timeline__card-year">{event.year}</h3>
                      <p className="timeline__card-text">{event.text}</p>
                    </article>
                  </SwiperSlide>
                ))}
              </Swiper>
            </div>

            {/* Стрелка вперёд по событиям */}
            <button
              type="button"
              className={
                "timeline__bottom-arrow timeline__bottom-arrow--next" +
                (isSwiperEnd ? " timeline__bottom-arrow--disabled" : "")
              }
              aria-label="Следующее событие"
              onClick={goNextEvent}
            >
              <svg
                className="timeline__bottom-arrow-icon"
                viewBox="0 0 8 12"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M0.707093 0.707092L5.70709 5.70709L0.707093 10.7071"
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
