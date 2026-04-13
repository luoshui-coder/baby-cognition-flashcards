'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { categories } from '@/data/cards';
import MouseTrail from '@/components/MouseTrail';
import { Play, Settings, Info, Sparkles, X, Upload, CheckCircle2 } from 'lucide-react';
import Image from 'next/image';
import { getOrGenerateImage } from '@/lib/image-generator';
import { get as dbGet, set as dbSet } from 'idb-keyval';

export default function FlashcardApp() {
  const [isStarted, setIsStarted] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [catIndex, setCatIndex] = useState(0);
  const [cardIndex, setCardIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [imageUrl, setImageUrl] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<Record<string, boolean>>({});
  const [hasUploaded, setHasUploaded] = useState<Record<string, boolean>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  
  const containerRef = useRef<HTMLDivElement>(null);
  const escPressTimer = useRef<NodeJS.Timeout | null>(null);

  const currentCategory = categories[catIndex];
  const currentCard = currentCategory.items[cardIndex];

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
  const speakWord = useCallback((text: string) => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 0.85; 
    utterance.pitch = 1.2; 
    utterance.volume = 1;
    window.speechSynthesis.speak(utterance);
  }, []);

  const playSoundEffect = useCallback(() => {
    speakWord(currentCard.word);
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

  // --- Fullscreen & Lock ---
  const enterFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      setIsStarted(true);
      speakWord("欢迎来到宝宝认知世界！");
    } catch (err) {
      console.error("Error attempting to enable fullscreen:", err);
      setIsStarted(true); 
    }
  };

  const exitFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
      setIsStarted(false);
    } catch (err) {
      console.error("Error exiting fullscreen:", err);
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
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <motion.div 
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="bg-white w-full max-w-4xl max-h-[80vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col"
      >
        <div className="p-6 border-b flex items-center justify-between bg-gray-50">
          <h2 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
            <Settings className="w-6 h-6" /> 家长管理中心 - 图片上传
          </h2>
          <button onClick={() => setShowAdmin(false)} className="p-2 hover:bg-gray-200 rounded-full transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto p-6 space-y-8">
          {categories.map((cat) => (
            <div key={cat.id} className="space-y-4">
              <h3 className="text-xl font-bold text-sky-600 border-l-4 border-sky-500 pl-3">{cat.name}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {cat.items.map((item) => (
                  <div key={item.word} className="flex items-center justify-between p-4 bg-gray-50 rounded-2xl border border-gray-100">
                    <div className="flex items-center gap-3">
                      {hasUploaded[item.word] && previews[item.word] ? (
                        <div className="relative w-12 h-12 rounded-lg overflow-hidden border border-gray-200 bg-white">
                          <Image 
                            src={previews[item.word]} 
                            alt={item.word} 
                            fill 
                            className="object-cover"
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-200 flex items-center justify-center text-gray-400">
                          <Image className="w-6 h-6" src={item.image} alt="" width={24} height={24} unoptimized />
                        </div>
                      )}
                      <div className="flex flex-col">
                        <span className="text-lg font-medium text-gray-700">{item.word}</span>
                        {hasUploaded[item.word] && (
                          <span className="text-[10px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-1 w-fit">
                            <CheckCircle2 className="w-2 h-2" /> 已保存至本地
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {hasUploaded[item.word] && (
                        <button 
                          onClick={() => handleDeleteUpload(item.word)}
                          className="p-2 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                          title="删除并恢复默认"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      )}
                      <label className="cursor-pointer group">
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="hidden" 
                          onChange={(e) => e.target.files?.[0] && handleFileUpload(item.word, e.target.files[0])}
                        />
                        <div className={`flex items-center gap-2 px-4 py-2 rounded-xl transition-all ${uploadStatus[item.word] ? 'bg-green-500 text-white' : 'bg-white border border-gray-200 text-gray-600 group-hover:border-sky-500 group-hover:text-sky-500'}`}>
                          {uploadStatus[item.word] ? (
                            <>成功！</>
                          ) : (
                            <>{hasUploaded[item.word] ? '更换图片' : '上传图片'}</>
                          )}
                        </div>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        
        <div className="p-6 bg-sky-50 text-sky-800 text-sm">
          💡 提示：上传的图片将永久保存在您的浏览器本地存储中（IndexedDB）。只要不手动清除浏览器缓存或更换浏览器，图片会一直存在。
        </div>
      </motion.div>
    </div>
  );

  // --- Render Start Screen ---
  if (!isStarted) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-sky-100 p-8">
        <button 
          onClick={() => setShowAdmin(true)}
          className="absolute top-8 right-8 p-4 bg-white/80 hover:bg-white rounded-full shadow-lg transition-all hover:rotate-90 text-gray-600"
          title="家长管理"
        >
          <Settings className="w-8 h-8" />
        </button>

        {showAdmin && renderAdminPanel()}

        <div className="max-w-2xl bg-white rounded-3xl shadow-xl p-10 text-center space-y-8">
          <h1 className="text-5xl font-black text-sky-500 mb-4 tracking-tight">宝宝认知启蒙</h1>
          
          <div className="bg-sky-50 rounded-2xl p-6 text-left space-y-4 text-sky-900">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Info className="w-6 h-6" /> 家长使用说明
            </h2>
            <ul className="list-disc list-inside space-y-2 text-lg">
              <li>点击下方按钮进入<strong className="text-sky-600">全屏沉浸模式</strong>。</li>
              <li>宝宝可以<strong className="text-sky-600">随意拍打键盘</strong>或<strong className="text-sky-600">点击鼠标</strong>，触发朗读和动画。</li>
              <li>家长使用 <kbd className="bg-white px-2 py-1 rounded shadow-sm border">←</kbd> <kbd className="bg-white px-2 py-1 rounded shadow-sm border">→</kbd> 切换卡片。</li>
              <li>家长使用 <kbd className="bg-white px-2 py-1 rounded shadow-sm border">↑</kbd> <kbd className="bg-white px-2 py-1 rounded shadow-sm border">↓</kbd> 切换主题类别。</li>
              <li>长按 <kbd className="bg-white px-2 py-1 rounded shadow-sm border">Esc</kbd> 键 3 秒退出全屏。</li>
            </ul>
            <div className="mt-4 p-4 bg-purple-100 rounded-xl border border-purple-200">
              <p className="text-sm text-purple-800 font-medium flex items-center gap-2">
                <Sparkles className="w-4 h-4" /> 
                家长可点击右上角齿轮，直接上传自己生成的 AI 绘画作品！
              </p>
            </div>
          </div>

          <button
            onClick={enterFullscreen}
            className="group relative inline-flex items-center justify-center gap-3 px-12 py-6 text-3xl font-black text-white bg-sky-500 rounded-full overflow-hidden transition-transform hover:scale-105 active:scale-95 shadow-[0_8px_0_rgb(14,165,233)] hover:shadow-[0_6px_0_rgb(14,165,233)] hover:translate-y-[2px] active:shadow-[0_0px_0_rgb(14,165,233)] active:translate-y-[8px]"
          >
            <Play className="w-10 h-10 fill-white" />
            开始玩耍
          </button>
        </div>
      </div>
    );
  }

  // --- Render Main App ---
  return (
    <div 
      ref={containerRef}
      className={`relative w-screen h-screen overflow-hidden select-none transition-colors duration-700 ${currentCategory.color}`}
      onClick={triggerFeedback}
      onContextMenu={(e) => { e.preventDefault(); triggerFeedback(); }}
    >
      <MouseTrail />

      <div className="absolute top-6 left-6 z-40 opacity-30 hover:opacity-100 transition-opacity flex items-center gap-4 bg-white/50 backdrop-blur-md px-6 py-3 rounded-full shadow-sm">
        <span className="text-2xl font-bold text-gray-700">{currentCategory.name}</span>
        <span className="text-lg text-gray-500">({cardIndex + 1} / {currentCategory.items.length})</span>
      </div>

      <div className="absolute inset-0 flex items-center justify-center p-12">
        <AnimatePresence mode="wait">
          <motion.div
            key={`${catIndex}-${cardIndex}`}
            initial={{ opacity: 0, scale: 0.8, y: 50 }}
            animate={{ 
              opacity: 1, 
              scale: isAnimating ? [1, 1.05, 0.95, 1.02, 1] : 1,
              y: 0,
              rotate: isAnimating ? [0, -2, 2, -1, 0] : 0
            }}
            exit={{ opacity: 0, scale: 1.1, y: -50 }}
            transition={{ 
              duration: isAnimating ? 0.5 : 0.4,
              type: isAnimating ? "tween" : "spring",
              bounce: 0.4
            }}
            className="relative w-full max-w-3xl aspect-[4/5] bg-white rounded-[3rem] shadow-2xl overflow-hidden border-8 border-white flex flex-col"
          >
            {/* Image Area - Optimized for Square */}
            <div className="relative aspect-square w-full bg-gray-100 overflow-hidden">
              {isGenerating ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-sky-50 text-sky-500">
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ repeat: Infinity, duration: 3, ease: "linear" }}
                  >
                    <Sparkles className="w-20 h-20 mb-6" />
                  </motion.div>
                  <p className="text-3xl font-bold animate-pulse">正在加载「{currentCard.word}」...</p>
                </div>
              ) : imageUrl ? (
                <Image
                  src={imageUrl}
                  alt={currentCard.word}
                  fill
                  className="object-cover"
                  referrerPolicy="no-referrer"
                  priority
                />
              ) : !hasUploaded[currentCard.word] ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-amber-50 text-amber-500 p-8 text-center">
                  <Upload className="w-24 h-24 mb-6 opacity-40" />
                  <h3 className="text-3xl font-bold mb-2">待上传图片</h3>
                  <p className="text-xl opacity-70">请在家长中心上传「{currentCard.word}」的 AI 绘画作品</p>
                </div>
              ) : null}
            </div>

            {/* Text Area */}
            <div className="flex-1 bg-white flex items-center justify-center">
              <motion.h2 
                animate={{ 
                  color: isAnimating ? ['#0ea5e9', '#f43f5e', '#10b981', '#334155'] : '#334155',
                  scale: isAnimating ? 1.1 : 1
                }}
                transition={{ 
                  duration: 0.5,
                  type: "tween"
                }}
                className="text-8xl font-black tracking-widest"
              >
                {currentCard.word}
              </motion.h2>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
