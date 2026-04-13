import { get } from 'idb-keyval';

export async function getOrGenerateImage(word: string, fallbackUrl: string): Promise<string> {
  try {
    const cacheKey = `img_${word}`;
    
    // 1. Check if we have a custom uploaded image in IndexedDB
    const cached = await get(cacheKey);
    if (cached) {
      return cached;
    }

    // 2. AI Generation is disabled to favor local uploads and avoid API errors
    // If you want to re-enable AI generation, you can restore the code here.
    // For now, we return the high-quality fallback image from Unsplash.
    return fallbackUrl;

  } catch (error) {
    console.error("Image loading failed:", error);
    return fallbackUrl;
  }
}
