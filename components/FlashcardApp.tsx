'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { categories } from '@/data/cards';
import audioManifest from '@/data/audio-manifest.json';
import MouseTrail from '@/components/MouseTrail';
import { ChevronLeft, ChevronRight, CheckCircle2, Info, Play, Settings, Shuffle, Sparkles, Upload, X } from 'lucide-react';
import Image from 'next/image';
import { getOrGenerateImage } from '@/lib/image-generator';
import { get as dbGet, set as dbSet } from 'idb-keyval';

const WELCOME_TTS_TEXT = '欢迎来到宝宝认知世界！';

function createOrderedIndices(length: number) {
  return Array.from({ length }, (_, index) => index);
}

function createShuffledIndices(length: number) {
  const indices = createOrderedIndices(length);

  for (let index = indices.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [indices[index], indices[swapIndex]] = [indices[swapIndex], indices[index]];
  }

  return indices;
}

function createShuffledCategoryOrders() {
  return categories.map((category) => createShuffledIndices(category.items.length));
}

export default function FlashcardApp() {
  const [isStarted, setIsStarted] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [catIndex, setCatIndex] = useState(0);
  const [cardIndex, setCardIndex] = useState(0);
  const [isRandomMode, setIsRandomMode] = useState(false);
  const [randomOrders, setRandomOrders] = useState<number[][]>(() => createShuffledCategoryOrders());
  const [isAnimating, setIsAnimating] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<Record<string, boolean>>({});
  const [hasUploaded, setHasUploaded] = useState<Record<string, boolean>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  
  const containerRef = useRef<HTMLDivElement>(null);
  const escPressTimer = useRef<NodeJS.Timeout | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const currentCategory = categories[catIndex];
  const currentOrder = isRandomMode ? randomOrders[catIndex] : createOrderedIndices(currentCategory.items.length);
  const currentCard = currentCategory.items[currentOrder[cardIndex] ?? 0];
  const progressPercent = ((cardIndex + 1) / currentCategory.items.length) * 100;
  const categoryTones = [
    'from-sky-100 via-white to-cyan-50',
    'from-emerald-100 via-white to-lime-50',
    'from-amber-100 via-white to-yellow-50',
    'from-rose-100 via-white to-pink-50',
    'from-indigo-100 via-white to-sky-50',
    'from-orange-100 via-white to-amber-50',
    'from-teal-100 via-white to-emerald-50',
  ];
  const currentTone = categoryTones[catIndex % categoryTones.length];

  // --- Load Uploaded Status ---
  useEffect(() => {
    const checkUploads = async () => {
      const status: Record<string, boolean> = {};
      const previewData: Record<string, string> = {};
      for (const cat of categories) {
        for (const item of cat.items) {
          const cached = await dbGet(`img_${item.word}`);
          if (cached) {
            status[item.word] = true;
            previewData[item.word] = cached;
          }
        }
      }
      setHasUploaded(status);
      setPreviews(previewData);
    };
    // Always check uploads on mount to know which cards have custom images
    checkUploads();
  }, [showAdmin]);

  // --- Image Generation/Load Effect ---
  useEffect(() => {
    let isMounted = true;
    
    getOrGenerateImage(currentCard.word, currentCard.image).then((url) => {
      if (isMounted) {
        setImageUrl(url);
        setIsGenerating(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [currentCard.word, currentCard.image]);

  // --- Manual Upload Handler ---
  const handleFileUpload = async (word: string, file: File) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      const dataUrl = e.target?.result as string;
      if (dataUrl) {
        await dbSet(`img_${word}`, dataUrl);
        setUploadStatus(prev => ({ ...prev, [word]: true }));
        setHasUploaded(prev => ({ ...prev, [word]: true }));
        setPreviews(prev => ({ ...prev, [word]: dataUrl }));
        // If the current card is the one being updated, refresh it
        if (currentCard.word === word) {
          setImageUrl(dataUrl);
        }
        setTimeout(() => {
          setUploadStatus(prev => ({ ...prev, [word]: false }));
        }, 2000);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteUpload = async (word: string) => {
    const { del } = await import('idb-keyval');
    await del(`img_${word}`);
    setHasUploaded(prev => ({ ...prev, [word]: false }));
    setPreviews(prev => {
      const next = { ...prev };
      delete next[word];
      return next;
    });
    if (currentCard.word === word) {
      setImageUrl(currentCard.image);
    }
  };

  // --- Audio & TTS ---
  const speakWithBrowserFallback = useCallback((text: string) => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.85;
    utterance.pitch = 1.2;
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  }, []);

  const stopCurrentSpeech = useCallback(() => {
    window.speechSynthesis?.cancel();

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
  }, []);

  const speakWord = useCallback(async (text: string) => {
    stopCurrentSpeech();
    const audioPath = audioManifest.entries[text as keyof typeof audioManifest.entries]?.path;

    if (!audioPath) {
      speakWithBrowserFallback(text);
      return;
    }

    const audio = new Audio(audioPath);
    audio.preload = 'auto';
    audioRef.current = audio;

    audio.addEventListener('ended', () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
    }, { once: true });

    try {
      await audio.play();
    } catch (err) {
      console.warn('静态语音播放失败，已使用浏览器朗读兜底。', err);
      speakWithBrowserFallback(text);
    }
  }, [speakWithBrowserFallback, stopCurrentSpeech]);

  useEffect(() => {
    return () => {
      stopCurrentSpeech();
    };
  }, [stopCurrentSpeech]);

  const playSoundEffect = useCallback(() => {
    void speakWord(currentCard.word);
  }, [currentCard.word, speakWord]);

  // --- Interaction Handlers ---
  const triggerFeedback = useCallback(() => {
    if (isAnimating) return;
    setIsAnimating(true);
    playSoundEffect();
    setTimeout(() => {
      setIsAnimating(false);
    }, 600);
  }, [isAnimating, playSoundEffect]);

  // --- Navigation ---
  const nextCard = useCallback(() => {
    setIsGenerating(true);
    setIsAnimating(false);
    setCardIndex((prev) => (prev + 1) % currentCategory.items.length);
  }, [currentCategory.items.length]);

  const prevCard = useCallback(() => {
    setIsGenerating(true);
    setIsAnimating(false);
    setCardIndex((prev) => (prev - 1 + currentCategory.items.length) % currentCategory.items.length);
  }, [currentCategory.items.length]);

  const nextCategory = useCallback(() => {
    setIsGenerating(true);
    setIsAnimating(false);
    setCatIndex((prev) => (prev + 1) % categories.length);
    setCardIndex(0);
  }, []);

  const prevCategory = useCallback(() => {
    setIsGenerating(true);
    setIsAnimating(false);
    setCatIndex((prev) => (prev - 1 + categories.length) % categories.length);
    setCardIndex(0);
  }, []);

  const toggleRandomMode = useCallback(() => {
    setIsGenerating(true);
    setIsAnimating(false);
    setCardIndex(0);
    setIsRandomMode((current) => {
      if (!current) {
        setRandomOrders(createShuffledCategoryOrders());
      }

      return !current;
    });
  }, []);

  // --- Fullscreen & Lock ---
  const enterFullscreen = async () => {
    setIsStarted(true);
    void speakWord(WELCOME_TTS_TEXT);

    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.warn('无法进入全屏，已切换为普通沉浸模式。', err);
    }
  };

  const exitFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
      setIsStarted(false);
    } catch (err) {
      console.warn('退出全屏时浏览器已处于普通模式。', err);
    }
  };

  // --- Keyboard Listeners ---
  useEffect(() => {
    if (!isStarted || showAdmin) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!escPressTimer.current) {
          escPressTimer.current = setTimeout(() => {
            exitFullscreen();
          }, 3000); 
        }
        return;
      }

      if (e.key === 'ArrowRight') { e.preventDefault(); nextCard(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); prevCard(); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); nextCategory(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); prevCategory(); return; }

      e.preventDefault(); 
      triggerFeedback();
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (escPressTimer.current) {
          clearTimeout(escPressTimer.current);
          escPressTimer.current = null;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      if (escPressTimer.current) clearTimeout(escPressTimer.current);
    };
  }, [isStarted, showAdmin, nextCard, prevCard, nextCategory, prevCategory, triggerFeedback]);

  // --- Render Admin Panel ---
  const renderAdminPanel = () => (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#172033]/70 p-3 backdrop-blur-sm sm:p-5">
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 16 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-title"
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-[28px] border-4 border-white bg-[#fffdf7] shadow-[0_28px_80px_rgba(16,30,54,0.28)]"
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#eadfcd] bg-[#fff6e6] p-4 sm:p-6">
          <div>
            <p className="text-sm font-black text-[#ff7a6b]">家长区</p>
            <h2 id="admin-title" className="mt-1 flex items-center gap-2 text-2xl font-black text-[#233348] sm:text-3xl">
              <Settings className="h-7 w-7" aria-hidden="true" /> 设置与图片管理
            </h2>
          </div>
          <button
            onClick={() => setShowAdmin(false)}
            className="grid h-12 w-12 place-items-center rounded-full bg-white text-[#233348] shadow-[0_4px_0_#eadfcd] transition-transform hover:-translate-y-0.5 active:translate-y-1 active:shadow-none"
            aria-label="关闭家长管理"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="space-y-7">
            <section aria-labelledby="admin-random-mode" className="rounded-3xl border-2 border-[#f1e6d6] bg-white p-4 shadow-[0_6px_0_#f1e6d6] sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h3 id="admin-random-mode" className="flex items-center gap-2 text-xl font-black text-[#233348]">
                    <Shuffle className="h-6 w-6 text-[#ff7a6b]" aria-hidden="true" />
                    随机模式
                  </h3>
                  <p className="mt-2 text-sm font-bold leading-6 text-[#4d5f78]">
                    开启后，每个分类里的卡片都会打乱顺序；关闭后恢复原始顺序。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleRandomMode}
                  aria-pressed={isRandomMode}
                  className={`inline-flex min-h-12 shrink-0 items-center justify-center rounded-full px-6 text-base font-black shadow-[0_5px_0_rgba(35,51,72,0.1)] transition-transform hover:-translate-y-0.5 active:translate-y-1 active:shadow-none ${isRandomMode ? 'bg-[#ff7a6b] text-white' : 'bg-[#fff3d8] text-[#8b6421]'}`}
                >
                  {isRandomMode ? '已开启' : '开启随机'}
                </button>
              </div>
            </section>

            {categories.map((cat) => (
              <section key={cat.id} aria-labelledby={`admin-${cat.id}`} className="space-y-3">
                <h3 id={`admin-${cat.id}`} className="inline-flex rounded-full bg-[#e9f7ff] px-4 py-2 text-lg font-black text-[#276683]">
                  {cat.name}
                </h3>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {cat.items.map((item) => (
                    <div key={item.word} className="flex min-h-20 items-center justify-between gap-3 rounded-2xl border-2 border-[#f1e6d6] bg-white p-3 shadow-[0_5px_0_#f1e6d6]">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border-2 border-[#f1e6d6] bg-[#fff8ec]">
                          <Image
                            src={previews[item.word] || item.image}
                            alt={item.word}
                            fill
                            sizes="56px"
                            className="object-cover"
                            referrerPolicy="no-referrer"
                            unoptimized={Boolean(previews[item.word])}
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="block truncate text-lg font-black text-[#233348]">{item.word}</span>
                          {hasUploaded[item.word] && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#e9f8ec] px-2 py-0.5 text-xs font-bold text-[#2d8a4f]">
                              <CheckCircle2 className="h-3 w-3" /> 本地图片
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {hasUploaded[item.word] && (
                          <button
                            onClick={() => handleDeleteUpload(item.word)}
                            className="grid h-11 w-11 place-items-center rounded-2xl bg-[#fff0ee] text-[#d95446] transition-transform hover:-translate-y-0.5 active:translate-y-0"
                            title="删除并恢复默认"
                            aria-label={`删除 ${item.word} 的本地图片`}
                          >
                            <X className="h-5 w-5" />
                          </button>
                        )}
                        <label className="cursor-pointer rounded-2xl">
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => e.target.files?.[0] && handleFileUpload(item.word, e.target.files[0])}
                          />
                          <span className={`inline-flex min-h-11 items-center justify-center rounded-2xl px-4 text-sm font-black transition-transform hover:-translate-y-0.5 active:translate-y-0 ${uploadStatus[item.word] ? 'bg-[#7bcf8e] text-white' : 'bg-[#68c8ff] text-[#17324c] shadow-[0_4px_0_#2f9bd2]'}`}>
                            {uploadStatus[item.word] ? '成功' : hasUploaded[item.word] ? '更换' : '上传'}
                          </span>
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        <div className="border-t border-[#eadfcd] bg-[#e9f7ff] px-5 py-4 text-sm font-bold leading-6 text-[#276683]">
          上传图片会保存在当前浏览器的 IndexedDB 中；不清除浏览器数据时会持续可用。
        </div>
      </motion.div>
    </div>
  );

  // --- Render Start Screen ---
  if (!isStarted) {
    return (
      <div className="baby-stage relative min-h-screen overflow-hidden px-4 py-5 sm:px-8">
        <div className="baby-pattern pointer-events-none absolute inset-0" aria-hidden="true" />
        <button
          onClick={() => setShowAdmin(true)}
          className="absolute right-4 top-4 z-20 grid h-14 w-14 place-items-center rounded-full bg-white text-[#233348] shadow-[0_5px_0_#eadfcd] transition-transform hover:-translate-y-0.5 active:translate-y-1 active:shadow-none sm:right-8 sm:top-8 sm:h-16 sm:w-16"
          title="家长管理"
          aria-label="打开家长管理"
        >
          <Settings className="h-7 w-7" />
        </button>

        {showAdmin && renderAdminPanel()}

        <div className="relative z-10 mx-auto flex min-h-[calc(100vh-40px)] w-full max-w-6xl flex-col items-center justify-center gap-7 lg:flex-row lg:justify-between">
          <section className="max-w-xl pt-14 text-center lg:pt-0 lg:text-left">
            <p className="mb-4 inline-flex rounded-full bg-white px-4 py-2 text-sm font-black text-[#ff7a6b] shadow-[0_4px_0_#f1e6d6]">
              18个月宝宝认知闪卡
            </p>
            <h1 className="baby-word text-5xl font-black leading-tight text-[#233348] sm:text-6xl lg:text-7xl">
              宝宝认知启蒙
            </h1>
            <p className="mt-5 max-w-lg text-xl font-bold leading-9 text-[#4d5f78]">
              大图片、大字词、大触控区域。宝宝负责看、点、听，家长负责轻松切换主题。
            </p>
            <button
              onClick={enterFullscreen}
              className="mt-8 inline-flex min-h-20 w-full max-w-sm items-center justify-center gap-3 rounded-full bg-[#ff7a6b] px-8 text-3xl font-black text-white shadow-[0_9px_0_var(--baby-coral-shadow)] transition-transform hover:-translate-y-0.5 active:translate-y-2 active:shadow-none sm:w-auto"
            >
              <Play className="h-10 w-10 fill-white" aria-hidden="true" />
              开始玩耍
            </button>
          </section>

          <aside className="w-full max-w-md rounded-[32px] border-4 border-white bg-white/86 p-5 shadow-[0_18px_60px_rgba(47,85,122,0.18)] backdrop-blur">
            <div className="flex items-start gap-3 rounded-3xl bg-[#e9f7ff] p-4 text-[#276683]">
              <Info className="mt-1 h-6 w-6 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-xl font-black">家长控制</h2>
                <p className="mt-1 text-base font-bold leading-7">方向键切换卡片和主题，随机模式可打乱每个分类顺序。任意点击或按键都会朗读当前词语，长按 Esc 3 秒退出全屏。</p>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {categories.map((cat) => (
                <div key={cat.id} className="rounded-2xl bg-[#fff8ec] px-4 py-3 text-center text-base font-black text-[#233348]">
                  {cat.name}
                </div>
              ))}
            </div>
            <p className="mt-4 flex items-center gap-2 rounded-2xl bg-[#fff3d8] px-4 py-3 text-sm font-bold leading-6 text-[#8b6421]">
              <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
              右上角可替换每张卡片的图片，适合持续补充宝宝熟悉的素材。
            </p>
          </aside>
        </div>
      </div>
    );
  }

  // --- Render Main App ---
  return (
    <div
      ref={containerRef}
      className={`relative h-[100svh] w-screen overflow-hidden select-none bg-gradient-to-br ${currentTone}`}
      onClick={triggerFeedback}
      onContextMenu={(e) => { e.preventDefault(); triggerFeedback(); }}
      role="application"
      aria-label="宝宝认知启蒙闪卡"
    >
      <MouseTrail />
      <div className="baby-pattern pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />

      <header className="absolute left-3 right-3 top-3 z-40 flex items-center justify-between gap-3 sm:left-6 sm:right-6 sm:top-5">
        <div className="min-w-0 rounded-full bg-white/76 px-4 py-3 shadow-[0_5px_0_rgba(35,51,72,0.08)] backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="truncate text-lg font-black text-[#233348] sm:text-2xl">{currentCategory.name}</span>
            <span className="shrink-0 rounded-full bg-[#fff3d8] px-3 py-1 text-sm font-black text-[#8b6421]">
              {cardIndex + 1}/{currentCategory.items.length}
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
            <div className="h-full rounded-full bg-[#ff7a6b]" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={(e) => { e.stopPropagation(); toggleRandomMode(); }}
            className={`grid h-12 w-12 place-items-center rounded-full shadow-[0_5px_0_rgba(35,51,72,0.08)] backdrop-blur transition-transform hover:-translate-y-0.5 active:translate-y-1 active:shadow-none sm:h-14 sm:w-14 ${isRandomMode ? 'bg-[#ff7a6b] text-white' : 'bg-white/82 text-[#233348]'}`}
            aria-label={isRandomMode ? '关闭随机模式' : '开启随机模式'}
            aria-pressed={isRandomMode}
            title={isRandomMode ? '随机模式已开启' : '随机模式'}
          >
            <Shuffle className="h-6 w-6" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); exitFullscreen(); }}
            className="grid h-12 w-12 place-items-center rounded-full bg-white/82 text-[#233348] shadow-[0_5px_0_rgba(35,51,72,0.08)] backdrop-blur transition-transform hover:-translate-y-0.5 active:translate-y-1 active:shadow-none sm:h-14 sm:w-14"
            aria-label="退出学习"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      </header>

      <button
        onClick={(e) => { e.stopPropagation(); prevCard(); }}
        className="absolute left-3 top-1/2 z-30 hidden h-16 w-16 -translate-y-1/2 place-items-center rounded-full bg-white/82 text-[#233348] shadow-[0_6px_0_rgba(35,51,72,0.1)] backdrop-blur transition-transform hover:-translate-y-[54%] active:-translate-y-[46%] md:grid"
        aria-label="上一张卡片"
      >
        <ChevronLeft className="h-9 w-9" />
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); nextCard(); }}
        className="absolute right-3 top-1/2 z-30 hidden h-16 w-16 -translate-y-1/2 place-items-center rounded-full bg-white/82 text-[#233348] shadow-[0_6px_0_rgba(35,51,72,0.1)] backdrop-blur transition-transform hover:-translate-y-[54%] active:-translate-y-[46%] md:grid"
        aria-label="下一张卡片"
      >
        <ChevronRight className="h-9 w-9" />
      </button>

      <div className="absolute inset-0 flex items-center justify-center px-4 pb-24 pt-28 sm:px-8 sm:pb-8 sm:pt-28">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${currentCategory.id}-${currentCard.word}-${cardIndex}`}
            initial={{ opacity: 0, scale: 0.88, y: 36 }}
            animate={{
              opacity: 1,
              scale: isAnimating ? [1, 1.04, 0.98, 1.02, 1] : 1,
              y: 0,
              rotate: isAnimating ? [0, -1.8, 1.8, -0.8, 0] : 0
            }}
            exit={{ opacity: 0, scale: 1.04, y: -32 }}
            transition={{
              duration: isAnimating ? 0.48 : 0.38,
              type: isAnimating ? 'tween' : 'spring',
              bounce: 0.35
            }}
            className="relative flex h-full max-h-[780px] w-full max-w-[min(86vw,680px)] flex-col overflow-hidden rounded-[32px] border-[6px] border-white bg-white shadow-[0_30px_70px_rgba(35,51,72,0.22)] sm:rounded-[44px] sm:border-8"
          >
            <div className="relative min-h-0 flex-[1.05] overflow-hidden bg-[#fff8ec]">
              {isGenerating ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#e9f7ff] p-6 text-center text-[#276683]">
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 3, ease: 'linear' }}
                  >
                    <Sparkles className="mb-5 h-16 w-16 sm:h-20 sm:w-20" aria-hidden="true" />
                  </motion.div>
                  <p className="baby-word text-2xl font-black sm:text-3xl">正在加载「{currentCard.word}」</p>
                </div>
              ) : imageUrl ? (
                <Image
                  src={imageUrl}
                  alt={currentCard.word}
                  fill
                  sizes="(max-width: 768px) 92vw, 680px"
                  className="object-cover"
                  referrerPolicy="no-referrer"
                  priority
                  unoptimized={imageUrl.startsWith('data:')}
                />
              ) : !hasUploaded[currentCard.word] ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#fff3d8] p-8 text-center text-[#8b6421]">
                  <Upload className="mb-5 h-20 w-20 opacity-60" aria-hidden="true" />
                  <h3 className="text-3xl font-black">待上传图片</h3>
                  <p className="mt-3 text-lg font-bold leading-8">请在家长中心上传「{currentCard.word}」的图片</p>
                </div>
              ) : null}
            </div>

            <div className="grid min-h-[150px] flex-none place-items-center bg-white px-5 py-6 sm:min-h-[180px]">
              <motion.h2
                animate={{
                  color: isAnimating ? ['#2f9bd2', '#ff7a6b', '#2d8a4f', '#233348'] : '#233348',
                  scale: isAnimating ? 1.08 : 1
                }}
                transition={{
                  duration: 0.5,
                  type: 'tween'
                }}
                className="baby-word text-center text-6xl font-black leading-tight sm:text-7xl lg:text-8xl"
              >
                {currentCard.word}
              </motion.h2>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <nav className="absolute bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-white/82 p-2 shadow-[0_8px_0_rgba(35,51,72,0.08)] backdrop-blur md:hidden" aria-label="卡片切换">
        <button
          onClick={(e) => { e.stopPropagation(); prevCard(); }}
          className="grid h-14 w-14 place-items-center rounded-full bg-[#e9f7ff] text-[#276683] active:scale-95"
          aria-label="上一张卡片"
        >
          <ChevronLeft className="h-8 w-8" />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); nextCard(); }}
          className="grid h-14 w-14 place-items-center rounded-full bg-[#ff7a6b] text-white active:scale-95"
          aria-label="下一张卡片"
        >
          <ChevronRight className="h-8 w-8" />
        </button>
      </nav>
    </div>
  );
}
