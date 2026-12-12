// Lottie JSON телеграм-гифтов (nft.fragment.com/gift/*.lottie.json) могут
// содержать шейп-слои (ty:4) без поля shapes — проверено на
// resistancedog-7777 (ассет G, слой «nose»). lottie-web в completeShapes
// читает arr.length у undefined и роняет страницу; rlottie Telegram такие
// слои терпит. Нормализуем пустые массивы до передачи плееру (тот же класс
// краша — gr-группы без it).
export function sanitizeGiftLottie<T>(data: T): T {
  const root = data as { layers?: unknown; assets?: unknown };
  if (!root || typeof root !== 'object') return data;

  const fixShapes = (arr: unknown): void => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const shape = item as { ty?: string; it?: unknown };
      if (shape.ty === 'gr') {
        if (!Array.isArray(shape.it)) shape.it = [];
        fixShapes(shape.it);
      }
    }
  };

  const fixLayers = (layers: unknown): void => {
    if (!Array.isArray(layers)) return;
    for (const layer of layers) {
      if (!layer || typeof layer !== 'object') continue;
      const l = layer as { ty?: number; shapes?: unknown };
      if (l.ty === 4) {
        if (!Array.isArray(l.shapes)) l.shapes = [];
        fixShapes(l.shapes);
      }
    }
  };

  fixLayers(root.layers);
  if (Array.isArray(root.assets)) {
    for (const asset of root.assets) {
      if (asset && typeof asset === 'object') {
        fixLayers((asset as { layers?: unknown }).layers);
      }
    }
  }
  return data;
}

// В lottie гифтов запечён фон: верхнеуровневые слои 'Background' (сплошной
// цвет) и 'Pattern' (узор backdrop). По фидбеку владельца продукта
// (2026-12-12) должны остаться сами модельки анимированными поверх фона
// страницы — снимаем эти два слоя (Gift и Color Icon остаются). Имена
// слоёв стабильны во всех проверенных файлах (redo7777/bigyear7470/
// plushpepe1579/inputkey76017).
export function stripGiftBackdrop<T>(data: T): T {
  const root = data as { layers?: unknown };
  if (!root || typeof root !== 'object' || !Array.isArray(root.layers)) return data;
  root.layers = root.layers.filter((l) => {
    if (!l || typeof l !== 'object') return true;
    const nm = (l as { nm?: string }).nm;
    return nm !== 'Background' && nm !== 'Pattern';
  });
  return data;
}
